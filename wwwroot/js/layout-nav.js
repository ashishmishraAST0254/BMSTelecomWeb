/*
 * layout-nav.js — top-bar burger (drawer on mobile / sidebar collapse on desktop) and
 * the generic parent-menu expand/collapse. Extracted from _Layout.cshtml so no JS lives
 * inline in the view (CSP-friendly, SonarQube-compliant). XSS-safe: no HTML is built here.
 */
(function () {
    "use strict";

    const burger = document.getElementById("tbBurger");
    const side = document.getElementById("appSidebar");
    const scrim = document.getElementById("appScrim");
    const body = document.body;

    function isMobile() {
        return window.matchMedia("(max-width: 992px)").matches;
    }

    function toggleDrawer(open) {
        if (!side || !scrim) {
            return;
        }
        side.classList.toggle("open", open);
        scrim.classList.toggle("show", open);
    }

    // Burger: opens the drawer on mobile; collapses the sidebar on desktop.
    if (burger) {
        burger.addEventListener("click", () => {
            if (isMobile()) {
                toggleDrawer(!side.classList.contains("open"));
            } else {
                body.classList.toggle("sidebar-collapsed");
            }
        });
    }

    if (scrim) {
        scrim.addEventListener("click", () => toggleDrawer(false));
    }

    // Parent menu expand/collapse, driven by data-parent on each toggle.
    const toggles = document.querySelectorAll(".nav-parent-toggle");
    toggles.forEach((t) => {
        t.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const id = t.getAttribute("data-parent");
            const li = id ? document.getElementById(id) : t.closest(".nav-parent");
            if (li) {
                li.classList.toggle("open");
            }
        });
    });
})();
