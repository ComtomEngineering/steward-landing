/**
 * Steward Subscriber Preferences Controller
 * Powers /preferences/ (magic-link request + authenticated preference editor).
 */

const FALLBACK_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Argentina/Buenos_Aires",
  "America/Sao_Paulo",
  "America/Mexico_City",
  "America/Toronto",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Amsterdam",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Kolkata",
  "Australia/Sydney",
];

const FALLBACK_TOPICS = [
  {
    slug: "ai",
    label: "AI & Machine Learning",
    description:
      "LLMs, foundation models, agents, training, inference, and ML research.",
  },
  {
    slug: "systems",
    label: "Systems & Infrastructure",
    description:
      "Linux, databases, Rust/C++, compilers, distributed systems, and networking.",
  },
  {
    slug: "security",
    label: "Security & Privacy",
    description:
      "Vulnerabilities, CVEs, cryptography, privacy, and reverse engineering.",
  },
  {
    slug: "devtools",
    label: "DevTools & Engineering",
    description:
      "Developer tooling, languages, testing, CI/CD, observability, and architecture.",
  },
  {
    slug: "web",
    label: "Web & Frontend",
    description:
      "Browsers, CSS, JavaScript/TypeScript, WebGPU, standards, and performance.",
  },
  {
    slug: "startups",
    label: "Startups & Business",
    description:
      "Founders, SaaS, bootstrapping, product launches, pricing, and industry strategy.",
  },
  {
    slug: "science",
    label: "Science & Hardware",
    description:
      "Physics, biology, space, semiconductors, robotics, energy, and mathematics.",
  },
];

function getSupportedTimezones(extraTz) {
  let zones = FALLBACK_TIMEZONES.slice();
  try {
    if (
      typeof Intl !== "undefined" &&
      typeof Intl.supportedValuesOf === "function"
    ) {
      const nativeZones = Intl.supportedValuesOf("timeZone");
      if (Array.isArray(nativeZones) && nativeZones.length > 0) {
        zones = nativeZones.slice();
      }
    }
  } catch (_err) {
    // Fall back to curated timezone list
  }
  if (!zones.includes("UTC")) {
    zones.unshift("UTC");
  }
  if (extraTz && !zones.includes(extraTz)) {
    zones.unshift(extraTz);
  }
  return zones;
}

function detectBrowserTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || "UTC";
  } catch (_err) {
    return "UTC";
  }
}

function formatHourOption(hour) {
  const padded = String(hour).padStart(2, "0");
  const suffix = hour < 12 ? "AM" : "PM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${padded}:00 (${twelve}:00 ${suffix})`;
}

class PreferencesApp {
  constructor(options = {}) {
    const config =
      options.config ||
      (typeof window !== "undefined" && window.StripeConfig) ||
      {};
    this.baseUrl =
      options.baseUrl ||
      config.baseUrl ||
      "https://api.steward.comtom.engineering";
    this.token = null;
    this.plan = "daily";
    this.availableTopics = FALLBACK_TOPICS;
  }

  init() {
    this.loadingEl = document.getElementById("prefs-loading");
    this.requestSection = document.getElementById("request-link-section");
    this.editorSection = document.getElementById("prefs-editor-section");
    this.requestForm = document.getElementById("request-link-form");
    this.requestEmailInput = document.getElementById("request-email-input");
    this.requestBtn = document.getElementById("request-link-btn");
    this.requestStatus = document.getElementById("request-status");

    this.accountEmailEl = document.getElementById("account-email");
    this.accountPlanEl = document.getElementById("account-plan-badge");
    this.prefsForm = document.getElementById("prefs-form");
    this.topicsContainer = document.getElementById("topics-grid");
    this.hourSelect = document.getElementById("preferred-hour-select");
    this.timezoneSelect = document.getElementById("timezone-select");
    this.weekdaysSection = document.getElementById("weekdays-only-section");
    this.weekdaysToggle = document.getElementById("weekdays-only-toggle");
    this.includePapersToggle = document.getElementById("include-papers-toggle");
    this.weeklyDaySection = document.getElementById("weekly-day-section");
    this.weeklyDaySelect = document.getElementById("weekly-day-select");
    this.saveBtn = document.getElementById("save-prefs-btn");
    this.editorStatus = document.getElementById("editor-status");

    this.populateHourOptions();

    if (this.requestForm) {
      this.requestForm.addEventListener("submit", (e) =>
        this.handleRequestLink(e),
      );
    }
    if (this.prefsForm) {
      this.prefsForm.addEventListener("submit", (e) =>
        this.handleSavePreferences(e),
      );
    }

    const params = new URLSearchParams(window.location.search);
    const token = (params.get("token") || "").trim();
    if (token) {
      this.token = token;
      // Remove token from visible URL bar after capturing it in memory.
      if (
        typeof window.history !== "undefined" &&
        typeof window.history.replaceState === "function"
      ) {
        try {
          window.history.replaceState(null, "", window.location.pathname);
        } catch (_err) {
          // Ignore in restricted history contexts
        }
      }
      return this.loadPreferences();
    }

    this.showRequestView();
    return Promise.resolve();
  }

