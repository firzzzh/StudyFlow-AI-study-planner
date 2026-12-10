# StudyFlow AI

A full-stack study planner web application built with Python, Flask, and SQLite. It organizes subjects, tracks exam deadlines, and generates daily study schedules.

## Tech Stack

* **Backend:** Python, Flask
* **Database:** SQLite
* **Frontend:** HTML, CSS, JavaScript

## Prerequisites

* Python 3.9 or higher
* `pip` (Python package manager)

## Local Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/firzzzh/StudyFlow-AI.git
   cd StudyFlow-AI
   ```

2. **Create and activate a virtual environment**
   * **Windows (PowerShell):**
     ```powershell
     Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process
     python -m venv venv
     .\venv\Scripts\Activate.ps1
     ```
   * **Windows (Command Prompt):**
     ```cmd
     python -m venv venv
     venv\Scripts\activate
     ```
   * **macOS / Linux:**
     ```bash
     python3 -m venv venv
     source venv/bin/activate
     ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Configure environment variables (if applicable)**
   * Copy `.env.example` to `.env` and add your API key if AI schedule generation is enabled.

5. **Run the application**
   ```bash
   python backend/app.py
   ```
   *(If `app.py` is located in the root directory, run `python app.py` instead.)*

6. **Open in browser**
   * Navigate to `http://127.0.0.1:5000`