/*
 * BatteryFilter.js — VERTICAL layout of the shared Site filter (right-side slide panel)
 * for the Battery Digital Twin. Uses the SAME bind logic as the horizontal Site Operational
 * Data filter via window.SiteFilter (Location dropdown + Site ID / Site Name typeahead).
 * This file only adds the panel open/close and wires Apply/Reset to window.bdtApplyFilter
 * (defined in BatteryDigitalTwin.js) to reload the dashboard.
 *
 * Requires jQuery + site-filter.js (loaded before this in the view).
 */
(function () {
    "use strict";

    const panel = document.getElementById("bdtFilterPanel");
    const overlay = document.getElementById("bdtFilterOverlay");
    const tab = document.getElementById("bdtFilterTab");
    const btnClose = document.getElementById("bdtFilterClose");
    const btnReset = document.getElementById("bdtFilterReset");
    const btnApply = document.getElementById("bdtFilterApply");

    // Shared filter logic bound to the panel's element IDs.
    const filter = window.SiteFilter.init({
        locationSelect: "bdtfLocation",
        siteIdInput: "bdtfSiteId",
        siteIdList: "bdtfSiteIdList",
        siteNameInput: "bdtfSiteName",
        siteNameList: "bdtfSiteNameList",
        backendIdInput: "bdtfSiteBackendId"
    });

    function openPanel() {
        panel.classList.add("active");
        overlay.classList.add("active");
        panel.setAttribute("aria-hidden", "false");
    }

    function closePanel() {
        panel.classList.remove("active");
        overlay.classList.remove("active");
        panel.setAttribute("aria-hidden", "true");
        filter.hideLists();
    }

    if (tab) { tab.addEventListener("click", openPanel); }
    if (btnClose) { btnClose.addEventListener("click", closePanel); }
    if (overlay) { overlay.addEventListener("click", closePanel); }
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { closePanel(); }
    });

    if (btnReset) {
        btnReset.addEventListener("click", () => {
            filter.reset();
            if (typeof window.bdtApplyFilter === "function") {
                window.bdtApplyFilter({ siteId: "", siteName: "", location: "" });
            }
        });
    }

    if (btnApply) {
        btnApply.addEventListener("click", () => {
            if (typeof window.bdtApplyFilter === "function") {
                window.bdtApplyFilter(filter.getFilter());
            }
            closePanel();
        });
    }
})();
