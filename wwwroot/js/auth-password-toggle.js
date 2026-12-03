/*
 * auth-password-toggle.js — show/hide password on the login screens.
 * Toggles #pwField between password/text when #togglePw is clicked and swaps the eye icon.
 * Extracted from the login views (no inline JS). XSS-safe: only toggles types/classes.
 */
(function () {
    "use strict";

    const btn = document.getElementById("togglePw");
    const pw = document.getElementById("pwField");
    if (!btn || !pw) {
        return;
    }

    btn.addEventListener("click", () => {
        const show = pw.type === "password";
        pw.type = show ? "text" : "password";
        const icon = btn.querySelector("i");
        if (icon) {
            icon.className = show ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
        }
    });
})();
