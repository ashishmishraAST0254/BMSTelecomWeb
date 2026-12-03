/*
 * auth-forgot-password.js — reset-password screen: show/hide password and live password
 * policy validation that mirrors the server rule (server stays the source of truth).
 * Extracted from ForgotPassword.cshtml (no inline JS). XSS-safe: only toggles classes/types
 * and icon classNames; no HTML is constructed from user input.
 */
(function () {
    "use strict";

    const np = document.getElementById("np");       // new password
    const cp = document.getElementById("cp");       // confirm password
    const btn = document.getElementById("togglePw");
    const rules = document.getElementById("pwRules");
    const submit = document.getElementById("resetBtn");

    // Show / hide password.
    if (btn && np) {
        btn.addEventListener("click", () => {
            const show = np.type === "password";
            np.type = show ? "text" : "password";
            const icon = btn.querySelector("i");
            if (icon) {
                icon.className = show ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
            }
        });
    }

    // Live password-policy validation.
    if (!np || !cp || !rules) {
        return;
    }

    function mark(name, ok) {
        const li = rules.querySelector('[data-rule="' + name + '"]');
        if (!li) {
            return ok;
        }
        li.classList.toggle("ok", ok);
        const icon = li.querySelector("i");
        if (icon) {
            icon.className = ok ? "fa-solid fa-circle-check" : "fa-regular fa-circle";
        }
        return ok;
    }

    function check() {
        const p = np.value || "";
        const c = cp.value || "";
        let ok = mark("len", p.length >= 8);
        ok = mark("lower", /[a-z]/.test(p)) && ok;
        ok = mark("upper", /[A-Z]/.test(p)) && ok;
        ok = mark("digit", /[0-9]/.test(p)) && ok;
        ok = mark("special", /[^A-Za-z0-9]/.test(p)) && ok;
        ok = mark("match", p.length > 0 && p === c) && ok;
        if (submit) {
            submit.disabled = !ok;
        }
    }

    np.addEventListener("input", check);
    cp.addEventListener("input", check);
    check();
})();
