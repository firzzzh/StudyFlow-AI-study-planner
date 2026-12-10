# StudyFlow AI

**A smart study planner that turns a messy syllabus into a calm, day-by-day plan.**

StudyFlow AI is a full-stack SaaS-style web application for students preparing for exams. It combines syllabus tracking, an urgency-aware schedule generator, a Pomodoro focus timer, spaced-repetition revision reminders and a visual analytics dashboard in one responsive interface.

![Landing page](screenshots/landing-page.png)

---

## Problem Statement

Most students do not fail because they are lazy; they fail because their syllabus is unstructured and their time is invisible.

Typical problems:

- **Exam cramming** - everything is studied at the last minute because nobody sequenced the work.
- **Syllabus chaos** - subjects, topics, notes and deadlines live in six different places.
- **No sense of progress** - it is hard to answer "am I actually on track?"
- **Forgotten revision** - a topic is "finished" once and then forgotten before the exam.
- **Unrealistic planning** - to-do lists ignore how many hours a student can really study in a day.

StudyFlow AI solves this by converting the syllabus into weighted work, distributing it inside a realistic daily cap, and bringing completed topics back at 1, 3 and 7 days for revision.

## Target Audience

- **College students** (BCA, B.Tech, BSc, BCom, BA and similar) juggling multiple subjects and exam dates.
- **Competitive-exam aspirants** managing large syllabi over long horizons.
- **Self-learners** who want structure without a heavyweight project-management tool.
- **Any student** who wants a single dashboard for planning, focus and revision.

The bundled demo account is a BCA student with **Data Structures, DBMS, Operating Systems and Cybersecurity**.

---

## Features

### 1. User authentication and profile settings

- Register, log in and log out with server-side sessions.
- Passwords hashed with Werkzeug (never stored in plain text).
- Duplicate-email prevention, email format checks, minimum password length.
- Configurable **daily study target** (default `4 hours/day`, allowed `1-16`).
- Profile name and target editable from Settings.
- Friendly JSON errors for the API and toast notifications in the UI.

### 2. Subject and syllabus module manager

- Full CRUD for **subjects**: name, exam date, target grade and color tag.
- Full CRUD for **syllabus topics**: title, estimated hours, difficulty (`Easy` / `Medium` / `Hard`) and status (`Pending` / `In Progress` / `Completed`).
- Past exam dates and invalid topic hours are rejected on both the client and the server.
- Per-subject completion percentage, exam countdown and a color-coded topic list.
- Topic focus progress is calculated from logged Pomodoro minutes versus estimated hours.

### 3. Intelligent study schedule generator

`backend/scheduler.py` builds an explainable "AI" plan:

- Calculates the days remaining until each subject's exam.
- Weights each topic by difficulty: **Hard 1.5x, Medium 1.2x, Easy 1.0x**.
- Multiplies that by an **exam-urgency factor** (1.0 at 14+ days, rising to 3.0 on exam day).
- Sorts work by priority and spreads it across the days available before the exam.
- Never schedules more than the user's **daily hour cap**.
- Uses 15-minute blocks with chunks of at most 90 minutes.
- Includes a **"Reschedule Missed Tasks"** action that removes overdue blocks and redistributes the remaining workload across the days left.

### 4. Interactive Pomodoro focus timer

- **25-minute focus / 5-minute break** timer with a circular progress ring.
- Linked to a selected syllabus topic.
- Start, pause, reset and automatic focus-to-break switching.
- Completing a session logs the minutes to the database, increases the topic's focused minutes and moves a `Pending` topic to `In Progress`.
- Today's focused minutes and recent sessions appear beside the timer.

### 5. Spaced-repetition revision queue and analytics dashboard

- Completing a topic automatically schedules revisions at **1 day, 3 days and 7 days**.
- A due-today/overdue queue plus an upcoming queue; revisions can be marked complete.
- KPI cards: **Exam Countdown, Syllabus Completion %, Weekly Focus Hours, Revision Due Today**.
- Chart.js visuals: a weekly focus bar chart and hours-per-subject doughnut chart.
- Revision badge in the sidebar and a due-for-revision widget on the overview.

### Extra polish

- Responsive app shell with a desktop sidebar and mobile drawer.
- Toast notifications, modal forms, custom confirmation dialog and empty states.
- Optimistic-feeling UI with loading button states.
- Realistic seeded demo data so the dashboard is useful on first login.
- Accessible labels, keyboard escape-to-close modals and reduced-motion support.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3, Flask |
| ORM / database layer | Flask-SQLAlchemy (SQLAlchemy 2) |
| Database | SQLite (`database/studyflow.db`) |
| Auth & hashing | Flask sessions + Werkzeug password hashing |
| Config | python-dotenv |
| Frontend | HTML5, Tailwind CSS (CDN), custom CSS design system |
| Client logic | Vanilla JavaScript (`fetch` API) |
| Charts | Chart.js 4 (CDN) |
| Fonts | Inter + Plus Jakarta Sans (Google Fonts) |

