"""SQLAlchemy models for StudyFlow AI.

The database lives in ``database/studyflow.db`` and is created automatically
on first run.  Every model exposes a ``to_dict`` helper so the JSON API and the
frontend share one serialization format.
"""

from datetime import date, datetime, timezone

from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

db = SQLAlchemy()


def utcnow() -> datetime:
    """Naive UTC timestamp (SQLite stores naive datetimes)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _iso(value):
    if value is None:
        return None
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(255), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    daily_target_hours = db.Column(db.Float, nullable=False, default=4.0)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    subjects = db.relationship(
        "Subject", back_populates="user", cascade="all, delete-orphan"
    )
    sessions = db.relationship(
        "StudySession", back_populates="user", cascade="all, delete-orphan"
    )
    scheduled_tasks = db.relationship(
        "ScheduledTask", back_populates="user", cascade="all, delete-orphan"
    )

    def set_password(self, password: str) -> None:
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "daily_target_hours": self.daily_target_hours,
            "created_at": _iso(self.created_at),
        }


class Subject(db.Model):
    __tablename__ = "subjects"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name = db.Column(db.String(120), nullable=False)
    exam_date = db.Column(db.Date, nullable=False)
    target_grade = db.Column(db.String(20), nullable=False, default="A")
    color = db.Column(db.String(20), nullable=False, default="#6366F1")
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="subjects")
    topics = db.relationship(
        "Topic",
        back_populates="subject",
        cascade="all, delete-orphan",
        order_by="Topic.created_at",
    )

    __table_args__ = (db.Index("ix_subjects_user_id", "user_id"),)

    def days_until_exam(self) -> int:
        return (self.exam_date - date.today()).days

    def to_dict(self, include_topics: bool = True) -> dict:
        topics = list(self.topics)
        total = len(topics)
        completed = sum(1 for topic in topics if topic.status == "Completed")
        data = {
            "id": self.id,
            "name": self.name,
            "exam_date": _iso(self.exam_date),
            "target_grade": self.target_grade,
            "color": self.color,
            "days_left": self.days_until_exam(),
            "topics_total": total,
            "topics_completed": completed,
            "completion_percent": round((completed / total) * 100) if total else 0,
            "created_at": _iso(self.created_at),
        }
        if include_topics:
            data["topics"] = [topic.to_dict() for topic in topics]
        return data


class Topic(db.Model):
    __tablename__ = "topics"

    DIFFICULTIES = ("Easy", "Medium", "Hard")
    STATUSES = ("Pending", "In Progress", "Completed")

    id = db.Column(db.Integer, primary_key=True)
    subject_id = db.Column(
        db.Integer, db.ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False
    )
    title = db.Column(db.String(160), nullable=False)
    estimated_hours = db.Column(db.Float, nullable=False, default=1.0)
    difficulty = db.Column(db.String(10), nullable=False, default="Medium")
    status = db.Column(db.String(20), nullable=False, default="Pending")
    focus_minutes = db.Column(db.Integer, nullable=False, default=0)
    completed_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    subject = db.relationship("Subject", back_populates="topics")
    revisions = db.relationship(
        "RevisionReminder", back_populates="topic", cascade="all, delete-orphan"
    )
    scheduled_tasks = db.relationship(
        "ScheduledTask", back_populates="topic", cascade="all, delete-orphan"
    )
    sessions = db.relationship(
        "StudySession", back_populates="topic", cascade="all, delete-orphan"
    )

    __table_args__ = (db.Index("ix_topics_subject_id", "subject_id"),)

    def progress_percent(self) -> int:
        target_minutes = max(1, int(round(self.estimated_hours * 60)))
        return min(100, int(round((self.focus_minutes / target_minutes) * 100)))

    def to_dict(self) -> dict:
        subject = self.subject
        return {
            "id": self.id,
            "subject_id": self.subject_id,
            "subject_name": subject.name if subject else None,
            "subject_color": subject.color if subject else None,
            "title": self.title,
            "estimated_hours": self.estimated_hours,
            "difficulty": self.difficulty,
            "status": self.status,
            "focus_minutes": self.focus_minutes,
            "progress_percent": self.progress_percent(),
            "completed_at": _iso(self.completed_at),
            "created_at": _iso(self.created_at),
        }


class StudySession(db.Model):
    __tablename__ = "study_sessions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id = db.Column(
        db.Integer, db.ForeignKey("topics.id", ondelete="CASCADE"), nullable=False
    )
    minutes = db.Column(db.Integer, nullable=False, default=25)
    session_type = db.Column(db.String(20), nullable=False, default="focus")
    studied_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="sessions")
    topic = db.relationship("Topic", back_populates="sessions")

    __table_args__ = (
        db.Index("ix_sessions_user_studied_at", "user_id", "studied_at"),
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "topic_id": self.topic_id,
            "topic_title": self.topic.title if self.topic else None,
            "subject_id": self.topic.subject_id if self.topic else None,
            "subject_name": self.topic.subject.name if self.topic and self.topic.subject else None,
            "minutes": self.minutes,
            "session_type": self.session_type,
            "studied_at": _iso(self.studied_at),
        }


class RevisionReminder(db.Model):
    __tablename__ = "revision_reminders"

    id = db.Column(db.Integer, primary_key=True)
    topic_id = db.Column(
        db.Integer, db.ForeignKey("topics.id", ondelete="CASCADE"), nullable=False
    )
    due_date = db.Column(db.Date, nullable=False)
    interval_days = db.Column(db.Integer, nullable=False)
    completed = db.Column(db.Boolean, nullable=False, default=False)
    completed_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    topic = db.relationship("Topic", back_populates="revisions")

    __table_args__ = (
        db.Index("ix_revisions_due_date", "due_date", "completed"),
    )

    def to_dict(self) -> dict:
        topic = self.topic
        subject = topic.subject if topic else None
        return {
            "id": self.id,
            "topic_id": self.topic_id,
            "topic_title": topic.title if topic else None,
            "subject_id": subject.id if subject else None,
            "subject_name": subject.name if subject else None,
            "subject_color": subject.color if subject else None,
            "due_date": _iso(self.due_date),
            "interval_days": self.interval_days,
            "completed": self.completed,
            "completed_at": _iso(self.completed_at),
        }


class ScheduledTask(db.Model):
    __tablename__ = "scheduled_tasks"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id = db.Column(
        db.Integer, db.ForeignKey("topics.id", ondelete="CASCADE"), nullable=False
    )
    scheduled_date = db.Column(db.Date, nullable=False)
    planned_minutes = db.Column(db.Integer, nullable=False, default=30)
    done = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    user = db.relationship("User", back_populates="scheduled_tasks")
    topic = db.relationship("Topic", back_populates="scheduled_tasks")

    __table_args__ = (
        db.Index("ix_tasks_user_date", "user_id", "scheduled_date"),
    )

    def to_dict(self) -> dict:
        topic = self.topic
        subject = topic.subject if topic else None
        return {
            "id": self.id,
            "topic_id": self.topic_id,
            "topic_title": topic.title if topic else None,
            "subject_id": subject.id if subject else None,
            "subject_name": subject.name if subject else None,
            "subject_color": subject.color if subject else None,
            "difficulty": topic.difficulty if topic else None,
            "topic_status": topic.status if topic else None,
            "scheduled_date": _iso(self.scheduled_date),
            "planned_minutes": self.planned_minutes,
            "done": self.done,
        }