  populateHourOptions() {
    if (!this.hourSelect) return;
    this.hourSelect.innerHTML = "";
    for (let h = 0; h < 24; h += 1) {
      const opt = document.createElement("option");
      opt.value = String(h);
      opt.textContent = formatHourOption(h);
      this.hourSelect.appendChild(opt);
    }
  }

  populateTimezoneOptions(selectedTz) {
    if (!this.timezoneSelect) return;
    const zones = getSupportedTimezones(selectedTz);
    this.timezoneSelect.innerHTML = "";
    zones.forEach((tz) => {
      const opt = document.createElement("option");
      opt.value = tz;
      opt.textContent = tz.replace(/_/g, " ");
      this.timezoneSelect.appendChild(opt);
    });
    this.timezoneSelect.value = selectedTz || detectBrowserTimezone();
  }

  showLoading(isLoading) {
    if (this.loadingEl) {
      this.loadingEl.hidden = !isLoading;
      this.loadingEl.style.display = isLoading ? "block" : "none";
    }
  }

  showRequestView(errorMessage = "") {
    this.showLoading(false);
    if (this.editorSection) {
      this.editorSection.hidden = true;
      this.editorSection.style.display = "none";
    }
    if (this.requestSection) {
      this.requestSection.hidden = false;
      this.requestSection.style.display = "block";
    }
    if (errorMessage) {
      this.setStatus(this.requestStatus, errorMessage, "error");
    }
  }

  showEditorView() {
    this.showLoading(false);
    if (this.requestSection) {
      this.requestSection.hidden = true;
      this.requestSection.style.display = "none";
    }
    if (this.editorSection) {
      this.editorSection.hidden = false;
      this.editorSection.style.display = "block";
    }
  }

  setStatus(el, message, type) {
    if (!el) return;
    el.textContent = message;
    el.className = `status-banner ${type ? `status-${type}` : ""}`.trim();
    el.hidden = !message;
    el.style.display = message ? "block" : "none";
  }

  renderTopics(availableTopics, selectedSlugs) {
    if (!this.topicsContainer) return;
    const selectedSet = new Set(selectedSlugs || ["ai"]);
    this.topicsContainer.innerHTML = "";

    (availableTopics || FALLBACK_TOPICS).forEach((topic) => {
      const label = document.createElement("label");
      label.className = `topic-card${selectedSet.has(topic.slug) ? " selected" : ""}`;

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "topics";
      checkbox.value = topic.slug;
      checkbox.checked = selectedSet.has(topic.slug);
      checkbox.addEventListener("change", () => {
        label.classList.toggle("selected", checkbox.checked);
      });

      const title = document.createElement("span");
      title.className = "topic-title";
      title.textContent = topic.label;

      const desc = document.createElement("span");
      desc.className = "topic-desc";
      desc.textContent = topic.description;

      label.appendChild(checkbox);
      label.appendChild(title);
      label.appendChild(desc);
      this.topicsContainer.appendChild(label);
    });
  }

  applyPlanVisibility(plan, preferences) {
    this.plan = plan === "weekly" ? "weekly" : "daily";
    const isDaily = this.plan === "daily";

    if (this.accountPlanEl) {
      this.accountPlanEl.textContent = isDaily
        ? "Daily Briefing"
        : "Weekly Digest";
    }

    // Daily accounts see the weekdays-only switch; weekly accounts NEVER see it.
    if (this.weekdaysSection) {
      this.weekdaysSection.hidden = !isDaily;
      this.weekdaysSection.style.display = isDaily ? "flex" : "none";
    }
    if (this.weekdaysToggle) {
      this.weekdaysToggle.checked = isDaily
        ? Boolean(preferences.weekdays_only)
        : false;
    }

    // Weekly accounts choose their preferred day of the week.
    if (this.weeklyDaySection) {
      this.weeklyDaySection.hidden = isDaily;
      this.weeklyDaySection.style.display = isDaily ? "none" : "block";
    }
    if (this.weeklyDaySelect) {
      this.weeklyDaySelect.value = String(
        preferences.weekly_day !== undefined ? preferences.weekly_day : 0,
      );
    }
  }

