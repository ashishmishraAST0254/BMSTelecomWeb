/*
 * idle-timeout.js - logs the user out after window.AppSession.idleMinutes (default 20) minutes
 * with NO activity, and keeps the server session alive while the user IS active.
 *
 * "Activity" = mouse move/click, key press, scroll, wheel or touch. Activity is shared between
 * tabs through localStorage, so working in one tab keeps every tab signed in.
 *
 * Server side (Program.cs / AuthCookieSetup): the auth cookie lasts the same idle period and is
 * renewed on every request. This script covers the time between page requests (typing, reading)
 * by pinging /Account/KeepAlive at most every 2 minutes while the user is active, and it sends the
 * user to the login page ("?expired=true", which also clears the stale cookie) when:
 *   - the idle limit is reached, or
 *   - any AJAX / fetch call comes back 401 (the server says the session has already expired).
 *
 * Config (from _Layout): window.AppSession = { idleMinutes, keepAliveUrl, loginUrl }.
 */
(function () {
    "use strict";

    const cfg = window.AppSession;
    if (!cfg || !(cfg.idleMinutes > 0)) { return; }

    const IDLE_MS = cfg.idleMinutes * 60 * 1000;
    const STORAGE_KEY = "twc.lastActivity";
    const PING_EVERY_MS = 2 * 60 * 1000;   // well inside the idle limit, so the cookie never lapses while active
    const WRITE_THROTTLE_MS = 5 * 1000;    // don't hammer localStorage on every mouse move
    const CHECK_EVERY_MS = 10 * 1000;

    const navigate = (typeof cfg.navigate === "function") ? cfg.navigate : (url) => window.location.replace(url);

    let memLastActivity = Date.now();
    let lastWrite = 0;
    let lastPing = Date.now();   // this page load was itself an authenticated request
    let expired = false;

    function lastActivity() {
        let shared = 0;
        try { shared = Number(window.localStorage.getItem(STORAGE_KEY)) || 0; } catch (e) { /* storage blocked */ }
        return Math.max(memLastActivity, shared);
    }

    function expire() {
        if (expired) { return; }
        expired = true;
        navigate(cfg.loginUrl + (cfg.loginUrl.indexOf("?") === -1 ? "?" : "&") + "expired=true");
    }

    function ping() {
        window.fetch(cfg.keepAliveUrl, { credentials: "same-origin", cache: "no-store" })
            .then((resp) => { if (resp.status === 401) { expire(); } })
            .catch(() => { /* offline / server busy: the next activity tries again */ });
    }

    function markActivity() {
        const now = Date.now();
        memLastActivity = now;
        if (now - lastWrite >= WRITE_THROTTLE_MS) {
            lastWrite = now;
            try { window.localStorage.setItem(STORAGE_KEY, String(now)); } catch (e) { /* storage blocked */ }
        }
        if (now - lastPing >= PING_EVERY_MS) {
            lastPing = now;
            ping();
        }
    }

    function check() {
        if (!expired && Date.now() - lastActivity() >= IDLE_MS) { expire(); }
    }

    ["mousemove", "mousedown", "keydown", "scroll", "wheel", "touchstart"].forEach((evt) => {
        window.addEventListener(evt, markActivity, { passive: true, capture: true });
    });

    // A sleeping laptop / background tab throttles timers: re-check the moment the tab is shown again.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { check(); } });
    window.setInterval(check, CHECK_EVERY_MS);

    // ---- The server says "401" -> the session already expired --------------------------------
    // jQuery AJAX (all screens that use $.ajax / App.ajax).
    if (window.jQuery) {
        window.jQuery(document).ajaxError((event, xhr) => { if (xhr && xhr.status === 401) { expire(); } });
    }

    // fetch() (Master admin screens). For same-origin calls add X-Requested-With so the server answers
    // 401 instead of redirecting to the login page's HTML, and treat a 401 as an expired session.
    if (typeof window.fetch === "function") {
        const nativeFetch = window.fetch.bind(window);
        const sameOrigin = (input) => {
            try {
                const raw = (typeof input === "string") ? input : (input && input.url) || String(input);
                return new URL(raw, window.location.href).origin === window.location.origin;
            } catch (e) { return false; }
        };
        window.fetch = function (input, init) {
            if (!sameOrigin(input)) { return nativeFetch(input, init); }
            const options = Object.assign({}, init);
            const headers = new Headers(options.headers || (input instanceof Request ? input.headers : undefined));
            if (!headers.has("X-Requested-With")) { headers.set("X-Requested-With", "XMLHttpRequest"); }
            options.headers = headers;
            return nativeFetch(input, options).then((resp) => {
                if (resp.status === 401) { expire(); }
                return resp;
            });
        };
    }

    // The page load itself counts as activity (and lets other tabs know).
    markActivity();
})();
