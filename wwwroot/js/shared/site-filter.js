/*
 * site-filter.js — SHARED filter logic for the Site filter used across the app.
 * Same behaviour (Location dropdown load + Site ID / Site Name typeahead + captured
 * backend site Id) regardless of layout. The Battery Digital Twin renders it VERTICALLY
 * (right slide panel); Site Operational Data renders it HORIZONTALLY (top bar). Only the
 * markup/layout differs — this module is the single source of the bind logic.
 *
 * Usage:
 *   window.SiteFilter.init({
 *     locationSelect: "sodLocation",
 *     siteIdInput: "sodSiteId", siteIdList: "sodSiteIdList",
 *     siteNameInput: "sodSiteName", siteNameList: "sodSiteNameList",
 *     backendIdInput: "sodSiteBackendId",
 *     onApply: function (filter) { ... },   // { location, siteId, siteName }
 *     onReset: function () { ... }          // optional
 *   });
 *   Returns an API: { getFilter(), reset() }.
 *
 * XSS-safe: suggestion rows and option text use textContent only (never innerHTML).
 * Requires jQuery (already loaded globally).
 */
(function () {
    "use strict";

    const root = (typeof window.RootUrl === "string" && window.RootUrl) ? window.RootUrl : "/";

    function pick(o, a, b) { return o[a] != null ? o[a] : o[b]; }

    function clearNode(node) {
        while (node && node.firstChild) { node.removeChild(node.firstChild); }
    }

    function init(cfg) {
        const selLocation = cfg.locationSelect ? document.getElementById(cfg.locationSelect) : null;
        const inpSiteId = document.getElementById(cfg.siteIdInput);
        const listSiteId = document.getElementById(cfg.siteIdList);
        const inpSiteName = document.getElementById(cfg.siteNameInput);
        const listSiteName = document.getElementById(cfg.siteNameList);
        const inpBackendId = document.getElementById(cfg.backendIdInput);

        let debounceTimer = null;

        function hideLists() {
            if (listSiteId) { listSiteId.classList.remove("open"); }
            if (listSiteName) { listSiteName.classList.remove("open"); }
        }

        // ---- Location dropdown ----
        function loadLocations() {
            if (!selLocation) { return; }
            $.ajax({
                url: root + "Dashboard/GetLocations",
                type: "GET",
                dataType: "json",
                success: (list) => {
                    if (!Array.isArray(list)) { return; }
                    list.forEach((it) => {
                        const id = pick(it, "id", "Id");
                        const name = pick(it, "name", "Name");
                        if (name == null) { return; }
                        const opt = document.createElement("option");
                        opt.value = id != null ? String(id) : name;
                        opt.textContent = name; // XSS-safe
                        selLocation.appendChild(opt);
                    });
                }
            });
        }

        // ---- Site typeahead ----
        function renderSuggestions(listEl, items) {
            if (!listEl) { return; }
            clearNode(listEl);
            if (!items || items.length === 0) {
                const empty = document.createElement("div");
                empty.className = "sf-ac-empty";
                empty.textContent = "No matching sites";
                listEl.appendChild(empty);
                listEl.classList.add("open");
                return;
            }
            items.forEach((it) => {
                const id = pick(it, "id", "Id");
                const csid = pick(it, "customerSiteId", "CustomerSiteId") || "";
                const name = pick(it, "siteName", "SiteName") || "";
                const row = document.createElement("div");
                row.className = "sf-ac-item";
                const idSpan = document.createElement("span");
                idSpan.className = "ac-id";
                idSpan.textContent = csid; // XSS-safe
                const nmSpan = document.createElement("span");
                nmSpan.className = "ac-name";
                nmSpan.textContent = name; // XSS-safe
                row.appendChild(idSpan);
                row.appendChild(nmSpan);
                row.addEventListener("mousedown", (ev) => {
                    ev.preventDefault();
                    if (inpSiteId) { inpSiteId.value = csid; }
                    if (inpSiteName) { inpSiteName.value = name; }
                    if (inpBackendId) { inpBackendId.value = (id != null ? String(id) : ""); }
                    hideLists();
                });
                listEl.appendChild(row);
            });
            listEl.classList.add("open");
        }

        function searchSites(term, listEl) {
            if (inpBackendId) { inpBackendId.value = ""; } // fresh keystroke invalidates a prior pick
            if (debounceTimer) { clearTimeout(debounceTimer); }
            debounceTimer = setTimeout(() => {
                $.ajax({
                    url: root + "Dashboard/SearchSites",
                    type: "GET",
                    dataType: "json",
                    data: { term: term },
                    success: (items) => renderSuggestions(listEl, items),
                    error: () => hideLists()
                });
            }, 250);
        }

        if (inpSiteId) {
            inpSiteId.addEventListener("input", function () { searchSites(this.value, listSiteId); });
            inpSiteId.addEventListener("blur", () => setTimeout(hideLists, 150));
        }
        if (inpSiteName) {
            inpSiteName.addEventListener("input", function () { searchSites(this.value, listSiteName); });
            inpSiteName.addEventListener("blur", () => setTimeout(hideLists, 150));
        }

        // ---- public API ----
        function getFilter() {
            const backendId = inpBackendId ? (inpBackendId.value || "").trim() : "";
            const typedId = inpSiteId ? (inpSiteId.value || "").trim() : "";
            return {
                location: selLocation ? (selLocation.value || "").trim() : "",
                siteId: backendId || typedId,
                siteName: inpSiteName ? (inpSiteName.value || "").trim() : ""
            };
        }

        function reset() {
            if (selLocation) { selLocation.value = ""; }
            if (inpSiteId) { inpSiteId.value = ""; }
            if (inpSiteName) { inpSiteName.value = ""; }
            if (inpBackendId) { inpBackendId.value = ""; }
            hideLists();
        }

        loadLocations();

        return { getFilter: getFilter, reset: reset, hideLists: hideLists };
    }

    window.SiteFilter = { init: init };
})();
