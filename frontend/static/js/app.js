/* ==========================================================================
   StudyFlow AI frontend
   Vanilla JavaScript for the landing page, auth screens and dashboard.
   All server communication goes through the JSON API with fetch().
   ========================================================================== */

(() => {
  "use strict";

  const page = document.body.dataset.page;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const STATUS_CLASS = {
    Pending: "status-pending",
    "In Progress": "status-progress",
    Completed: "status-completed"
  };
  const DIFFICULTY_CLASS = {
    Easy: "difficulty-easy",
    Medium: "difficulty-medium",
    Hard: "difficulty-hard"
  };

  /* ---------------------------------------------------------------------
     Shared helpers
     --------------------------------------------------------------------- */

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function safeColor(value) {
    const color = String(value || "");
    return /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#6366F1";
  }

  function initials(name) {
    return String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase() || "?";
  }

  function formatMinutes(total) {
    const minutes = Math.max(0, Math.round(Number(total) || 0));
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }

  function formatDate(iso, options = { month: "short", day: "numeric" }) {
    if (!iso) return "—";
    const raw = String(iso).slice(0, 10);
    const parsed = new Date(`${raw}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleDateString(undefined, options);
  }

  function localIsoDate(dateObj = new Date()) {
    const copy = new Date(dateObj.getTime());
    copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());
    return copy.toISOString().slice(0, 10);
  }

  function defaultExamDate() {
    const future = new Date();
    future.setDate(future.getDate() + 14);
    return localIsoDate(future);
  }

  function showToast(message, type = "success", timeout = 4200) {
    const container = $("#toastContainer");
    if (!container) return;
    const icons = { success: "✓", error: "!", info: "i" };
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
      <span class="toast-icon">${icons[type] || "i"}</span>
      <span class="flex-1 leading-relaxed">${escapeHtml(message)}</span>
      <button type="button" aria-label="Dismiss notification">×</button>
    `;
    const remove = () => {
      toast.classList.add("leaving");
      window.setTimeout(() => toast.remove(), 260);
    };
    toast.querySelector("button").addEventListener("click", remove);
    container.appendChild(toast);
    window.setTimeout(remove, timeout);
  }

  async function apiRequest(url, options = {}) {
    const config = {
      method: options.method || "GET",
      headers: { Accept: "application/json", ...(options.headers || {}) },
      credentials: "same-origin"
    };
    if (options.body !== undefined) {
      config.headers["Content-Type"] = "application/json";
      config.body = JSON.stringify(options.body);
    }

    let response;
    try {
      response = await fetch(url, config);
    } catch (networkError) {
      const error = new Error("Network error. Check your connection and try again.");
      error.fields = {};
      throw error;
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (parseError) {
      payload = null;
    }

    if (!response.ok || (payload && payload.success === false)) {
      const error = new Error((payload && payload.error) || `Request failed (${response.status}).`);
      error.status = response.status;
      error.fields = (payload && payload.fields) || {};
      if (response.status === 401 && document.body.dataset.page === "dashboard") {
        window.location.href = "/login";
      }
      throw error;
    }

    return payload && Object.prototype.hasOwnProperty.call(payload, "data")
      ? payload.data
      : payload;
  }

  function setButtonLoading(button, loading, label = "Saving…") {
    if (!button) return;
    if (loading) {
      if (!button.dataset.idleHtml) button.dataset.idleHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `
        <span class="btn-spinner"></span>
        <span>${escapeHtml(label)}</span>
      `;
    } else {
      button.disabled = false;
      if (button.dataset.idleHtml) {
        button.innerHTML = button.dataset.idleHtml;
        delete button.dataset.idleHtml;
      }
    }
  }

  function clearFieldErrors(form) {
    if (!form) return;
    $$(".field-error", form).forEach((el) => { el.textContent = ""; });
    $$(".field-input", form).forEach((el) => el.classList.remove("invalid"));
  }

  function renderFieldErrors(form, fields = {}) {
    if (!form) return;
    Object.entries(fields || {}).forEach(([field, message]) => {
      const errorEl = form.querySelector(`[data-error-for="${field}"]`);
      if (errorEl) errorEl.textContent = message;
      const input = form.querySelector(`[name="${field}"]`);
      if (input) input.classList.add("invalid");
    });
  }

  function showFormBanner(element, message) {
    if (!element) return;
    element.textContent = message;
    element.classList.remove("hidden");
  }

  function hideFormBanner(element) {
    if (!element) return;
    element.textContent = "";
    element.classList.add("hidden");
  }

  function emptyState(title, text) {
    return `
      <div class="empty-state">
        <span class="empty-icon">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="4"/></svg>
        </span>
        <p class="font-display text-sm font-bold text-slate-700">${escapeHtml(title)}</p>
        <p class="max-w-xs text-xs leading-relaxed text-slate-400">${escapeHtml(text)}</p>
      </div>
    `;
  }

  function initPasswordToggles() {
    $$("[data-toggle-password]").forEach((button) => {
      button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.togglePassword);
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.setAttribute("aria-label", show ? "Hide password" : "Show password");
        button.classList.toggle("text-brand-600", show);
      });
    });
  }

  /* ---------------------------------------------------------------------
     Landing page
     --------------------------------------------------------------------- */

  function initLanding() {
    const button = $("#landingMenuBtn");
    const menu = $("#landingMenu");
    if (!button || !menu) return;

    button.addEventListener("click", () => {
      menu.classList.toggle("hidden");
      button.setAttribute("aria-expanded", String(!menu.classList.contains("hidden")));
    });

    $$("a", menu).forEach((link) => {
      link.addEventListener("click", () => {
        menu.classList.add("hidden");
        button.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ---------------------------------------------------------------------
     Auth pages
     --------------------------------------------------------------------- */

  function initAuth() {
    initPasswordToggles();

    const demoButton = $("#demoFillBtn");
    if (demoButton) {
      demoButton.addEventListener("click", () => {
        const email = $("#loginEmail");
        const password = $("#loginPassword");
        if (email) email.value = "demo@studyflow.ai";
        if (password) password.value = "demo1234";
        showToast("Demo credentials filled in. Hit “Log in” to continue.", "info");
      });
    }

    const loginForm = $("#loginForm");
    if (loginForm) {
      const banner = $("#loginFormError");
      loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearFieldErrors(loginForm);
        hideFormBanner(banner);

        const email = $("#loginEmail").value.trim();
        const password = $("#loginPassword").value;
        const fields = {};
        if (!email) fields.email = "Email is required.";
        else if (!EMAIL_RE.test(email)) fields.email = "Enter a valid email address.";
        if (!password) fields.password = "Password is required.";
        if (Object.keys(fields).length) {
          renderFieldErrors(loginForm, fields);
          return;
        }

        const submit = loginForm.querySelector('button[type="submit"]');
        setButtonLoading(submit, true, "Logging in…");
        try {
          await apiRequest("/api/auth/login", { method: "POST", body: { email, password } });
          showToast("Welcome back! Opening your dashboard…", "success");
          window.location.href = "/dashboard";
        } catch (error) {
          renderFieldErrors(loginForm, error.fields);
          showFormBanner(banner, error.message);
          showToast(error.message, "error");
        } finally {
          setButtonLoading(submit, false);
        }
      });
    }

    const registerForm = $("#registerForm");
    if (registerForm) {
      const banner = $("#registerFormError");
      const passwordInput = $("#registerPassword");
      const strengthText = $("#passwordStrengthText");
      const segments = $$("[data-strength-segment]");
      const strengthColors = ["#e2e8f0", "#fb7185", "#fbbf24", "#38bdf8", "#10b981"];
      const strengthLabels = ["8+ chars", "Weak", "Fair", "Good", "Strong"];

      if (passwordInput) {
        passwordInput.addEventListener("input", () => {
          const value = passwordInput.value;
          let score = 0;
          if (value.length >= 8) score += 1;
          if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
          if (/\d/.test(value)) score += 1;
          if (/[^A-Za-z0-9]/.test(value)) score += 1;
          segments.forEach((segment, index) => {
            segment.style.backgroundColor = index < score ? strengthColors[score] : strengthColors[0];
          });
          if (strengthText) {
            strengthText.textContent = strengthLabels[score];
            strengthText.className = `w-16 text-right text-[10px] font-semibold ${
              score >= 3 ? "text-emerald-600" : score === 2 ? "text-amber-600" : score === 1 ? "text-rose-500" : "text-slate-400"
            }`;
          }
        });
      }

      registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearFieldErrors(registerForm);
        hideFormBanner(banner);

        const name = $("#registerName").value.trim();
        const email = $("#registerEmail").value.trim();
        const password = $("#registerPassword").value;
        const confirmPassword = $("#registerConfirm").value;
        const fields = {};

        if (name.length < 2) fields.name = "Please enter your full name.";
        if (!EMAIL_RE.test(email)) fields.email = "Enter a valid email address.";
        if (password.length < 8) fields.password = "Password must be at least 8 characters.";
        if (confirmPassword !== password) fields.confirm_password = "Passwords do not match.";

        if (Object.keys(fields).length) {
          renderFieldErrors(registerForm, fields);
          return;
        }

        const submit = registerForm.querySelector('button[type="submit"]');
        setButtonLoading(submit, true, "Creating account…");
        try {
          await apiRequest("/api/auth/register", { method: "POST", body: { name, email, password } });
          showToast("Account created. Welcome to StudyFlow!", "success");
          window.location.href = "/dashboard";
        } catch (error) {
          renderFieldErrors(registerForm, error.fields);
          showFormBanner(banner, error.message);
          showToast(error.message, "error");
        } finally {
          setButtonLoading(submit, false);
        }
      });
    }
  }

  /* ---------------------------------------------------------------------
     Dashboard
     --------------------------------------------------------------------- */

  function initDashboard() {
    const VIEW_META = {
      overview: { title: "Overview", subtitle: "Your study snapshot for today" },
      subjects: { title: "Subjects", subtitle: "Syllabus, topics and progress" },
      schedule: { title: "Study Plan", subtitle: "Your AI-generated daily blocks" },
      timer: { title: "Focus Timer", subtitle: "Pomodoro linked to your syllabus" },
      revisions: { title: "Revisions", subtitle: "Spaced repetition queue" },
      settings: { title: "Settings", subtitle: "Profile and daily study target" }
    };

    const state = {
      user: null,
      subjects: [],
      schedule: { days: [], missed: [], summary: {} },
      revisions: { due: [], upcoming: [], due_count: 0 },
      analytics: null,
      todaySessions: { total_minutes: 0, sessions: [] },
      charts: { weekly: null, subject: null },
      activeView: "overview",
      confirmResolver: null,
      timer: {
        mode: "focus",
        total: 25 * 60,
        remaining: 25 * 60,
        running: false,
        intervalId: null,
        endsAt: null,
        topicId: "",
        pomodoro: 1
      }
    };

    const TIMER_CIRCUMFERENCE = 2 * Math.PI * 140;

    /* ---------- Sidebar & navigation ---------- */

    const sidebar = $("#sidebar");
    const sidebarBackdrop = $("#sidebarBackdrop");

    function openSidebar() {
      sidebar?.classList.add("open");
      sidebarBackdrop?.classList.add("show");
    }

    function closeSidebar() {
      sidebar?.classList.remove("open");
      sidebarBackdrop?.classList.remove("show");
    }

    $("#sidebarOpenBtn")?.addEventListener("click", openSidebar);
    $("#sidebarCloseBtn")?.addEventListener("click", closeSidebar);
    sidebarBackdrop?.addEventListener("click", closeSidebar);

    function switchView(view, updateHash = true) {
      const target = VIEW_META[view] ? view : "overview";
      state.activeView = target;
      $$(".nav-link[data-view]").forEach((button) => {
        button.classList.toggle("active", button.dataset.view === target);
      });
      $$(".view-section").forEach((section) => {
        section.classList.toggle("active", section.dataset.section === target);
      });
      const meta = VIEW_META[target];
      if ($("#viewTitle")) $("#viewTitle").textContent = meta.title;
      if ($("#viewSubtitle")) $("#viewSubtitle").textContent = meta.subtitle;
      closeSidebar();
      if (updateHash) {
        history.replaceState(null, "", `#${target}`);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (target === "overview") {
        window.setTimeout(() => {
          Object.values(state.charts).forEach((chart) => chart && chart.resize());
        }, 80);
      }
    }

    $$(".nav-link[data-view]").forEach((button) => {
      button.addEventListener("click", () => switchView(button.dataset.view));
    });

    /* ---------- Modals ---------- */

    function openModal(id) {
      const modal = document.getElementById(id);
      if (!modal) return;
      modal.classList.remove("hidden");
      document.body.style.overflow = "hidden";
      const focusable = modal.querySelector("input:not([type=hidden]), select, textarea, button");
      window.setTimeout(() => focusable?.focus(), 60);
    }

    function closeModal(id) {
      const modal = document.getElementById(id);
      if (!modal) return;
      modal.classList.add("hidden");
      if (!$$(".modal:not(.hidden)").length) document.body.style.overflow = "";
      if (id === "confirmModal" && state.confirmResolver) {
        const resolver = state.confirmResolver;
        state.confirmResolver = null;
        resolver(false);
      }
    }

    $$("[data-close-modal]").forEach((element) => {
      element.addEventListener("click", () => closeModal(element.dataset.closeModal));
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const openModals = $$(".modal:not(.hidden)");
      if (openModals.length) closeModal(openModals[openModals.length - 1].id);
    });

    function confirmAction({ title, message, confirmLabel = "Delete" }) {
      return new Promise((resolve) => {
        state.confirmResolver = resolve;
        if ($("#confirmTitle")) $("#confirmTitle").textContent = title;
        if ($("#confirmMessage")) $("#confirmMessage").textContent = message;
        if ($("#confirmOk")) $("#confirmOk").textContent = confirmLabel;
        openModal("confirmModal");
      });
    }

    $("#confirmOk")?.addEventListener("click", () => {
      const resolver = state.confirmResolver;
      state.confirmResolver = null;
      closeModal("confirmModal");
      if (resolver) resolver(true);
    });

    $("#confirmCancel")?.addEventListener("click", () => closeModal("confirmModal"));

    /* ---------- Rendering: user & settings ---------- */

    function renderUser() {
      const user = state.user;
      if (!user) return;
      if ($("#sidebarName")) $("#sidebarName").textContent = user.name;
      if ($("#sidebarEmail")) $("#sidebarEmail").textContent = user.email;
      if ($("#sidebarAvatar")) $("#sidebarAvatar").textContent = initials(user.name);
      if ($("#overviewGreeting")) {
        $("#overviewGreeting").textContent = `Welcome back, ${user.name.trim().split(/\s+/)[0]}`;
      }
      if ($("#sidebarTargetText")) $("#sidebarTargetText").textContent = `${user.daily_target_hours}h / day`;
      if ($("#settingsName")) $("#settingsName").value = user.name;
      if ($("#settingsEmail")) $("#settingsEmail").value = user.email;
      if ($("#settingsDailyTarget")) $("#settingsDailyTarget").value = user.daily_target_hours;
      if ($("#settingsAvatar")) $("#settingsAvatar").textContent = initials(user.name);
      if ($("#settingsJoined")) {
        $("#settingsJoined").textContent = user.created_at
          ? `Member since ${formatDate(user.created_at, { month: "long", year: "numeric" })}`
          : "Member";
      }
    }

    $("#settingsForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      clearFieldErrors(form);
      const name = $("#settingsName").value.trim();
      const hours = Number($("#settingsDailyTarget").value);
      const fields = {};
      if (name.length < 2) fields.name = "Please enter your full name.";
      if (!Number.isFinite(hours) || hours < 1 || hours > 16) {
        fields.daily_target_hours = "Choose a target between 1 and 16 hours.";
      }
      if (Object.keys(fields).length) {
        renderFieldErrors(form, fields);
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      setButtonLoading(submit, true, "Saving…");
      try {
        const updated = await apiRequest("/api/auth/profile", {
          method: "PUT",
          body: { name, daily_target_hours: hours }
        });
        state.user = updated;
        renderUser();
        showToast("Profile updated. New plans will respect your daily target.", "success");
        await refreshEverything();
      } catch (error) {
        renderFieldErrors(form, error.fields);
        showToast(error.message, "error");
      } finally {
        setButtonLoading(submit, false);
      }
    });

    /* ---------- Logout ---------- */

    async function logout() {
      try {
        await apiRequest("/api/auth/logout", { method: "POST" });
      } catch (error) {
        /* A failed logout should still send the user back to the landing page. */
      }
      window.location.href = "/";
    }

    $("#logoutBtn")?.addEventListener("click", logout);
    $("#logoutBtnSettings")?.addEventListener("click", logout);

    /* ---------- Subject & topic modals ---------- */

    function findSubject(id) {
      return state.subjects.find((subject) => subject.id === Number(id));
    }

    function findTopic(id) {
      for (const subject of state.subjects) {
        const topic = (subject.topics || []).find((item) => item.id === Number(id));
        if (topic) return topic;
      }
      return null;
    }

    function syncColorSwatches() {
      const picker = $("#subjectColor");
      if (!picker) return;
      const current = picker.value.toUpperCase();
      $$("[data-color]").forEach((button) => {
        const match = button.dataset.color.toUpperCase() === current;
        button.style.boxShadow = match ? "0 0 0 2px #fff, 0 0 0 4px #0f172a" : "none";
      });
    }

    $$("[data-color]").forEach((button) => {
      button.addEventListener("click", () => {
        const picker = $("#subjectColor");
        if (!picker) return;
        picker.value = button.dataset.color;
        syncColorSwatches();
      });
    });
    $("#subjectColor")?.addEventListener("input", syncColorSwatches);

    function openSubjectModal(subject = null) {
      const form = $("#subjectForm");
      if (!form) return;
      form.reset();
      clearFieldErrors(form);
      $("#subjectId").value = subject ? subject.id : "";
      $("#subjectModalTitle").textContent = subject ? "Edit subject" : "Add subject";
      $("#subjectName").value = subject?.name || "";
      $("#subjectExamDate").min = localIsoDate();
      $("#subjectExamDate").value = subject?.exam_date || defaultExamDate();
      $("#subjectGrade").value = subject?.target_grade || "A";
      $("#subjectColor").value = subject?.color || "#6366F1";
      syncColorSwatches();
      openModal("subjectModal");
    }

    function openTopicModal(topic = null, subjectId = null) {
      const form = $("#topicForm");
      if (!form) return;
      const subject = findSubject(subjectId ?? topic?.subject_id);
      form.reset();
      clearFieldErrors(form);
      $("#topicId").value = topic ? topic.id : "";
      $("#topicSubjectId").value = subject ? subject.id : "";
      $("#topicModalTitle").textContent = topic ? "Edit topic" : "Add topic";
      $("#topicModalSubject").textContent = subject
        ? `Syllabus topic for ${subject.name}`
        : "Build out the syllabus for this subject.";
      $("#topicTitle").value = topic?.title || "";
      $("#topicHours").value = topic?.estimated_hours ?? 2;
      $("#topicDifficulty").value = topic?.difficulty || "Medium";
      $("#topicStatus").value = topic?.status || "Pending";
      openModal("topicModal");
    }

    $("#addSubjectBtn")?.addEventListener("click", () => openSubjectModal());

    $("#subjectForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      clearFieldErrors(form);
      const id = $("#subjectId").value;
      const payload = {
        name: $("#subjectName").value.trim(),
        exam_date: $("#subjectExamDate").value,
        target_grade: $("#subjectGrade").value.trim() || "A",
        color: $("#subjectColor").value
      };
      const fields = {};
      if (!payload.name) fields.name = "Subject name is required.";
      else if (payload.name.length > 120) fields.name = "Keep the name under 120 characters.";
      if (!payload.exam_date) fields.exam_date = "Choose an exam date.";
      else if (payload.exam_date < localIsoDate()) fields.exam_date = "Exam date cannot be in the past.";
      if (Object.keys(fields).length) {
        renderFieldErrors(form, fields);
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      setButtonLoading(submit, true, "Saving…");
      try {
        await apiRequest(id ? `/api/subjects/${id}` : "/api/subjects", {
          method: id ? "PUT" : "POST",
          body: payload
        });
        closeModal("subjectModal");
        showToast(id ? "Subject updated." : "Subject added. Now add a few topics.", "success");
        await refreshEverything();
      } catch (error) {
        renderFieldErrors(form, error.fields);
        showToast(error.message, "error");
      } finally {
        setButtonLoading(submit, false);
      }
    });

    $("#topicForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      clearFieldErrors(form);
      const id = $("#topicId").value;
      const subjectId = $("#topicSubjectId").value;
      const hours = Number($("#topicHours").value);
      const payload = {
        title: $("#topicTitle").value.trim(),
        estimated_hours: hours,
        difficulty: $("#topicDifficulty").value,
        status: $("#topicStatus").value
      };
      const fields = {};
      if (!payload.title) fields.title = "Topic title is required.";
      else if (payload.title.length > 160) fields.title = "Keep the title under 160 characters.";
      if (!Number.isFinite(hours) || hours < 0.25 || hours > 200) {
        fields.estimated_hours = "Enter a value between 0.25 and 200.";
      }
      if (Object.keys(fields).length) {
        renderFieldErrors(form, fields);
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      setButtonLoading(submit, true, "Saving…");
      try {
        await apiRequest(
          id ? `/api/topics/${id}` : `/api/subjects/${subjectId}/topics`,
          { method: id ? "PUT" : "POST", body: payload }
        );
        closeModal("topicModal");
        showToast(
          id ? "Topic updated." : payload.status === "Completed"
            ? "Topic added and revisions scheduled."
            : "Topic added to the syllabus.",
          "success"
        );
        await refreshEverything();
      } catch (error) {
        renderFieldErrors(form, error.fields);
        showToast(error.message, "error");
      } finally {
        setButtonLoading(submit, false);
      }
    });

    async function deleteSubject(id) {
      const subject = findSubject(id);
      if (!subject) return;
      const confirmed = await confirmAction({
        title: `Delete ${subject.name}?`,
        message: "All topics, revision reminders, study sessions and planned blocks for this subject will be removed. This cannot be undone."
      });
      if (!confirmed) return;
      try {
        await apiRequest(`/api/subjects/${id}`, { method: "DELETE" });
        showToast("Subject deleted.", "success");
        await refreshEverything();
      } catch (error) {
        showToast(error.message, "error");
      }
    }

    async function deleteTopic(id) {
      const topic = findTopic(id);
      if (!topic) return;
      const confirmed = await confirmAction({
        title: `Delete “${topic.title}”?`,
        message: "Its revision reminders, scheduled blocks and logged sessions will be removed too."
      });
      if (!confirmed) return;
      try {
        await apiRequest(`/api/topics/${id}`, { method: "DELETE" });
        showToast("Topic deleted.", "success");
        await refreshEverything();
      } catch (error) {
        showToast(error.message, "error");
      }
    }

    /* ---------- Rendering: subjects ---------- */

    function topicRow(topic) {
      const statusClass = STATUS_CLASS[topic.status] || "status-pending";
      const difficultyClass = DIFFICULTY_CLASS[topic.difficulty] || "difficulty-medium";
      return `
        <div class="group flex items-center gap-2 rounded-lg px-2 py-2 transition hover:bg-slate-50">
          <select data-action="topic-status" data-id="${topic.id}"
            class="max-w-[7.2rem] cursor-pointer rounded-md border-0 py-1 pl-1.5 pr-5 text-[10px] font-bold ${statusClass} focus:outline-none focus:ring-2 focus:ring-brand-200"
            aria-label="Status for ${escapeHtml(topic.title)}">
            ${["Pending", "In Progress", "Completed"].map((status) =>
              `<option value="${status}" ${status === topic.status ? "selected" : ""}>${status}</option>`
            ).join("")}
          </select>
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-semibold text-slate-700">${escapeHtml(topic.title)}</p>
            <p class="text-[10px] text-slate-400">${topic.estimated_hours}h estimated · ${topic.progress_percent}% focused</p>
          </div>
          <span class="difficulty-pill ${difficultyClass} hidden sm:inline-flex">${escapeHtml(topic.difficulty)}</span>
          <button type="button" class="icon-btn h-7 w-7" data-action="edit-topic" data-id="${topic.id}" aria-label="Edit ${escapeHtml(topic.title)}">
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" class="icon-btn danger h-7 w-7" data-action="delete-topic" data-id="${topic.id}" aria-label="Delete ${escapeHtml(topic.title)}">
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </div>
      `;
    }

    function renderSubjects() {
      const grid = $("#subjectsGrid");
      if (!grid) return;
      if (!state.subjects.length) {
        grid.innerHTML = `
          <div class="xl:col-span-2">
            ${emptyState("No subjects yet", "Add your first subject with its exam date, then break the syllabus into topics.")}
            <div class="mt-2 flex justify-center">
              <button type="button" class="btn btn-primary btn-sm" data-action="add-subject">Add your first subject</button>
            </div>
          </div>
        `;
        return;
      }

      grid.innerHTML = state.subjects.map((subject) => {
        const color = safeColor(subject.color);
        const days = subject.days_left;
        const countdownLabel = days < 0 ? "Exam passed" : days === 0 ? "Exam today" : `${days}d to exam`;
        const countdownClass = days <= 3 ? "bg-rose-50 text-rose-600" : days <= 7 ? "bg-amber-50 text-amber-600" : "bg-slate-100 text-slate-500";
        const topics = subject.topics || [];
        return `
          <article class="subject-card rounded-2xl border border-slate-200 bg-white p-5 pl-6" style="--subject-color:${color}">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background:${color}"></span>
                  <h3 class="truncate font-display text-base font-extrabold">${escapeHtml(subject.name)}</h3>
                </div>
                <p class="mt-1 text-[11px] text-slate-400">
                  ${formatDate(subject.exam_date, { month: "short", day: "numeric", year: "numeric" })} · Target ${escapeHtml(subject.target_grade)}
                </p>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <span class="rounded-full px-2 py-1 text-[10px] font-bold ${countdownClass}">${countdownLabel}</span>
                <button type="button" class="icon-btn h-7 w-7" data-action="edit-subject" data-id="${subject.id}" aria-label="Edit ${escapeHtml(subject.name)}">
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
                <button type="button" class="icon-btn danger h-7 w-7" data-action="delete-subject" data-id="${subject.id}" aria-label="Delete ${escapeHtml(subject.name)}">
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                </button>
              </div>
            </div>

            <div class="mt-4">
              <div class="flex items-center justify-between text-[11px] font-semibold">
                <span class="text-slate-500">${subject.topics_completed}/${subject.topics_total} topics completed</span>
                <span class="text-slate-700">${subject.completion_percent}%</span>
              </div>
              <div class="progress-track mt-1.5">
                <div class="progress-fill" style="width:${subject.completion_percent}%;background:${color}"></div>
              </div>
            </div>

            <div class="mt-4 space-y-1">
              ${topics.length
                ? topics.map(topicRow).join("")
                : `<p class="rounded-lg bg-slate-50 px-3 py-3 text-[11px] text-slate-400">No topics yet. Add the first one below.</p>`}
            </div>

            <button type="button" class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 py-2.5 text-[11px] font-bold text-slate-500 transition hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-700" data-action="add-topic" data-id="${subject.id}">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
              Add topic
            </button>
          </article>
        `;
      }).join("");
    }

    $("#subjectsGrid")?.addEventListener("click", (event) => {
      const actionEl = event.target.closest("[data-action]");
      if (!actionEl) return;
      const id = Number(actionEl.dataset.id);
      switch (actionEl.dataset.action) {
        case "edit-subject": openSubjectModal(findSubject(id)); break;
        case "delete-subject": deleteSubject(id); break;
        case "add-topic": openTopicModal(null, id); break;
        case "edit-topic": {
          const topic = findTopic(id);
          if (topic) openTopicModal(topic, topic.subject_id);
          break;
        }
        case "delete-topic": deleteTopic(id); break;
        default: break;
      }
    });

    $("#subjectsGrid")?.addEventListener("change", async (event) => {
      const select = event.target.closest('[data-action="topic-status"]');
      if (!select) return;
      try {
        await apiRequest(`/api/topics/${select.dataset.id}`, {
          method: "PUT",
          body: { status: select.value }
        });
        showToast(
          select.value === "Completed"
            ? "Topic completed. Revisions scheduled for 1, 3 and 7 days."
            : "Topic status updated.",
          "success"
        );
      } catch (error) {
        showToast(error.message, "error");
      }
      await refreshEverything();
    });

    function renderOverviewSubjects() {
      const container = $("#overviewSubjects");
      if (!container) return;
      if (!state.subjects.length) {
        container.innerHTML = `<div class="sm:col-span-2 xl:col-span-4">${emptyState("Your syllabus is empty", "Add a subject to start building your study plan.")}</div>`;
        return;
      }
      container.innerHTML = state.subjects.map((subject) => {
        const days = subject.days_left;
        return `
          <button type="button" class="rounded-xl border border-slate-100 p-3.5 text-left transition hover:border-brand-200 hover:bg-brand-50/30" data-view-target="subjects">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 shrink-0 rounded-full" style="background:${safeColor(subject.color)}"></span>
              <p class="truncate text-xs font-bold text-slate-700">${escapeHtml(subject.name)}</p>
            </div>
            <p class="mt-2 text-[10px] text-slate-400">${days < 0 ? "Exam passed" : days === 0 ? "Exam today" : `${days} days left`} · ${subject.completion_percent}% done</p>
            <div class="progress-track mt-1.5">
              <div class="progress-fill" style="width:${subject.completion_percent}%;background:${safeColor(subject.color)}"></div>
            </div>
          </button>
        `;
      }).join("");
    }

    /* ---------- Rendering: schedule ---------- */

    function taskRow(task, missed = false) {
      return `
        <label class="task-row flex items-center gap-3 px-5 py-3 ${task.done ? "done" : ""}">
          <input type="checkbox" class="custom-checkbox" data-action="toggle-task" data-id="${task.id}" ${task.done ? "checked" : ""} ${missed ? "disabled" : ""}>
          <span class="h-2 w-2 shrink-0 rounded-full" style="background:${safeColor(task.subject_color)}"></span>
          <div class="min-w-0 flex-1">
            <p class="task-title truncate text-xs font-semibold text-slate-700">${escapeHtml(task.topic_title)}</p>
            <p class="text-[10px] text-slate-400">${escapeHtml(task.subject_name)} · ${escapeHtml(task.difficulty || "Medium")}</p>
          </div>
          ${missed ? `<span class="rounded-full bg-rose-50 px-2 py-0.5 text-[9px] font-bold text-rose-600">overdue</span>` : ""}
          <span class="text-[10px] font-bold text-slate-500">${formatMinutes(task.planned_minutes)}</span>
        </label>
      `;
    }

    function renderSchedule() {
      const summary = state.schedule.summary || {};
      const days = state.schedule.days || [];
      const missed = state.schedule.missed || [];
      const dailyCap = summary.daily_cap_minutes || 240;

      if ($("#scheduleSummary")) {
        const todayPct = Math.min(100, Math.round(((summary.today_planned_minutes || 0) / Math.max(1, dailyCap)) * 100));
        $("#scheduleSummary").innerHTML = `
          <div class="rounded-xl border border-slate-200 bg-white p-4">
            <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Daily cap</p>
            <p class="mt-1 font-display text-xl font-extrabold">${formatMinutes(dailyCap)}</p>
            <p class="text-[10px] text-slate-400">from your profile target</p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-4">
            <div class="flex items-center justify-between">
              <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Planned today</p>
              <span class="text-[10px] font-bold text-brand-600">${todayPct}%</span>
            </div>
            <p class="mt-1 font-display text-xl font-extrabold">${formatMinutes(summary.today_planned_minutes || 0)}</p>
            <div class="progress-track mt-1.5"><div class="progress-fill gradient-brand" style="width:${todayPct}%"></div></div>
          </div>
          <div class="rounded-xl border ${missed.length ? "border-rose-100 bg-rose-50/40" : "border-slate-200 bg-white"} p-4">
            <p class="text-[10px] font-bold uppercase tracking-wide ${missed.length ? "text-rose-500" : "text-slate-400"}">Missed blocks</p>
            <p class="mt-1 font-display text-xl font-extrabold ${missed.length ? "text-rose-600" : ""}">${formatMinutes(summary.missed_minutes || 0)}</p>
            <p class="text-[10px] ${missed.length ? "text-rose-500" : "text-slate-400"}">${missed.length ? `${missed.length} task(s) need redistributing` : "You're on track"}</p>
          </div>
        `;
      }

      if ($("#sidebarTargetBar")) {
        const pct = Math.min(100, Math.round(((summary.today_planned_minutes || 0) / Math.max(1, dailyCap)) * 100));
        $("#sidebarTargetBar").style.width = `${pct}%`;
      }
      if ($("#sidebarTargetHint")) {
        $("#sidebarTargetHint").textContent = `${formatMinutes(summary.today_planned_minutes || 0)} planned today · cap ${formatMinutes(dailyCap)}`;
      }

      const list = $("#scheduleList");
      if (!list) return;

      let html = "";
      if (missed.length) {
        html += `
          <div class="rounded-2xl border border-rose-100 bg-white">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-rose-50 px-5 py-3.5">
              <div class="flex items-center gap-2">
                <span class="grid h-8 w-8 place-items-center rounded-lg bg-rose-50 text-rose-500">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 8v5M12 17h.01"/><circle cx="12" cy="12" r="9"/></svg>
                </span>
                <div>
                  <p class="font-display text-sm font-bold">Missed blocks</p>
                  <p class="text-[10px] text-slate-400">${missed.length} overdue task(s) · ${formatMinutes(summary.missed_minutes || 0)}</p>
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-action="reschedule-missed">Redistribute</button>
            </div>
            <div class="divide-y divide-slate-50">${missed.map((task) => taskRow(task, true)).join("")}</div>
          </div>
        `;
      }

      if (!days.length) {
        html += emptyState(
          "No study blocks yet",
          "Add subjects and topics, then generate a plan. It will spread your work across the days before each exam."
        );
      } else {
        html += days.map((day) => {
          const date = new Date(`${day.date}T00:00:00`);
          const isTomorrow = day.date === localIsoDate(new Date(Date.now() + 86400000));
          const title = day.is_today ? "Today" : isTomorrow ? "Tomorrow" : date.toLocaleDateString(undefined, { weekday: "long" });
          const subtitle = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
          const capPct = Math.min(100, Math.round((day.total_minutes / Math.max(1, dailyCap)) * 100));
          return `
            <div class="rounded-2xl border border-slate-200 bg-white">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                <div class="flex items-center gap-2.5">
                  <span class="grid h-9 w-9 place-items-center rounded-xl ${day.is_today ? "gradient-brand text-white" : "bg-slate-100 text-slate-500"}">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                  </span>
                  <div>
                    <p class="font-display text-sm font-bold">${title}</p>
                    <p class="text-[10px] text-slate-400">${subtitle} · ${day.tasks.length} block(s)</p>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <div class="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 sm:block">
                    <div class="h-full rounded-full bg-brand-500" style="width:${capPct}%"></div>
                  </div>
                  <span class="soft-pill">${formatMinutes(day.total_minutes)} planned</span>
                </div>
              </div>
              <div class="divide-y divide-slate-50">${day.tasks.map((task) => taskRow(task)).join("")}</div>
            </div>
          `;
        }).join("");
      }

      list.innerHTML = html;
    }

    $("#scheduleList")?.addEventListener("change", async (event) => {
      const checkbox = event.target.closest('[data-action="toggle-task"]');
      if (!checkbox) return;
      try {
        await apiRequest(`/api/schedule/tasks/${checkbox.dataset.id}`, {
          method: "PATCH",
          body: { done: checkbox.checked }
        });
        showToast(checkbox.checked ? "Block completed." : "Block reopened.", "success");
      } catch (error) {
        showToast(error.message, "error");
      }
      await refreshEverything();
    });

    /* ---------- Rendering: revisions ---------- */

    function revisionCard(item, showButton = true) {
      const overdue = item.days_until < 0;
      const dueLabel = overdue
        ? `${Math.abs(item.days_until)}d overdue`
        : item.days_until === 0
          ? "Due today"
          : `Due in ${item.days_until}d`;
      return `
        <div class="flex items-center gap-3 rounded-xl border ${overdue ? "border-rose-100 bg-rose-50/40" : "border-slate-100"} p-3">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg ${overdue ? "bg-white text-rose-500 shadow-sm" : "bg-slate-100 text-slate-500"}">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="h-1.5 w-1.5 shrink-0 rounded-full" style="background:${safeColor(item.subject_color)}"></span>
              <p class="truncate text-xs font-bold text-slate-800">${escapeHtml(item.topic_title)}</p>
            </div>
            <p class="text-[10px] text-slate-500">${escapeHtml(item.subject_name)} · ${item.interval_days}-day revision · <span class="${overdue ? "font-semibold text-rose-500" : ""}">${dueLabel}</span></p>
          </div>
          ${showButton ? `<button type="button" class="btn btn-secondary btn-sm shrink-0" data-action="complete-revision" data-id="${item.id}">Mark revised</button>` : ""}
        </div>
      `;
    }

    function renderRevisions() {
      const due = state.revisions.due || [];
      const upcoming = state.revisions.upcoming || [];

      if ($("#revisionsDueCount")) $("#revisionsDueCount").textContent = `${due.length} due`;
      if ($("#revisionsUpcomingCount")) $("#revisionsUpcomingCount").textContent = `${upcoming.length} upcoming`;
      if ($("#navRevisionBadge")) {
        $("#navRevisionBadge").textContent = due.length;
        $("#navRevisionBadge").classList.toggle("hidden", due.length === 0);
      }
      if ($("#revisionsDueList")) {
        $("#revisionsDueList").innerHTML = due.length
          ? due.map((item) => revisionCard(item, true)).join("")
          : emptyState("Nothing due right now", "Completed topics will appear here after 1, 3 and 7 days.");
      }
      if ($("#revisionsUpcomingList")) {
        $("#revisionsUpcomingList").innerHTML = upcoming.length
          ? upcoming.map((item) => revisionCard(item, false)).join("")
          : emptyState("No upcoming revisions", "Mark a topic completed to schedule its revision cycle.");
      }
      if ($("#overviewRevisions")) {
        $("#overviewRevisions").innerHTML = due.length
          ? due.slice(0, 3).map((item) => revisionCard(item, true)).join("")
          : emptyState("All caught up", "No revisions due today. Keep focusing.");
      }
      if ($("#overviewRevisionsCount")) {
        $("#overviewRevisionsCount").textContent = due.length
          ? `${due.length} topic(s) waiting for review`
          : "Nothing due today";
      }
    }

    async function completeRevision(id) {
      try {
        await apiRequest(`/api/revisions/${id}/complete`, { method: "POST" });
        showToast("Revision marked complete. Nice recall.", "success");
        await refreshEverything();
      } catch (error) {
        showToast(error.message, "error");
      }
    }

    /* ---------- Rendering: analytics & charts ---------- */

    function renderWeeklyChart(data) {
      if (typeof Chart === "undefined") return;
      const canvas = $("#weeklyChart");
      if (!canvas) return;
      if (state.charts.weekly) state.charts.weekly.destroy();
      const ctx = canvas.getContext("2d");
      const gradient = ctx.createLinearGradient(0, 0, 0, 260);
      gradient.addColorStop(0, "rgba(99, 102, 241, 0.95)");
      gradient.addColorStop(1, "rgba(139, 92, 246, 0.55)");
      state.charts.weekly = new Chart(ctx, {
        type: "bar",
        data: {
          labels: data.map((item) => item.label),
          datasets: [{
            label: "Focused minutes",
            data: data.map((item) => item.minutes),
            backgroundColor: gradient,
            hoverBackgroundColor: "#4f46e5",
            borderRadius: 8,
            maxBarThickness: 42
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: "#0f172a",
              padding: 10,
              cornerRadius: 8,
              displayColors: false,
              callbacks: { label: (context) => ` ${context.parsed.y} min focused` }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: "#94a3b8", font: { size: 11, family: "Inter" } }
            },
            y: {
              beginAtZero: true,
              grid: { color: "#f1f5f9" },
              border: { display: false },
              ticks: {
                color: "#94a3b8",
                font: { size: 10, family: "Inter" },
                maxTicksLimit: 5,
                callback: (value) => `${value}m`
              }
            }
          }
        }
      });
    }

    function renderSubjectChart(data) {
      if (typeof Chart === "undefined") return;
      const canvas = $("#subjectChart");
      if (!canvas) return;
      if (state.charts.subject) state.charts.subject.destroy();
      const source = data.length ? data : [{ subject: "No focus yet", minutes: 1, color: "#e2e8f0" }];
      state.charts.subject = new Chart(canvas.getContext("2d"), {
        type: "doughnut",
        data: {
          labels: source.map((item) => item.subject),
          datasets: [{
            data: source.map((item) => Math.max(1, item.minutes)),
            backgroundColor: source.map((item) => safeColor(item.color)),
            borderColor: "#fff",
            borderWidth: 4,
            hoverOffset: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: "68%",
          plugins: {
            legend: {
              position: "bottom",
              labels: {
                boxWidth: 8,
                boxHeight: 8,
                usePointStyle: true,
                pointStyle: "circle",
                padding: 12,
                color: "#64748b",
                font: { size: 10, family: "Inter" }
              }
            },
            tooltip: {
              backgroundColor: "#0f172a",
              padding: 10,
              cornerRadius: 8,
              callbacks: {
                label: (context) => ` ${context.label}: ${formatMinutes(context.parsed)}`
              }
            }
          }
        }
      });
    }

    function renderAnalytics() {
      const analytics = state.analytics;
      const kpis = analytics?.kpis || {};
      const exam = kpis.next_exam;

      if ($("#kpiExamValue")) {
        $("#kpiExamValue").textContent = exam ? (exam.days_left === 0 ? "Today" : `${exam.days_left}d`) : "—";
      }
      if ($("#kpiExamLabel")) {
        $("#kpiExamLabel").textContent = exam
          ? `${exam.subject} · ${formatDate(exam.exam_date, { month: "short", day: "numeric" })}`
          : "No exams scheduled";
      }
      if ($("#kpiCompletionValue")) $("#kpiCompletionValue").textContent = `${kpis.syllabus_completion ?? 0}%`;
      if ($("#kpiCompletionBar")) $("#kpiCompletionBar").style.width = `${kpis.syllabus_completion ?? 0}%`;
      if ($("#kpiCompletionLabel")) {
        $("#kpiCompletionLabel").textContent = `${kpis.topics_completed ?? 0} of ${kpis.topics_total ?? 0} topics completed`;
      }
      if ($("#kpiWeeklyValue")) $("#kpiWeeklyValue").textContent = `${kpis.weekly_focus_hours ?? 0}h`;
      if ($("#kpiWeeklyLabel")) $("#kpiWeeklyLabel").textContent = "Across the last 7 days";
      if ($("#kpiRevisionValue")) $("#kpiRevisionValue").textContent = kpis.revisions_due_today ?? 0;
      if ($("#kpiRevisionLabel")) {
        $("#kpiRevisionLabel").textContent = (kpis.revisions_due_today ?? 0) === 0
          ? "Nothing due. Nice."
          : "Topics waiting for review";
      }

      renderWeeklyChart(analytics?.weekly_focus || []);
      renderSubjectChart(analytics?.subject_hours || []);
    }

    function renderTodayPlan() {
      const list = $("#todayPlanList");
      if (!list) return;
      const today = (state.schedule.days || []).find((day) => day.is_today);
      const tasks = today?.tasks || [];
      if ($("#todayPlanCount")) {
        $("#todayPlanCount").textContent = tasks.length
          ? `${tasks.length} block(s) · ${formatMinutes(today.total_minutes)} planned`
          : "No blocks scheduled today";
      }
      list.innerHTML = tasks.length
        ? tasks.slice(0, 5).map((task) => `
            <div class="flex items-center gap-2.5 rounded-lg bg-slate-50/80 px-3 py-2.5">
              <span class="h-2 w-2 shrink-0 rounded-full" style="background:${safeColor(task.subject_color)}"></span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-[11px] font-semibold text-slate-700">${escapeHtml(task.topic_title)}</p>
                <p class="text-[10px] text-slate-400">${escapeHtml(task.subject_name)} · ${escapeHtml(task.difficulty || "Medium")}</p>
              </div>
              <span class="text-[10px] font-bold text-slate-500">${formatMinutes(task.planned_minutes)}</span>
            </div>
          `).join("")
        : emptyState("A clear day", "No study blocks scheduled for today. Generate a plan or enjoy the breathing room.");
    }

    /* ---------- Rendering: timer ---------- */

    function timerTopicOptions() {
      const groups = [];
      state.subjects.forEach((subject) => {
        const topics = (subject.topics || []).filter((topic) => topic.status !== "Completed");
        if (!topics.length) return;
        groups.push({ subject, topics });
      });
      return groups;
    }

    function renderTimerTopics() {
      const select = $("#timerTopic");
      if (!select) return;
      const previous = select.value;
      const groups = timerTopicOptions();
      select.innerHTML = `<option value="">Select a topic…</option>` + groups.map(({ subject, topics }) => `
        <optgroup label="${escapeHtml(subject.name)}">
          ${topics.map((topic) => `<option value="${topic.id}">${escapeHtml(topic.title)} · ${topic.estimated_hours}h</option>`).join("")}
        </optgroup>
      `).join("");
      if (Array.from(select.options).some((option) => option.value === previous)) {
        select.value = previous;
      }
      const count = groups.reduce((sum, group) => sum + group.topics.length, 0);
      if ($("#timerTopicHint")) {
        $("#timerTopicHint").textContent = count
          ? "One topic per session keeps your progress honest."
          : "No open topics available. Add a subject and topic first.";
      }
      select.disabled = state.timer.running;
    }

    $("#timerTopic")?.addEventListener("change", () => {
      const select = $("#timerTopic");
      if (!select || !$("#timerTopicHint")) return;
      const topic = findTopic(select.value);
      $("#timerTopicHint").textContent = topic
        ? `${topic.subject_name} · ${topic.estimated_hours}h estimated · ${topic.progress_percent}% focused so far`
        : "Pick a topic to link this focus session to.";
    });

    function renderTimer() {
      const timer = state.timer;
      const minutes = Math.floor(timer.remaining / 60);
      const seconds = timer.remaining % 60;
      const display = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

      if ($("#timerDisplay")) $("#timerDisplay").textContent = display;
      if ($("#timerStateLabel")) {
        $("#timerStateLabel").textContent = timer.running
          ? timer.mode === "focus" ? "Focus in progress" : "Recharging"
          : timer.mode === "focus" ? "Ready to focus" : "Ready for a break";
      }
      if ($("#timerModeLabel")) {
        $("#timerModeLabel").textContent = timer.mode === "focus" ? `Pomodoro ${timer.pomodoro}` : "Recovery";
      }
      if ($("#timerRingProgress")) {
        const ratio = timer.total > 0 ? timer.remaining / timer.total : 0;
        const offset = TIMER_CIRCUMFERENCE * (1 - ratio);
        $("#timerRingProgress").style.strokeDasharray = `${TIMER_CIRCUMFERENCE}`;
        $("#timerRingProgress").style.strokeDashoffset = `${offset}`;
      }

      const start = $("#timerStartBtn");
      const pause = $("#timerPauseBtn");
      if (start) {
        start.textContent = timer.mode === "focus" ? "Start focus" : "Start break";
        start.classList.toggle("hidden", timer.running);
      }
      if (pause) pause.classList.toggle("hidden", !timer.running);
      if ($("#timerRingWrap")) $("#timerRingWrap").classList.toggle("timer-running", timer.running);
      if ($("#timerModeFocus")) {
        $("#timerModeFocus").disabled = timer.running;
        $("#timerModeFocus").classList.toggle("bg-white", timer.mode === "focus");
        $("#timerModeFocus").classList.toggle("shadow-sm", timer.mode === "focus");
        $("#timerModeFocus").classList.toggle("text-slate-900", timer.mode === "focus");
        $("#timerModeFocus").classList.toggle("text-slate-500", timer.mode !== "focus");
      }
      if ($("#timerModeBreak")) {
        $("#timerModeBreak").disabled = timer.running;
        $("#timerModeBreak").classList.toggle("bg-white", timer.mode === "break");
        $("#timerModeBreak").classList.toggle("shadow-sm", timer.mode === "break");
        $("#timerModeBreak").classList.toggle("text-slate-900", timer.mode === "break");
        $("#timerModeBreak").classList.toggle("text-slate-500", timer.mode !== "break");
      }
      if ($("#timerTopic")) $("#timerTopic").disabled = timer.running;
      document.title = timer.running ? `${display} · StudyFlow AI` : "Dashboard · StudyFlow AI";
    }

    function stopTimer() {
      if (state.timer.intervalId) {
        window.clearInterval(state.timer.intervalId);
        state.timer.intervalId = null;
      }
      state.timer.running = false;
      state.timer.endsAt = null;
    }

    function setTimerMode(mode) {
      stopTimer();
      state.timer.mode = mode;
      state.timer.total = mode === "focus" ? 25 * 60 : 5 * 60;
      state.timer.remaining = state.timer.total;
      renderTimer();
    }

    function playChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        [880, 1174.66].forEach((frequency, index) => {
          const oscillator = ctx.createOscillator();
          const gain = ctx.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          const startAt = now + index * 0.18;
          gain.gain.setValueAtTime(0.0001, startAt);
          gain.gain.exponentialRampToValueAtTime(0.08, startAt + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.35);
          oscillator.connect(gain).connect(ctx.destination);
          oscillator.start(startAt);
          oscillator.stop(startAt + 0.4);
        });
        window.setTimeout(() => ctx.close(), 1200);
      } catch (error) {
        /* Audio is a nice-to-have; never break the timer because of it. */
      }
    }

    async function completeTimer() {
      const finishedMode = state.timer.mode;
      const finishedMinutes = Math.round(state.timer.total / 60);
      const topicId = state.timer.topicId;
      stopTimer();
      playChime();

      if (finishedMode === "focus" && topicId) {
        try {
          await apiRequest("/api/sessions", {
            method: "POST",
            body: { topic_id: Number(topicId), minutes: finishedMinutes, session_type: "focus" }
          });
          showToast(`${finishedMinutes}-minute focus session logged. Take your break.`, "success");
          state.timer.pomodoro += 1;
          await refreshEverything();
        } catch (error) {
          showToast(error.message, "error");
        }
      } else if (finishedMode === "focus") {
        showToast("Focus session finished. Pick a topic next time to log it.", "info");
      } else {
        showToast("Break over. Ready for another focus round?", "info");
      }

      setTimerMode(finishedMode === "focus" ? "break" : "focus");
    }

    $("#timerStartBtn")?.addEventListener("click", () => {
      const timer = state.timer;
      if (timer.running) return;
      if (timer.mode === "focus" && !$("#timerTopic")?.value) {
        showToast("Choose a topic before starting a focus session.", "error");
        $("#timerTopic")?.focus();
        return;
      }
      timer.topicId = $("#timerTopic")?.value || "";
      timer.running = true;
      timer.endsAt = Date.now() + timer.remaining * 1000;
      timer.intervalId = window.setInterval(() => {
        const remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
        timer.remaining = remaining;
        if (remaining <= 0) {
          completeTimer();
          return;
        }
        renderTimer();
      }, 1000);
      renderTimer();
    });

    $("#timerPauseBtn")?.addEventListener("click", () => {
      const timer = state.timer;
      if (!timer.running) return;
      timer.remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
      stopTimer();
      renderTimer();
      $("#timerStartBtn")?.classList.remove("hidden");
    });

    $("#timerResetBtn")?.addEventListener("click", () => {
      stopTimer();
      state.timer.remaining = state.timer.total;
      renderTimer();
    });

    $("#timerModeFocus")?.addEventListener("click", () => setTimerMode("focus"));
    $("#timerModeBreak")?.addEventListener("click", () => setTimerMode("break"));

    function renderTodaySessions(data) {
      state.todaySessions = data || { total_minutes: 0, sessions: [] };
      if ($("#timerTodayMinutes")) $("#timerTodayMinutes").textContent = formatMinutes(state.todaySessions.total_minutes);
      if ($("#timerTodaySessions")) $("#timerTodaySessions").textContent = state.todaySessions.sessions.length;
      if ($("#timerRecent")) {
        $("#timerRecent").innerHTML = state.todaySessions.sessions.length
          ? state.todaySessions.sessions.slice(0, 4).map((session) => `
              <div class="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                <p class="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-600">${escapeHtml(session.topic_title || "Focus session")}</p>
                <span class="text-[10px] font-bold text-slate-400">${formatMinutes(session.minutes)}</span>
              </div>
            `).join("")
          : `<p class="text-[11px] text-slate-400">No sessions yet today. The first one is the hardest.</p>`;
      }
    }

    /* ---------- Generating & rescheduling ---------- */

    async function handleGenerate() {
      const buttons = [$("#generatePlanBtn"), ...$$('[data-action="generate-plan"]')].filter(Boolean);
      if (buttons.some((button) => button.disabled)) return;
      buttons.forEach((button) => setButtonLoading(button, true, "Planning…"));
      try {
        const result = await apiRequest("/api/schedule/generate", { method: "POST" });
        showToast(
          result.tasks_created
            ? `Plan ready: ${result.tasks_created} block(s) · ${formatMinutes(result.minutes_scheduled)} across ${result.days_used} day(s).`
            : "Nothing left to schedule. Add topics or increase your daily target.",
          result.tasks_created ? "success" : "info"
        );
        await refreshEverything();
      } catch (error) {
        showToast(error.message, "error");
      } finally {
        buttons.forEach((button) => setButtonLoading(button, false));
      }
    }

    async function handleReschedule() {
      const buttons = [$("#rescheduleBtn")].filter(Boolean);
      buttons.forEach((button) => setButtonLoading(button, true, "Rescheduling…"));
      try {
        const result = await apiRequest("/api/schedule/reschedule", { method: "POST" });
        showToast(
          result.missed_tasks
            ? `Redistributed ${result.missed_tasks} missed block(s) · ${formatMinutes(result.redistributed_minutes)}.`
            : "No missed blocks. Your plan is already up to date.",
          result.missed_tasks ? "success" : "info"
        );
        await refreshEverything();
      } catch (error) {
        showToast(error.message, "error");
      } finally {
        buttons.forEach((button) => setButtonLoading(button, false));
      }
    }

    $("#generatePlanBtn")?.addEventListener("click", handleGenerate);
    $("#rescheduleBtn")?.addEventListener("click", handleReschedule);

    /* ---------- Global delegated actions ---------- */

    document.addEventListener("click", (event) => {
      const navTarget = event.target.closest("[data-view-target]");
      if (navTarget) {
        switchView(navTarget.dataset.viewTarget);
        return;
      }
      const actionEl = event.target.closest("[data-action]");
      if (!actionEl) return;
      switch (actionEl.dataset.action) {
        case "generate-plan": handleGenerate(); break;
        case "reschedule-missed": handleReschedule(); break;
        case "complete-revision": completeRevision(Number(actionEl.dataset.id)); break;
        case "add-subject": openSubjectModal(); break;
        default: break;
      }
    });

    /* ---------- Data loading ---------- */

    async function refreshEverything() {
      try {
        const [subjects, schedule, revisions, analytics, todaySessions] = await Promise.all([
          apiRequest("/api/subjects"),
          apiRequest("/api/schedule"),
          apiRequest("/api/revisions"),
          apiRequest("/api/analytics"),
          apiRequest("/api/sessions/today")
        ]);
        state.subjects = subjects;
        state.schedule = schedule;
        state.revisions = revisions;
        state.analytics = analytics;
        renderSubjects();
        renderOverviewSubjects();
        renderSchedule();
        renderTodayPlan();
        renderRevisions();
        renderAnalytics();
        renderTimerTopics();
        renderTodaySessions(todaySessions);
      } catch (error) {
        showToast(error.message, "error");
      }
    }

    async function bootstrap() {
      try {
        const user = await apiRequest("/api/auth/me");
        state.user = user;
        renderUser();
        switchView((window.location.hash || "#overview").slice(1), false);
        renderTimer();
        await refreshEverything();
      } catch (error) {
        showToast(error.message, "error");
      }
    }

    bootstrap();
  }

  /* ---------------------------------------------------------------------
     Boot
     --------------------------------------------------------------------- */

  if (page === "landing") initLanding();
  else if (page === "auth") initAuth();
  else if (page === "dashboard") initDashboard();
})();