  async loadPreferences() {
    this.showLoading(true);
    try {
      const response = await fetch(`${this.baseUrl}/api/preferences`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.token}`,
        },
      });
      const data = await response.json();
      if (!response.ok) {
        const msg =
          (data && data.detail && data.detail.error) ||
          "Your preferences link has expired or is invalid. Request a new link below.";
        this.token = null;
        this.showRequestView(msg);
        return false;
      }

      this.availableTopics = data.availableTopics || FALLBACK_TOPICS;
      const prefs = data.preferences || {};

      if (this.accountEmailEl) {
        this.accountEmailEl.textContent = data.email || "";
      }

      this.renderTopics(this.availableTopics, prefs.topics || ["ai"]);

      const depthValue =
        prefs.depth === "quick_scan" ? "quick_scan" : "deep_dive";
      const depthInput = document.querySelector(
        `input[name="depth"][value="${depthValue}"]`,
      );
      if (depthInput) {
        depthInput.checked = true;
      }

      if (this.includePapersToggle) {
        this.includePapersToggle.checked = Boolean(prefs.include_papers);
      }

      if (this.hourSelect) {
        this.hourSelect.value = String(
          prefs.preferred_hour !== undefined ? prefs.preferred_hour : 6,
        );
      }
      this.populateTimezoneOptions(prefs.timezone || detectBrowserTimezone());
      this.applyPlanVisibility(data.plan, prefs);

      this.setStatus(this.editorStatus, "", "");
      this.showEditorView();
      return true;
    } catch (_err) {
      this.showRequestView(
        "Unable to load your preferences right now. Please try again or request a fresh link.",
      );
      return false;
    }
  }

  async handleRequestLink(event) {
    event.preventDefault();
    const email = (this.requestEmailInput?.value || "").trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.setStatus(
        this.requestStatus,
        "Please enter a valid email address.",
        "error",
      );
      return;
    }

    if (this.requestBtn) {
      this.requestBtn.disabled = true;
      this.requestBtn.textContent = "Sending...";
    }
    this.setStatus(this.requestStatus, "", "");

    try {
      const response = await fetch(
        `${this.baseUrl}/api/preferences/request-link`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        const msg =
          (data && data.detail && data.detail.error) ||
          "Could not send preferences link. Please try again shortly.";
        this.setStatus(this.requestStatus, msg, "error");
        return;
      }
      this.setStatus(
        this.requestStatus,
        data.message ||
          "If an active subscription exists for that email, we've sent a link to manage your preferences.",
        "success",
      );
    } catch (_err) {
      this.setStatus(
        this.requestStatus,
        "Network error. Please check your connection and try again.",
        "error",
      );
    } finally {
      if (this.requestBtn) {
        this.requestBtn.disabled = false;
        this.requestBtn.textContent = "Send Preferences Link";
      }
    }
  }

  getSelectedTopics() {
    const checked = document.querySelectorAll('input[name="topics"]:checked');
    return Array.from(checked).map((el) => el.value);
  }

  getSelectedDepth() {
    const selected = document.querySelector('input[name="depth"]:checked');
    return selected ? selected.value : "deep_dive";
  }

  async handleSavePreferences(event) {
    event.preventDefault();
    const topics = this.getSelectedTopics();
    if (topics.length === 0) {
      this.setStatus(
        this.editorStatus,
        "Please select at least one topic.",
        "error",
      );
      return;
    }

    const payload = {
      depth: this.getSelectedDepth(),
      topics,
      preferred_hour: parseInt(this.hourSelect?.value || "6", 10),
      timezone: this.timezoneSelect?.value || "UTC",
      weekdays_only:
        this.plan === "daily" ? Boolean(this.weekdaysToggle?.checked) : false,
      weekly_day:
        this.plan === "weekly"
          ? parseInt(this.weeklyDaySelect?.value || "0", 10)
          : 0,
      include_papers: Boolean(this.includePapersToggle?.checked),
    };

    if (this.saveBtn) {
      this.saveBtn.disabled = true;
      this.saveBtn.textContent = "Saving...";
    }
    this.setStatus(this.editorStatus, "", "");

    try {
      const response = await fetch(`${this.baseUrl}/api/preferences`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        const msg =
          (data && data.detail && data.detail.error) ||
          "Could not save your preferences. Please check your selections and try again.";
        this.setStatus(this.editorStatus, msg, "error");
        return;
      }

      const savedPrefs = data.preferences || payload;
      if (this.includePapersToggle) {
        this.includePapersToggle.checked = Boolean(savedPrefs.include_papers);
      }
      this.applyPlanVisibility(data.plan, savedPrefs);
      this.setStatus(
        this.editorStatus,
        "Preferences saved! Your next briefing will reflect these settings.",
        "success",
      );
    } catch (_err) {
      this.setStatus(
        this.editorStatus,
        "Network error while saving preferences. Please try again.",
        "error",
      );
    } finally {
      if (this.saveBtn) {
        this.saveBtn.disabled = false;
        this.saveBtn.textContent = "Save Preferences";
      }
    }
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PreferencesApp,
    FALLBACK_TOPICS,
    FALLBACK_TIMEZONES,
    formatHourOption,
  };
} else if (typeof window !== "undefined") {
  window.PreferencesApp = PreferencesApp;
  document.addEventListener("DOMContentLoaded", () => {
    const app = new PreferencesApp();
    window.stewardPreferencesApp = app;
    app.init();
  });
}
