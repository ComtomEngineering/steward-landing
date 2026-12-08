/**
 * Tests for Steward Subscriber Preferences Controller
 */

const { PreferencesApp, FALLBACK_TOPICS } = require("../src/js/preferences");

function setupDom() {
  document.body.innerHTML = `
    <div id="prefs-loading" hidden></div>
    <section id="request-link-section" hidden>
      <div id="request-status" hidden></div>
      <form id="request-link-form">
        <input id="request-email-input" type="email" />
        <button id="request-link-btn" type="submit">Send</button>
      </form>
    </section>
    <section id="prefs-editor-section" hidden>
      <span id="account-email"></span>
      <span id="account-plan-badge"></span>
      <div id="editor-status" hidden></div>
      <form id="prefs-form">
        <div id="topics-grid"></div>
        <input type="radio" name="depth" value="quick_scan" />
        <input type="radio" name="depth" value="deep_dive" checked />
        <div id="include-papers-section">
          <input id="include-papers-toggle" type="checkbox" />
        </div>
        <select id="preferred-hour-select"></select>
        <select id="timezone-select"></select>
        <div id="weekdays-only-section">
          <input id="weekdays-only-toggle" type="checkbox" />
        </div>
        <div id="weekly-day-section" hidden>
          <select id="weekly-day-select">
            <option value="0">Monday</option>
            <option value="1">Tuesday</option>
            <option value="4">Friday</option>
          </select>
        </div>
        <button id="save-prefs-btn" type="submit">Save Preferences</button>
      </form>
    </section>
  `;
}

describe("PreferencesApp", () => {
  beforeEach(() => {
    setupDom();
    global.fetch = jest.fn();
    window.history.replaceState(null, "", "/preferences/");
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("shows request-link view when no token is present in URL", async () => {
    const app = new PreferencesApp({ baseUrl: "http://localhost:8000" });
    await app.init();

    expect(document.getElementById("request-link-section").hidden).toBe(false);
    expect(document.getElementById("prefs-editor-section").hidden).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("submits magic link request email", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        message: "Check your inbox.",
      }),
    });

    const app = new PreferencesApp({ baseUrl: "http://localhost:8000" });
    await app.init();

    document.getElementById("request-email-input").value = "alice@example.com";
    document
      .getElementById("request-link-form")
      .dispatchEvent(new Event("submit", { cancelable: true }));

    await new Promise((r) => setTimeout(r, 0));

    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:8000/api/preferences/request-link",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "alice@example.com" }),
      }),
    );
    expect(document.getElementById("request-status").textContent).toContain(
      "Check your inbox.",
    );
  });

  it("loads daily subscriber and shows weekdays-only toggle while hiding weekly day", async () => {
    window.history.replaceState(null, "", "/preferences/?token=tok-daily");
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        email: "alice@example.com",
        plan: "daily",
        preferences: {
          depth: "quick_scan",
          topics: ["ai", "systems"],
          preferred_hour: 8,
          timezone: "America/New_York",
          weekdays_only: true,
          weekly_day: 0,
          include_papers: true,
        },
        availableTopics: FALLBACK_TOPICS,
      }),
    });

    const app = new PreferencesApp({ baseUrl: "http://localhost:8000" });
    await app.init();

    expect(document.getElementById("prefs-editor-section").hidden).toBe(false);
    expect(document.getElementById("account-email").textContent).toBe(
      "alice@example.com",
    );
    expect(document.getElementById("weekdays-only-section").hidden).toBe(false);
    expect(document.getElementById("weekdays-only-toggle").checked).toBe(true);
    expect(document.getElementById("include-papers-toggle").checked).toBe(true);
    expect(document.getElementById("weekly-day-section").hidden).toBe(true);
  });

  it("loads weekly subscriber and completely hides weekdays-only toggle", async () => {
    window.history.replaceState(null, "", "/preferences/?token=tok-weekly");
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        email: "bob@example.com",
        plan: "weekly",
        preferences: {
          depth: "deep_dive",
          topics: ["security"],
          preferred_hour: 9,
          timezone: "UTC",
          weekdays_only: false,
          weekly_day: 4,
        },
        availableTopics: FALLBACK_TOPICS,
      }),
    });

    const app = new PreferencesApp({ baseUrl: "http://localhost:8000" });
    await app.init();

    expect(document.getElementById("weekdays-only-section").hidden).toBe(true);
    expect(document.getElementById("weekly-day-section").hidden).toBe(false);
    expect(document.getElementById("weekly-day-select").value).toBe("4");
  });

  it("saves updated daily preferences with PUT /api/preferences", async () => {
    window.history.replaceState(null, "", "/preferences/?token=tok-save");
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          email: "alice@example.com",
          plan: "daily",
          preferences: {
            depth: "deep_dive",
            topics: ["ai"],
            preferred_hour: 6,
            timezone: "UTC",
            weekdays_only: false,
            weekly_day: 0,
            include_papers: false,
          },
          availableTopics: FALLBACK_TOPICS,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          email: "alice@example.com",
          plan: "daily",
          preferences: {
            depth: "quick_scan",
            topics: ["ai", "systems"],
            preferred_hour: 8,
            timezone: "UTC",
            weekdays_only: true,
            weekly_day: 0,
            include_papers: true,
          },
        }),
      });

    const app = new PreferencesApp({ baseUrl: "http://localhost:8000" });
    await app.init();

    document.querySelector('input[name="topics"][value="systems"]').checked =
      true;
    document.querySelector('input[name="depth"][value="quick_scan"]').checked =
      true;
    document.getElementById("preferred-hour-select").value = "8";
    document.getElementById("weekdays-only-toggle").checked = true;
    document.getElementById("include-papers-toggle").checked = true;

    document
      .getElementById("prefs-form")
      .dispatchEvent(new Event("submit", { cancelable: true }));

    await new Promise((r) => setTimeout(r, 0));

    expect(global.fetch).toHaveBeenLastCalledWith(
      "http://localhost:8000/api/preferences",
      expect.objectContaining({
        method: "PUT",
        headers: expect.objectContaining({
          Authorization: "Bearer tok-save",
        }),
        body: JSON.stringify({
          depth: "quick_scan",
          topics: ["ai", "systems"],
          preferred_hour: 8,
          timezone: "UTC",
          weekdays_only: true,
          weekly_day: 0,
          include_papers: true,
        }),
      }),
    );
    expect(document.getElementById("include-papers-toggle").checked).toBe(true);
    expect(document.getElementById("editor-status").textContent).toContain(
      "Preferences saved",
    );
  });

  it("blocks save when zero topics are selected", async () => {
    window.history.replaceState(null, "", "/preferences/?token=tok-empty");
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        email: "alice@example.com",
        plan: "daily",
        preferences: {
          depth: "deep_dive",
          topics: ["ai"],
          preferred_hour: 6,
          timezone: "UTC",
          weekdays_only: false,
          weekly_day: 0,
        },
        availableTopics: FALLBACK_TOPICS,
      }),
    });

    const app = new PreferencesApp({ baseUrl: "http://localhost:8000" });
    await app.init();

    document.querySelector('input[name="topics"][value="ai"]').checked = false;
    document
      .getElementById("prefs-form")
      .dispatchEvent(new Event("submit", { cancelable: true }));

    await new Promise((r) => setTimeout(r, 0));

    expect(global.fetch).toHaveBeenCalledTimes(1); // only GET, no PUT
    expect(document.getElementById("editor-status").textContent).toContain(
      "select at least one topic",
    );
  });
});
