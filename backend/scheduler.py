"""Study-plan generation for StudyFlow AI.

The scheduler is a deterministic, explainable "AI" planner:

1. Every unfinished topic gets a priority score built from its difficulty
   weight (Hard 1.5x, Medium 1.2x, Easy 1.0x) and the urgency of its exam.
2. Topics are sorted by priority and their remaining workload is spread over
   the days available before the exam (capped at a 14-day horizon).
3. Each day can never receive more than the user's daily study target.

Because plans are regenerated from the syllabus, ``reschedule_missed`` simply
drops overdue blocks and re-runs the allocation with the same constraints.
"""

from collections import defaultdict
from datetime import date, timedelta
from math import ceil

from models import ScheduledTask, db

DIFFICULTY_WEIGHTS = {"Easy": 1.0, "Medium": 1.2, "Hard": 1.5}
BLOCK_MINUTES = 15
MAX_CHUNK_MINUTES = 90
DEFAULT_HORIZON_DAYS = 14


def difficulty_weight(difficulty: str) -> float:
    return DIFFICULTY_WEIGHTS.get(difficulty, 1.2)


def urgency_weight(exam_date: date, today: date) -> float:
    """Exam proximity multiplier: 1.0 when 14+ days out, up to 3.0 on exam day."""
    days_left = max(0, (exam_date - today).days)
    if days_left >= 14:
        return 1.0
    return 1.0 + ((14 - days_left) / 14) * 2.0


def topic_priority(topic, today: date) -> float:
    urgency = urgency_weight(topic.subject.exam_date, today)
    return difficulty_weight(topic.difficulty) * urgency


def _round_up_block(minutes: float) -> int:
    return max(BLOCK_MINUTES, int(ceil(minutes / BLOCK_MINUTES)) * BLOCK_MINUTES)


def _daily_capacity(user) -> int:
    return max(30, int(round(user.daily_target_hours * 60)))


def _date_range(start: date, end: date):
    current = start
    while current <= end:
        yield current
        current += timedelta(days=1)


def generate_schedule(user, horizon_days: int = DEFAULT_HORIZON_DAYS, commit: bool = True) -> dict:
    """(Re)build the user's plan from today forward and return a summary."""
    today = date.today()
    horizon_end = today + timedelta(days=max(1, horizon_days) - 1)

    # Rebuild the future; completed blocks stay in history for the record.
    ScheduledTask.query.filter(
        ScheduledTask.user_id == user.id,
        ScheduledTask.scheduled_date >= today,
        ScheduledTask.done.is_(False),
    ).delete(synchronize_session=False)
    db.session.flush()

    daily_cap = _daily_capacity(user)
    capacity = {day: daily_cap for day in _date_range(today, horizon_end)}

    # Keep capacity honest if a future block was already completed.
    existing = (
        ScheduledTask.query.filter(
            ScheduledTask.user_id == user.id,
            ScheduledTask.scheduled_date >= today,
        )
        .order_by(ScheduledTask.scheduled_date)
        .all()
    )
    for task in existing:
        capacity[task.scheduled_date] = max(
            0, capacity.get(task.scheduled_date, daily_cap) - task.planned_minutes
        )

    work_items = []
    for subject in user.subjects:
        if subject.exam_date < today:
            continue
        for topic in subject.topics:
            if topic.status == "Completed":
                continue
            remaining_minutes = _round_up_block(
                topic.estimated_hours * 60 - topic.focus_minutes
            )
            if remaining_minutes <= 0:
                continue
            last_day = min(horizon_end, subject.exam_date - timedelta(days=1))
            if last_day < today:
                last_day = min(horizon_end, subject.exam_date)
            if last_day < today:
                continue
            work_items.append(
                {
                    "topic": topic,
                    "remaining": remaining_minutes,
                    "last_day": last_day,
                    "priority": topic_priority(topic, today),
                }
            )

    work_items.sort(key=lambda item: (-item["priority"], item["topic"].subject.exam_date, item["topic"].id))

    planned = defaultdict(int)
    for item in work_items:
        allowed_days = list(_date_range(today, item["last_day"]))
        remaining = item["remaining"]
        pointer = 0
        while remaining >= BLOCK_MINUTES and allowed_days:
            placed = False
            for step in range(len(allowed_days)):
                day = allowed_days[(pointer + step) % len(allowed_days)]
                available = capacity.get(day, 0)
                if available < BLOCK_MINUTES:
                    continue
                chunk = min(MAX_CHUNK_MINUTES, remaining, available)
                chunk = (chunk // BLOCK_MINUTES) * BLOCK_MINUTES
                if chunk < BLOCK_MINUTES:
                    continue
                planned[(item["topic"].id, day)] += chunk
                capacity[day] -= chunk
                remaining -= chunk
                pointer = (pointer + step + 1) % len(allowed_days)
                placed = True
                break
            if not placed:
                break

    for (topic_id, day), minutes in planned.items():
        db.session.add(
            ScheduledTask(
                user_id=user.id,
                topic_id=topic_id,
                scheduled_date=day,
                planned_minutes=minutes,
            )
        )

    if commit:
        db.session.commit()

    return {
        "tasks_created": len(planned),
        "minutes_scheduled": sum(planned.values()),
        "days_used": len({day for _, day in planned}),
        "daily_cap_minutes": daily_cap,
        "horizon_days": horizon_days,
    }


def reschedule_missed(user, horizon_days: int = DEFAULT_HORIZON_DAYS) -> dict:
    """Drop overdue unfinished blocks and redistribute all remaining work."""
    today = date.today()
    missed = (
        ScheduledTask.query.filter(
            ScheduledTask.user_id == user.id,
            ScheduledTask.done.is_(False),
            ScheduledTask.scheduled_date < today,
        )
        .order_by(ScheduledTask.scheduled_date)
        .all()
    )
    missed_minutes = sum(task.planned_minutes for task in missed)
    missed_count = len(missed)
    for task in missed:
        db.session.delete(task)
    db.session.flush()

    summary = generate_schedule(user, horizon_days=horizon_days, commit=False)
    db.session.commit()
    summary.update(
        {
            "missed_tasks": missed_count,
            "redistributed_minutes": missed_minutes,
        }
    )
    return summary