> The frontend uses CDN assets as specified. An internet connection is needed for Tailwind, Chart.js and fonts; the Flask API and database work offline.

---

## Folder Structure

```
Smart-Study-Planner/
├── frontend/
│   ├── static/
│   │   ├── css/style.css
│   │   └── js/app.js
│   └── templates/
│       ├── index.html
│       ├── login.html
│       ├── register.html
│       └── dashboard.html
├── backend/
│   ├── app.py
│   ├── models.py
│   ├── scheduler.py
│   └── auth.py
├── database/
│   └── schema.sql
├── screenshots/
├── .gitignore
├── .env.example
├── requirements.txt
└── README.md
```

Generated locally (all git-ignored): `database/studyflow.db`, `.env`, `venv/`, `__pycache__/`. Product screenshots are stored in `screenshots/`.

---

## Installation & Setup

### Prerequisites

- Python **3.10+** (tested on Python 3.13)
- pip
- A modern browser

### 1. Enter the project

```bash
cd Smart-Study-Planner
```

### 2. Create and activate a virtual environment

**Windows (PowerShell):**

```powershell
py -m venv venv
.\venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
python3 -m venv venv
source venv/bin/activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Create your environment file

**Windows:**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**

```bash
cp .env.example .env
```

Generate a strong session key and paste it into `SECRET_KEY` in `.env`:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

The app still starts without a `.env`, but it generates an ephemeral key and sessions reset on every restart. Set `SECRET_KEY` for a stable login session.

### 5. Run the app

From the project root:

```bash
python backend/app.py
```

Or from the backend folder:

```bash
cd backend
python app.py
```

Open **http://127.0.0.1:5000**.

### 6. Log in with the demo account

```
Email:    demo@studyflow.ai
Password: demo1234
```

The database is created and seeded automatically on first launch. To reset the demo, stop the server and delete `database/studyflow.db`; it will be recreated on the next run.

### Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SECRET_KEY` | Recommended | ephemeral random key | Signs Flask session cookies |
| `DATABASE_URL` | No | `sqlite:///<project>/database/studyflow.db` | Override the database location (use an absolute path) |
| `FLASK_DEBUG` | No | `0` | Set `1` for the Flask debugger |
| `PORT` | No | `5000` | Development server port |

---

## Usage Guide

1. **Create an account** at `/register`, or click **Try the demo** and use the demo credentials. Your daily target starts at 4 hours; change it later in **Settings**.
2. **Add a subject** from **Subjects** with its exam date, target grade and color. Past exam dates are blocked.
3. **Break the syllabus into topics.** Set estimated hours and difficulty. Difficulty drives the scheduler's weighting.
4. **Open Study Plan** and click **Generate plan**. Work is distributed across the next 14 days (or until each exam) without crossing your daily cap. Tick blocks off as you finish them.
5. **Fell behind?** Click **Reschedule missed** to remove overdue blocks and redistribute the remaining work.
6. **Focus Timer** - pick a topic, start a 25-minute focus block, and take the 5-minute break. Completed sessions are logged automatically and increase topic progress.
7. **Complete a topic** from its status dropdown. Three revision reminders are created at 1, 3 and 7 days and appear in **Revisions** and the overview widget.
8. **Watch the Overview** for exam countdown, syllabus completion, weekly focus hours, revision due today and the per-subject study distribution.
9. **Settings** - update your display name or daily target. The target is the hard ceiling for newly generated plans.

### Demo data

The seeded account contains:

- 4 BCA subjects with 18 topics at different difficulties and statuses
- 12 focus sessions spread across the last 7 days
- 11 revision reminders (overdue, due today, upcoming and some completed)
- A generated 14-day study plan

---

## API Reference

All API responses use a consistent envelope:

```json
{ "success": true, "data": { } }
```

Errors return an HTTP error code plus:

```json
{ "success": false, "error": "Human-readable message.", "fields": { "email": "Field-specific message." } }
```

### Pages

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/` | Landing page |
| GET | `/login` | Login page (redirects to dashboard if signed in) |
| GET | `/register` | Registration page |
| GET | `/dashboard` | Dashboard (redirects to login when signed out) |

### Authentication and profile

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | - | `{name, email, password}`; creates and signs in |
| POST | `/api/auth/login` | - | `{email, password}` |
| POST | `/api/auth/logout` | Session | Clears the session |
| GET | `/api/auth/me` | Session | Current user |
| PUT | `/api/auth/profile` | Session | `{name?, daily_target_hours?}` |

### Subjects and topics

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/subjects` | Session | Subjects with nested topics and completion stats |
| POST | `/api/subjects` | Session | `{name, exam_date, target_grade?, color?}` |
| PUT | `/api/subjects/<id>` | Session | Partial subject update |
| DELETE | `/api/subjects/<id>` | Session | Delete subject and its dependent data |
| POST | `/api/subjects/<id>/topics` | Session | `{title, estimated_hours, difficulty?, status?}` |
| PUT | `/api/topics/<id>` | Session | Partial topic update, including status |
| DELETE | `/api/topics/<id>` | Session | Delete a topic |

