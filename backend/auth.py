"""Authentication, session management and profile settings for StudyFlow AI."""

import re
from functools import wraps

from flask import Blueprint, jsonify, request, session

from models import User, db

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD_LENGTH = 8


def _error(message: str, status: int = 400, fields: dict | None = None):
    return (
        jsonify({"success": False, "error": message, "fields": fields or {}}),
        status,
    )


def _payload() -> dict | None:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None


def current_user() -> User | None:
    user_id = session.get("user_id")
    if not user_id:
        return None
    return db.session.get(User, user_id)


def login_required(view):
    """Protect JSON endpoints; pages handle redirects separately."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if user is None:
            session.clear()
            return _error("Please sign in to continue.", 401)
        return view(*args, **kwargs)

    return wrapped


@auth_bp.post("/register")
def register():
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    fields = {}
    if len(name) < 2:
        fields["name"] = "Please enter your full name (at least 2 characters)."
    elif len(name) > 120:
        fields["name"] = "Name must be 120 characters or fewer."
    if not EMAIL_RE.match(email) or len(email) > 255:
        fields["email"] = "Enter a valid email address."
    if len(password) < MIN_PASSWORD_LENGTH:
        fields["password"] = f"Password must be at least {MIN_PASSWORD_LENGTH} characters."
    elif len(password) > 128:
        fields["password"] = "Password must be 128 characters or fewer."
    if fields:
        return _error("Please fix the highlighted fields.", fields=fields)

    existing = User.query.filter(db.func.lower(User.email) == email).first()
    if existing:
        return _error(
            "An account with this email already exists.",
            409,
            {"email": "This email is already registered. Try signing in."},
        )

    user = User(name=name, email=email, daily_target_hours=4.0)
    user.set_password(password)
    db.session.add(user)
    db.session.commit()

    session.clear()
    session.permanent = True
    session["user_id"] = user.id
    return jsonify({"success": True, "data": user.to_dict()}), 201


@auth_bp.post("/login")
def login():
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    fields = {}
    if not email:
        fields["email"] = "Email is required."
    if not password:
        fields["password"] = "Password is required."
    if fields:
        return _error("Please fill in all fields.", fields=fields)

    user = User.query.filter(db.func.lower(User.email) == email).first()
    if user is None or not user.check_password(password):
        return _error("Invalid email or password.", 401)

    session.clear()
    session.permanent = True
    session["user_id"] = user.id
    return jsonify({"success": True, "data": user.to_dict()})


@auth_bp.post("/logout")
def logout():
    session.clear()
    return jsonify({"success": True, "data": {"message": "Signed out."}})


@auth_bp.get("/me")
@login_required
def me():
    return jsonify({"success": True, "data": current_user().to_dict()})


@auth_bp.put("/profile")
@login_required
def update_profile():
    data = _payload()
    if data is None:
        return _error("Invalid request body. Expected JSON.")

    user = current_user()
    fields = {}

    if "name" in data:
        name = str(data.get("name", "")).strip()
        if len(name) < 2:
            fields["name"] = "Please enter your full name (at least 2 characters)."
        elif len(name) > 120:
            fields["name"] = "Name must be 120 characters or fewer."
        else:
            user.name = name

    if "daily_target_hours" in data:
        try:
            hours = float(data.get("daily_target_hours"))
        except (TypeError, ValueError):
            fields["daily_target_hours"] = "Daily target must be a number."
        else:
            if hours != hours or hours in (float("inf"), float("-inf")):
                fields["daily_target_hours"] = "Daily target must be a valid number."
            elif not (1 <= hours <= 16):
                fields["daily_target_hours"] = "Daily target must be between 1 and 16 hours."
            else:
                user.daily_target_hours = round(hours, 2)

    if not any(key in data for key in ("name", "daily_target_hours")):
        return _error("Nothing to update.", fields={"form": "Provide a name or daily target."})
    if fields:
        return _error("Please fix the highlighted fields.", fields=fields)

    db.session.commit()
    return jsonify({"success": True, "data": user.to_dict()})
