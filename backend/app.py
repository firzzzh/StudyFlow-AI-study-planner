"""StudyFlow AI application factory, page routes and JSON API.

Run locally with::

    cd backend
    python app.py

The SQLite database is created and seeded on first launch, so the demo account
``demo@studyflow.ai`` / ``demo1234`` works immediately.
"""

import math
import os
import re
import secrets
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv
from flask import (
    Flask,
    Blueprint,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)

from auth import auth_bp, current_user, login_required
from models import (
    RevisionReminder,
    ScheduledTask,
    StudySession,
    Subject,
    Topic,
    User,
    db,
    utcnow,
)
from scheduler import generate_schedule, reschedule_missed

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATABASE_DIR = BASE_DIR / "database"
DATABASE_PATH = DATABASE_DIR / "studyflow.db"

HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
DEFAULT_PALETTE = ["#6366F1", "#10B981", "#F59E0B", "#F43F5E", "#0EA5E9", "#8B5CF6"]

main_bp = Blueprint("main", __name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _error(message: str, status: int = 400, fields: dict | None = None):
    return (
        jsonify({"success": False, "error": message, "fields": fields or {}}),
        status,
    )


def _ok(data=None, status: int = 200):
    return jsonify({"success": True, "data": data}), status


def _payload() -> dict | None:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None


def _parse_date(value) -> date | None:
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(str(value).strip()[:10])
    except (TypeError, ValueError):
        return None


def _parse_positive_hours(value, minimum: float = 0.25, maximum: float = 200.0):
    try:
        hours = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(hours) or hours < minimum or hours > maximum:
        return None
    return round(hours, 2)


def _owned_subject(subject_id: int, user: User) -> Subject | None:
    return Subject.query.filter_by(id=subject_id, user_id=user.id).first()


def _owned_topic(topic_id: int, user: User) -> Topic | None:
    return (
        Topic.query.join(Subject)
        .filter(Topic.id == topic_id, Subject.user_id == user.id)
        .first()
    )


def _apply_topic_status(topic: Topic, status: str) -> None:
    """Keep revision reminders in sync with a topic's status."""
    previous = topic.status
    topic.status = status
    if status == "Completed":
        if previous != "Completed" or topic.completed_at is None:
            topic.completed_at = utcnow()
        existing = {
            reminder.interval_days
            for reminder in RevisionReminder.query.filter_by(topic_id=topic.id).all()
        }
        for interval in (1, 3, 7):
            if interval not in existing:
                db.session.add(
                    RevisionReminder(
                        topic_id=topic.id,
                        due_date=date.today() + timedelta(days=interval),
                        interval_days=interval,
                    )
                )
        ScheduledTask.query.filter(
            ScheduledTask.topic_id == topic.id,
            ScheduledTask.done.is_(False),
            ScheduledTask.scheduled_date >= date.today(),
        ).delete(synchronize_session=False)
    else:
        topic.completed_at = None
        RevisionReminder.query.filter_by(topic_id=topic.id).delete(
            synchronize_session=False
        )


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------

@main_bp.get("/")
def index():
    return render_template("index.html", user=current_user())


@main_bp.get("/login")
def login_page():
    if current_user():
        return redirect(url_for("main.dashboard_page"))
    return render_template("login.html")


@main_bp.get("/register")
def register_page():
    if current_user():
        return redirect(url_for("main.dashboard_page"))
    return render_template("register.html")


@main_bp.get("/dashboard")
def dashboard_page():
    user = current_user()
    if user is None:
        return redirect(url_for("main.login_page"))
    return render_template("dashboard.html", user=user, today=date.today())


# ---------------------------------------------------------------------------
# Subjects & syllabus topics
# ---------------------------------------------------------------------------

@main_bp.get("/api/subjects")
@login_required
def list_subjects():
    user = current_user()
    subjects = (
        Subject.query.filter_by(user_id=user.id)
        .order_by(Subject.exam_date.asc())
        .all()
    )
    return _ok([subject.to_dict() for subject in subjects])


@main_bp.post("/api/subjects")
@login_required
def create_subject():
    user = current_user()
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    name = str(data.get("name", "")).strip()
    exam_date = _parse_date(data.get("exam_date"))
    target_grade = str(data.get("target_grade", "A")).strip() or "A"
    color = str(data.get("color", DEFAULT_PALETTE[0])).strip()

    fields = {}
    if not name:
        fields["name"] = "Subject name is required."
    elif len(name) > 120:
        fields["name"] = "Subject name must be 120 characters or fewer."
    if exam_date is None:
        fields["exam_date"] = "Choose a valid exam date."
    elif exam_date < date.today():
        fields["exam_date"] = "Exam date cannot be in the past."
    if len(target_grade) > 20:
        fields["target_grade"] = "Target grade must be 20 characters or fewer."
    if not HEX_COLOR_RE.match(color):
        fields["color"] = "Choose a valid color."
    if fields:
        return _error("Please fix the highlighted fields.", fields=fields)

    subject = Subject(
        user_id=user.id,
        name=name,
        exam_date=exam_date,
        target_grade=target_grade,
        color=color.upper(),
    )
    db.session.add(subject)
    db.session.commit()
    return _ok(subject.to_dict(), 201)


@main_bp.put("/api/subjects/<int:subject_id>")
@login_required
def update_subject(subject_id: int):
    user = current_user()
    subject = _owned_subject(subject_id, user)
    if subject is None:
        return _error("Subject not found.", 404)
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    fields = {}
    if "name" in data:
        name = str(data.get("name", "")).strip()
        if not name:
            fields["name"] = "Subject name is required."
        elif len(name) > 120:
            fields["name"] = "Subject name must be 120 characters or fewer."
        else:
            subject.name = name
    if "exam_date" in data:
        exam_date = _parse_date(data.get("exam_date"))
        if exam_date is None:
            fields["exam_date"] = "Choose a valid exam date."
        elif exam_date < date.today():
            fields["exam_date"] = "Exam date cannot be in the past."
        else:
            subject.exam_date = exam_date
    if "target_grade" in data:
        target_grade = str(data.get("target_grade", "")).strip() or "A"
        if len(target_grade) > 20:
            fields["target_grade"] = "Target grade must be 20 characters or fewer."
        else:
            subject.target_grade = target_grade
    if "color" in data:
        color = str(data.get("color", "")).strip()
        if not HEX_COLOR_RE.match(color):
            fields["color"] = "Choose a valid color."
        else:
            subject.color = color.upper()
    if fields:
        return _error("Please fix the highlighted fields.", fields=fields)

    db.session.commit()
    return _ok(subject.to_dict())


@main_bp.delete("/api/subjects/<int:subject_id>")
@login_required
def delete_subject(subject_id: int):
    user = current_user()
    subject = _owned_subject(subject_id, user)
    if subject is None:
        return _error("Subject not found.", 404)
    db.session.delete(subject)
    db.session.commit()
    return _ok({"deleted": True, "id": subject_id})


@main_bp.post("/api/subjects/<int:subject_id>/topics")
@login_required
def create_topic(subject_id: int):
    user = current_user()
    subject = _owned_subject(subject_id, user)
    if subject is None:
        return _error("Subject not found.", 404)
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    title = str(data.get("title", "")).strip()
    hours = _parse_positive_hours(data.get("estimated_hours"))
    difficulty = str(data.get("difficulty", "Medium")).strip().title()
    status = str(data.get("status", "Pending")).strip().title()

    fields = {}
    if not title:
        fields["title"] = "Topic title is required."
    elif len(title) > 160:
        fields["title"] = "Topic title must be 160 characters or fewer."
    if hours is None:
        fields["estimated_hours"] = "Estimated hours must be between 0.25 and 200."
    if difficulty not in Topic.DIFFICULTIES:
        fields["difficulty"] = "Difficulty must be Easy, Medium or Hard."
    if status not in Topic.STATUSES:
        fields["status"] = "Status must be Pending, In Progress or Completed."
    if fields:
        return _error("Please fix the highlighted fields.", fields=fields)

    topic = Topic(
        subject_id=subject.id,
        title=title,
        estimated_hours=hours,
        difficulty=difficulty,
        status="Pending",
    )
    db.session.add(topic)
    db.session.flush()
    if status != "Pending":
        _apply_topic_status(topic, status)
    db.session.commit()
    return _ok(topic.to_dict(), 201)


@main_bp.put("/api/topics/<int:topic_id>")
@login_required
def update_topic(topic_id: int):
    user = current_user()
    topic = _owned_topic(topic_id, user)
    if topic is None:
        return _error("Topic not found.", 404)
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    fields = {}
    if "title" in data:
        title = str(data.get("title", "")).strip()
        if not title:
            fields["title"] = "Topic title is required."
        elif len(title) > 160:
            fields["title"] = "Topic title must be 160 characters or fewer."
        else:
            topic.title = title
    if "estimated_hours" in data:
        hours = _parse_positive_hours(data.get("estimated_hours"))
        if hours is None:
            fields["estimated_hours"] = "Estimated hours must be between 0.25 and 200."
        else:
            topic.estimated_hours = hours
    if "difficulty" in data:
        difficulty = str(data.get("difficulty", "")).strip().title()
        if difficulty not in Topic.DIFFICULTIES:
            fields["difficulty"] = "Difficulty must be Easy, Medium or Hard."
        else:
            topic.difficulty = difficulty
    new_status = None
    if "status" in data:
        status = str(data.get("status", "")).strip().title()
        if status not in Topic.STATUSES:
            fields["status"] = "Status must be Pending, In Progress or Completed."
        else:
            new_status = status
    if fields:
        return _error("Please fix the highlighted fields.", fields=fields)

    if new_status is not None:
        _apply_topic_status(topic, new_status)
    db.session.commit()
    return _ok(topic.to_dict())


@main_bp.delete("/api/topics/<int:topic_id>")
@login_required
def delete_topic(topic_id: int):
    user = current_user()
    topic = _owned_topic(topic_id, user)
    if topic is None:
        return _error("Topic not found.", 404)
    db.session.delete(topic)
    db.session.commit()
    return _ok({"deleted": True, "id": topic_id})


# ---------------------------------------------------------------------------
# Study schedule
# ---------------------------------------------------------------------------

@main_bp.get("/api/schedule")
@login_required
def get_schedule():
    user = current_user()
    today = date.today()
    tasks = (
        ScheduledTask.query.filter_by(user_id=user.id)
        .order_by(ScheduledTask.scheduled_date, ScheduledTask.id)
        .all()
    )

    grouped: dict[date, list] = {}
    missed = []
    for task in tasks:
        if task.scheduled_date < today:
            if not task.done:
                missed.append(task.to_dict())
            continue
        grouped.setdefault(task.scheduled_date, []).append(task.to_dict())

    days = []
    for day in sorted(grouped):
        items = grouped[day]
        days.append(
            {
                "date": day.isoformat(),
                "is_today": day == today,
                "total_minutes": sum(item["planned_minutes"] for item in items),
                "tasks": items,
            }
        )

    today_minutes = sum(item["planned_minutes"] for item in grouped.get(today, []))
    future_minutes = sum(
        item["planned_minutes"]
        for day, items in grouped.items()
        if day > today
        for item in items
    )
    return _ok(
        {
            "days": days,
            "missed": missed,
            "summary": {
                "daily_cap_minutes": int(round(user.daily_target_hours * 60)),
                "today_planned_minutes": today_minutes,
                "future_planned_minutes": future_minutes,
                "missed_minutes": sum(item["planned_minutes"] for item in missed),
            },
        }
    )


@main_bp.post("/api/schedule/generate")
@login_required
def generate_plan():
    user = current_user()
    if not user.subjects:
        return _error("Add at least one subject with topics before generating a plan.")
    summary = generate_schedule(user)
    return _ok(summary)


@main_bp.post("/api/schedule/reschedule")
@login_required
def reschedule_plan():
    user = current_user()
    summary = reschedule_missed(user)
    return _ok(summary)


@main_bp.patch("/api/schedule/tasks/<int:task_id>")
@login_required
def update_scheduled_task(task_id: int):
    user = current_user()
    task = ScheduledTask.query.filter_by(id=task_id, user_id=user.id).first()
    if task is None:
        return _error("Scheduled task not found.", 404)
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")
    if "done" not in data:
        return _error("Provide a 'done' value.", fields={"done": "Required."})
    task.done = bool(data.get("done"))
    db.session.commit()
    return _ok(task.to_dict())


# ---------------------------------------------------------------------------
# Pomodoro sessions
# ---------------------------------------------------------------------------

@main_bp.post("/api/sessions")
@login_required
def log_session():
    user = current_user()
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    try:
        topic_id = int(data.get("topic_id"))
        minutes = int(data.get("minutes", 25))
    except (TypeError, ValueError):
        return _error("A topic and a valid duration are required.")

    session_type = str(data.get("session_type", "focus")).strip().lower()
    if session_type not in ("focus", "break"):
        return _error("Session type must be focus or break.")
    if minutes < 1 or minutes > 180:
        return _error("Session length must be between 1 and 180 minutes.")

    topic = _owned_topic(topic_id, user)
    if topic is None:
        return _error("Topic not found.", 404)

    study_session = StudySession(
        user_id=user.id,
        topic_id=topic.id,
        minutes=minutes,
        session_type=session_type,
    )
    db.session.add(study_session)
    if session_type == "focus":
        topic.focus_minutes = (topic.focus_minutes or 0) + minutes
        if topic.status == "Pending":
            topic.status = "In Progress"
    db.session.commit()

    today = date.today()
    start = datetime.combine(today, time.min)
    today_minutes = (
        db.session.query(db.func.coalesce(db.func.sum(StudySession.minutes), 0))
        .filter(
            StudySession.user_id == user.id,
            StudySession.session_type == "focus",
            StudySession.studied_at >= start,
            StudySession.studied_at < start + timedelta(days=1),
        )
        .scalar()
    )
    return _ok(
        {
            "session": study_session.to_dict(),
            "topic": topic.to_dict(),
            "today_focus_minutes": int(today_minutes or 0),
        },
        201,
    )


@main_bp.get("/api/sessions/today")
@login_required
def today_sessions():
    user = current_user()
    today = date.today()
    start = datetime.combine(today, time.min)
    sessions = (
        StudySession.query.filter(
            StudySession.user_id == user.id,
            StudySession.session_type == "focus",
            StudySession.studied_at >= start,
            StudySession.studied_at < start + timedelta(days=1),
        )
        .order_by(StudySession.studied_at.desc())
        .all()
    )
    return _ok(
        {
            "total_minutes": sum(item.minutes for item in sessions),
            "sessions": [item.to_dict() for item in sessions],
        }
    )


# ---------------------------------------------------------------------------
# Spaced repetition
# ---------------------------------------------------------------------------

@main_bp.get("/api/revisions")
@login_required
def list_revisions():
    user = current_user()
    today = date.today()
    reminders = (
        RevisionReminder.query.join(Topic).join(Subject)
        .filter(Subject.user_id == user.id, RevisionReminder.completed.is_(False))
        .order_by(RevisionReminder.due_date.asc(), RevisionReminder.id.asc())
        .all()
    )
    due, upcoming = [], []
    for reminder in reminders:
        item = reminder.to_dict()
        item["days_until"] = (reminder.due_date - today).days
        if reminder.due_date <= today:
            due.append(item)
        else:
            upcoming.append(item)
    return _ok({"due": due, "upcoming": upcoming, "due_count": len(due)})


@main_bp.post("/api/revisions/<int:reminder_id>/complete")
@login_required
def complete_revision(reminder_id: int):
    user = current_user()
    reminder = (
        RevisionReminder.query.join(Topic).join(Subject)
        .filter(RevisionReminder.id == reminder_id, Subject.user_id == user.id)
        .first()
    )
    if reminder is None:
        return _error("Revision reminder not found.", 404)
    reminder.completed = True
    reminder.completed_at = utcnow()
    db.session.commit()
    return _ok(reminder.to_dict())


# ---------------------------------------------------------------------------
# Analytics
# ---------------------------------------------------------------------------

@main_bp.get("/api/analytics")
@login_required
def analytics():
    user = current_user()
    today = date.today()
    subjects = Subject.query.filter_by(user_id=user.id).all()
    sessions = (
        StudySession.query.filter_by(user_id=user.id, session_type="focus")
        .order_by(StudySession.studied_at.asc())
        .all()
    )

    topics = [topic for subject in subjects for topic in subject.topics]
    completed_topics = sum(1 for topic in topics if topic.status == "Completed")
    completion = round((completed_topics / len(topics)) * 100) if topics else 0

    upcoming = sorted(
        (subject for subject in subjects if subject.exam_date >= today),
        key=lambda subject: subject.exam_date,
    )
    next_exam = None
    if upcoming:
        soonest = upcoming[0]
        next_exam = {
            "subject_id": soonest.id,
            "subject": soonest.name,
            "exam_date": soonest.exam_date.isoformat(),
            "days_left": (soonest.exam_date - today).days,
            "color": soonest.color,
        }

    weekly = []
    week_minutes = 0
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        minutes = sum(item.minutes for item in sessions if item.studied_at.date() == day)
        week_minutes += minutes
        weekly.append(
            {
                "date": day.isoformat(),
                "label": day.strftime("%a"),
                "minutes": minutes,
            }
        )

    subject_minutes: dict[int, dict] = {}
    for item in sessions:
        topic = item.topic
        subject = topic.subject if topic else None
        if subject is None:
            continue
        bucket = subject_minutes.setdefault(
            subject.id,
            {
                "subject_id": subject.id,
                "subject": subject.name,
                "color": subject.color,
                "minutes": 0,
            },
        )
        bucket["minutes"] += item.minutes

    today_minutes = sum(
        item.minutes for item in sessions if item.studied_at.date() == today
    )
    revisions_due = (
        RevisionReminder.query.join(Topic).join(Subject)
        .filter(
            Subject.user_id == user.id,
            RevisionReminder.completed.is_(False),
            RevisionReminder.due_date <= today,
        )
        .count()
    )

    return _ok(
        {
            "kpis": {
                "next_exam": next_exam,
                "syllabus_completion": completion,
                "weekly_focus_hours": round(week_minutes / 60, 1),
                "revisions_due_today": revisions_due,
                "topics_completed": completed_topics,
                "topics_total": len(topics),
                "focus_minutes_today": today_minutes,
            },
            "weekly_focus": weekly,
            "subject_hours": [
                {**bucket, "hours": round(bucket["minutes"] / 60, 1)}
                for bucket in sorted(
                    subject_minutes.values(), key=lambda item: item["minutes"], reverse=True
                )
            ],
        }
    )


@main_bp.get("/api/health")
def health():
    return _ok(
        {
            "status": "ok",
            "app": "StudyFlow AI",
            "time": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }
    )


# ---------------------------------------------------------------------------
# Demo data
# ---------------------------------------------------------------------------

def seed_demo_data() -> None:
    """Populate a realistic BCA student account the first time the app runs."""
    if User.query.first() is not None:
        return

    today = date.today()
    demo = User(name="Aarav Sharma", email="demo@studyflow.ai", daily_target_hours=4.0)
    demo.set_password("demo1234")
    db.session.add(demo)
    db.session.flush()

    subject_specs = [
        {
            "name": "Data Structures",
            "exam_in": 9,
            "target_grade": "A",
            "color": "#6366F1",
            "topics": [
                ("Arrays & Linked Lists", 3.0, "Easy", "Completed"),
                ("Stacks & Queues", 2.5, "Medium", "Completed"),
                ("Trees & Binary Search Trees", 4.0, "Hard", "In Progress"),
                ("Graphs & Traversals", 3.5, "Hard", "Pending"),
                ("Hashing & Maps", 2.0, "Medium", "Pending"),
            ],
        },
        {
            "name": "DBMS",
            "exam_in": 14,
            "target_grade": "A-",
            "color": "#10B981",
            "topics": [
                ("ER Modeling", 2.5, "Easy", "Completed"),
                ("Normalization", 3.0, "Medium", "In Progress"),
                ("SQL Joins & Subqueries", 4.0, "Medium", "Pending"),
                ("Transactions & ACID", 3.0, "Hard", "Pending"),
                ("Indexing & Query Plans", 2.5, "Hard", "Pending"),
            ],
        },
        {
            "name": "Operating Systems",
            "exam_in": 5,
            "target_grade": "B+",
            "color": "#F59E0B",
            "topics": [
                ("Process Scheduling", 3.0, "Medium", "In Progress"),
                ("Deadlocks", 2.5, "Hard", "Pending"),
                ("Memory Management", 3.0, "Medium", "Pending"),
                ("File Systems", 2.0, "Easy", "Pending"),
            ],
        },
        {
            "name": "Cybersecurity",
            "exam_in": 21,
            "target_grade": "A",
            "color": "#F43F5E",
            "topics": [
                ("CIA Triad & Threat Models", 2.0, "Easy", "Completed"),
                ("Cryptography Basics", 3.5, "Medium", "In Progress"),
                ("Web Vulnerabilities", 4.0, "Hard", "Pending"),
                ("Network Security", 3.0, "Medium", "Pending"),
            ],
        },
    ]

    topics_by_title: dict[str, Topic] = {}
    completed_topics: list[Topic] = []
    for spec in subject_specs:
        subject = Subject(
            user_id=demo.id,
            name=spec["name"],
            exam_date=today + timedelta(days=spec["exam_in"]),
            target_grade=spec["target_grade"],
            color=spec["color"],
        )
        db.session.add(subject)
        db.session.flush()
        for title, hours, difficulty, status in spec["topics"]:
            topic = Topic(
                subject_id=subject.id,
                title=title,
                estimated_hours=hours,
                difficulty=difficulty,
                status=status,
            )
            db.session.add(topic)
            db.session.flush()
            topics_by_title[title] = topic
            if status == "Completed":
                completed_topics.append(topic)

    # Completed topics were finished at different times in the past.
    for topic, days_ago in zip(completed_topics, (6, 3, 1, 8)):
        topic.completed_at = utcnow() - timedelta(days=days_ago)

    # Focus history spread over the last week for the analytics charts.
    session_specs = [
        ("Arrays & Linked Lists", 45, 6),
        ("Stacks & Queues", 30, 5),
        ("Trees & Binary Search Trees", 50, 4),
        ("Normalization", 40, 4),
        ("ER Modeling", 35, 3),
        ("Process Scheduling", 45, 3),
        ("Trees & Binary Search Trees", 25, 2),
        ("SQL Joins & Subqueries", 50, 2),
        ("Cryptography Basics", 40, 1),
        ("Deadlocks", 30, 1),
        ("Trees & Binary Search Trees", 25, 0),
        ("Web Vulnerabilities", 20, 0),
    ]
    for title, minutes, days_ago in session_specs:
        topic = topics_by_title[title]
        studied_at = datetime.combine(
            today - timedelta(days=days_ago), time(hour=18, minute=30)
        )
        db.session.add(
            StudySession(
                user_id=demo.id,
                topic_id=topic.id,
                minutes=minutes,
                session_type="focus",
                studied_at=studied_at,
            )
        )
        topic.focus_minutes = (topic.focus_minutes or 0) + minutes

    # Spaced repetition queue: some overdue, some due today, some upcoming.
    revision_plan = [
        (completed_topics[0], 1, -5, True),
        (completed_topics[0], 3, -1, False),
        (completed_topics[0], 7, 3, False),
        (completed_topics[1], 1, -2, True),
        (completed_topics[1], 3, 0, False),
        (completed_topics[1], 7, 4, False),
        (completed_topics[2], 1, 0, False),
        (completed_topics[2], 3, 2, False),
        (completed_topics[3], 1, -6, True),
        (completed_topics[3], 3, -4, True),
        (completed_topics[3], 7, -2, False),
    ]
    for topic, interval, day_offset, done in revision_plan:
        reminder = RevisionReminder(
            topic_id=topic.id,
            due_date=today + timedelta(days=day_offset),
            interval_days=interval,
            completed=done,
        )
        if done:
            reminder.completed_at = utcnow() - timedelta(days=1)
        db.session.add(reminder)

    db.session.commit()
    generate_schedule(demo)


# ---------------------------------------------------------------------------
# Application factory
# ---------------------------------------------------------------------------

def create_app() -> Flask:
    DATABASE_DIR.mkdir(parents=True, exist_ok=True)

    app = Flask(
        __name__,
        template_folder=str(BASE_DIR / "frontend" / "templates"),
        static_folder=str(BASE_DIR / "frontend" / "static"),
        static_url_path="/static",
    )

    secret_key = os.getenv("SECRET_KEY")
    if not secret_key:
        secret_key = secrets.token_hex(32)
        app.logger.warning(
            "SECRET_KEY is not set; using an ephemeral key. Sessions reset on restart."
        )

    app.config.update(
        SECRET_KEY=secret_key,
        SQLALCHEMY_DATABASE_URI=os.getenv(
            "DATABASE_URL", f"sqlite:///{DATABASE_PATH.as_posix()}"
        ),
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        PERMANENT_SESSION_LIFETIME=timedelta(days=7),
        JSON_SORT_KEYS=False,
    )

    db.init_app(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(main_bp)

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    @app.errorhandler(404)
    def not_found(error):
        if request.path.startswith("/api/"):
            return _error("Resource not found.", 404)
        return "Page not found", 404

    @app.errorhandler(405)
    def method_not_allowed(error):
        if request.path.startswith("/api/"):
            return _error("Method not allowed.", 405)
        return "Method not allowed", 405

    @app.errorhandler(500)
    def server_error(error):
        db.session.rollback()
        app.logger.exception("Unhandled server error: %s", error)
        if request.path.startswith("/api/"):
            return _error("Something went wrong on our side. Please try again.", 500)
        return "Internal server error", 500

    with app.app_context():
        db.create_all()
        seed_demo_data()

    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        debug=os.getenv("FLASK_DEBUG", "0") == "1",
    )