### Study plan

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/schedule` | Session | Grouped days, overdue blocks and summary |
| POST | `/api/schedule/generate` | Session | Rebuild the plan from the syllabus |
| POST | `/api/schedule/reschedule` | Session | Redistribute overdue work |
| PATCH | `/api/schedule/tasks/<id>` | Session | `{done: true|false}` |

### Focus sessions

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/sessions` | Session | `{topic_id, minutes, session_type?}` |
| GET | `/api/sessions/today` | Session | Today's focus total and recent sessions |

### Revisions and analytics

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/revisions` | Session | Due and upcoming reminders |
| POST | `/api/revisions/<id>/complete` | Session | Mark a revision as done |
| GET | `/api/analytics` | Session | KPI values, weekly focus and per-subject hours |
| GET | `/api/health` | - | Liveness check |

---

## How the Scheduler Works

```text
priority = difficulty_weight × urgency_weight

difficulty_weight = Easy 1.0 | Medium 1.2 | Hard 1.5
urgency_weight    = 1.0                         if days_to_exam >= 14
                  = 1 + ((14 - days) / 14) × 2  otherwise
```

For each unfinished topic:

1. Remaining workload = `estimated_hours × 60 − focus_minutes`, rounded up to a 15-minute block.
2. Allowed study days run from today to the day before the exam (or the exam day itself if it is today), capped by the 14-day horizon.
3. Topics are processed in descending priority order.
4. Minutes are placed in chunks of up to 90 minutes, spread round-robin across allowed days while capacity remains.
5. Each day's capacity is the daily target in minutes, minus any completed blocks already scheduled.

Rescheduling deletes overdue unfinished blocks, then regenerates the future plan from the remaining syllabus. Completed history is kept.

---

## Database Schema

The source of truth is the SQLAlchemy models in `backend/models.py`; `database/schema.sql` documents and can create the same SQLite schema manually.

| Table | Purpose |
| --- | --- |
| `users` | Account, hashed password, daily target |
| `subjects` | A subject owned by a user, with exam date, grade and color |
| `topics` | Syllabus topics under a subject, with difficulty, status and focus minutes |
| `study_sessions` | Logged Pomodoro minutes per topic and user |
| `revision_reminders` | 1/3/7-day spaced repetition entries |
| `scheduled_tasks` | Generated study blocks per day |

Relationships cascade on delete: removing a subject removes its topics, sessions, revisions and planned tasks.

---

## Security & Validation Notes

- Passwords are hashed with Werkzeug and never returned by the API.
- Sessions are server-signed HTTP-only cookies with `SameSite=Lax` and a 7-day lifetime.
- Secrets live in `.env`, which is git-ignored; `.env.example` contains no real key.
- Every subject, topic, task and revision query is scoped to the signed-in user.
- All database access goes through the SQLAlchemy ORM (parameterized queries).
- Both the browser and the API validate: required fields, email format, password length, past exam dates, duplicate accounts, non-negative/absurd hours, invalid statuses, and daily target bounds.
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) are set on every response.
- `.gitignore` excludes `*.db`, `.env`, `__pycache__/`, `venv/` and other local artifacts.

For a public deployment: set a strong `SECRET_KEY`, serve over HTTPS (and enable secure cookies), use a production WSGI server (Waitress on Windows or Gunicorn on Linux), add CSRF protection and rate limiting for auth, and back up the SQLite file (or move to PostgreSQL).

---

## Screenshots

### Dashboard overview

![Dashboard overview](screenshots/dashboard-overview.png)

### Subjects and syllabus management

![Subjects and syllabus](screenshots/subjects-syllabus.png)

### Login

![Login page](screenshots/login.png)

### Landing page

![Landing page](screenshots/landing-page.png)

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `python` not found on Windows | Use `py` instead, or activate the virtual environment first. |
| Port 5000 already in use | Set `PORT=5001` in `.env` (or stop the other process). |
| Logged out after every restart | Set a stable `SECRET_KEY` in `.env`. |
| Want a fresh demo | Stop the server and delete `database/studyflow.db`. |
| Pages look unstyled | Tailwind CSS and fonts load from CDNs; check your internet connection. |
| `ModuleNotFoundError: flask` | Activate the virtual environment and run `pip install -r requirements.txt`. |

---

## What Was Verified

The application was started with the virtual environment and exercised end to end: page rendering, demo login, protected routes, subject/topic CRUD, validation failures, schedule generation and rescheduling, task completion, Pomodoro session logging, automatic revision creation, revision completion, analytics, profile updates, registration rules and logout. All checks passed and the browser console reported no JavaScript errors on the landing, auth and dashboard pages.

---

Built for students who are done with all-nighters. Plan smarter, focus deeper, remember longer.
