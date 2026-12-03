/*
 * site-data-grid.js - SHARED page logic for the "Live Site Operations" grids that all follow
 * the same flow: pick a site (shared Site filter) + a Time Period, then Search into a jqGrid or
 * Export to Excel. Used by Site Operational Data and Raw Feed Log.
 *
 * Usage (from the page's own small script):
 *   window.SiteDataGrid.init({
 *     jsonUrl:   "LiveSiteOperations/SiteOperationalDataJson", // relative to the app root
 *     caption:   "Site Operational Data",                      // grid title, "(N records)" is appended
 *     fileBase:  "SiteOperationalData",                        // export file name prefix
 *     sheetName: "Site Operational Data"                       // Excel sheet name (max 31 chars)
 *     wrapColumns: ["Message"]                                 // optional: long-text columns shown in full (wide, wrapped)
 *   });
 *
 * The grid's columns are built dynamically from the returned JSON keys. Date-times
 * (ISO text) are shown as dd/MM/yyyy HH:mm:ss. XSS-safe: grid cell values are HTML-escaped
 * (jqGrid writes cell HTML); shared typeahead uses textContent.
 * Requires jQuery + free-jqGrid + SheetJS (optional, CSV fallback) + site-filter.js +
 * date-search-panel.js (all loaded by the page), and the shared markup in _SiteDataPage.cshtml.
 */
(function () {
    "use strict";

    const root = (typeof window.RootUrl === "string" && window.RootUrl) ? window.RootUrl : "/";

    function init(cfg) {        // Shared filter (Location dropdown + Site ID / Site Name typeahead) from _SiteSearchPanel.
        // It captures the picked site's backend Id into #ssfSiteBackendId, which search() reads.
        window.SiteFilter.init({
            locationSelect: "ssfLocation",
            siteIdInput: "ssfSiteId",
            siteIdList: "ssfSiteIdList",
            siteNameInput: "ssfSiteName",
            siteNameList: "ssfSiteNameList",
            backendIdInput: "ssfSiteBackendId"
        });

        // Shared Time Period panel from _DateSearchPanel.
        const datePanel = (window.DateSearchPanel && window.DateSearchPanel.init)
            ? window.DateSearchPanel.init()
            : { getRange: () => ({ period: "", from: "", to: "" }) };

        const btnSearch = document.getElementById("sodSearch");
        const $grid = $("#sodGrid");

        function humanize(key) {
            const k = String(key);
            if (k.indexOf(" ") !== -1) { return k; }
            return k
                .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
                .replace(/[_-]+/g, " ")
                .replace(/\s+/g, " ")
                .trim()
                .replace(/\b\w/g, (c) => c.toUpperCase());
        }

        // Date-times arrive from the API as ISO text (e.g. 2026-11-20T12:34:24). They are shown
        // in the Indian format dd/MM/yyyy HH:mm:ss by rearranging the text (no timezone shift,
        // so the time shown is exactly the time stored).
        const ISO_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?$/;
        const DISPLAY_DATETIME_XLSX = "dd/mm/yyyy hh:mm:ss";

        // Long-text columns (cfg.wrapColumns) are shown in full: wide + wrapped in the grid, wide in Excel.
        const WRAP_COLUMN_WIDTH = 700;
        const WRAP_COLUMN_XLSX_WCH = 100;
        function isWrapColumn(col) {
            return Array.isArray(cfg.wrapColumns) && cfg.wrapColumns.indexOf(col) !== -1;
        }

        function formatDateTime(value) {
            const m = (typeof value === "string") ? ISO_DATETIME.exec(value) : null;
            return m ? (m[3] + "/" + m[2] + "/" + m[1] + " " + m[4] + ":" + m[5] + ":" + m[6]) : null;
        }

        // A column is a date-time column when its first non-empty value looks like an ISO date-time.
        function isDateTimeColumn(data, col) {
            const hit = data.find((r) => r[col] !== null && r[col] !== undefined && r[col] !== "");
            return !!hit && typeof hit[col] === "string" && ISO_DATETIME.test(hit[col]);
        }

        function escapeHtml(s) {
            return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        }

        // jqGrid display formatter: the stored value stays ISO (so sorting is chronological);
        // only what is drawn changes. Anything that is not a date-time is HTML-escaped.
        function dateTimeFormatter(cellvalue) {
            const f = formatDateTime(cellvalue);
            if (f !== null) { return f; }
            return (cellvalue === null || cellvalue === undefined) ? "" : escapeHtml(cellvalue);
        }

        function buildColModel(cols, data) {
            // autoencode:true on the grid encodes all cell values (XSS-safe) for plain columns;
            // date-time columns use dateTimeFormatter (which escapes anything unexpected).
            // Columns named in cfg.wrapColumns (long text such as a raw message) are wide and wrap
            // onto several lines so the whole text is visible.
            return cols.map((c) => {
                const isDt = isDateTimeColumn(data, c);
                const wrap = isWrapColumn(c);
                const col = {
                    name: c,
                    index: c,
                    label: humanize(c),
                    width: isDt ? 160 : (wrap ? WRAP_COLUMN_WIDTH : 130),
                    align: wrap ? "left" : "center",
                    sortable: true
                };
                if (isDt) { col.formatter = dateTimeFormatter; }
                if (wrap) { col.classes = "sod-wrap"; }
                return col;
            });
        }

        function columnsOf(data) {
            const cols = [];
            data.forEach((r) => {
                Object.keys(r).forEach((k) => { if (cols.indexOf(k) === -1) { cols.push(k); } });
            });
            return cols;
        }

        // Fallback plain table (only used if free-jqGrid failed to load, e.g. CDN blocked offline).
        function bindPlainTable(data, cols) {
            const wrap = document.getElementById("sodGridWrap");
            if (!wrap) { return; }
            const tbl = document.createElement("table");
            tbl.className = "mstr-table";
            const thead = document.createElement("thead");
            const htr = document.createElement("tr");
            const thNo = document.createElement("th"); thNo.textContent = "#"; htr.appendChild(thNo);
            cols.forEach((c) => { const th = document.createElement("th"); th.textContent = humanize(c); htr.appendChild(th); });
            thead.appendChild(htr); tbl.appendChild(thead);
            const tbody = document.createElement("tbody");
            data.forEach((r, i) => {
                const tr = document.createElement("tr");
                const tdNo = document.createElement("td"); tdNo.textContent = String(i + 1); tr.appendChild(tdNo);
                cols.forEach((c) => {
                    const td = document.createElement("td");
                    if (isWrapColumn(c)) { td.style.wordBreak = "break-all"; td.style.textAlign = "left"; }
                    const v = r[c];
                    const shown = formatDateTime(v);
                    td.textContent = shown !== null ? shown : ((v === null || v === undefined) ? "" : String(v)); // XSS-safe
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
            tbl.appendChild(tbody);
            // Replace only the previous fallback table; never touch #sodGrid / #sodPager.
            const prev = document.getElementById("sodPlainTable");
            if (prev) { prev.remove(); }
            tbl.id = "sodPlainTable";
            wrap.appendChild(tbl);
        }

        function showNoRecords(show) {
            const msg = document.getElementById("sodNoRecords");
            if (msg) { msg.hidden = !show; }
        }

        // Removes any previously drawn grid / fallback table (used when there is nothing to show).
        function clearResults() {
            if ($grid[0] && $grid.closest(".ui-jqgrid").length && typeof $grid.jqGrid === "function") {
                $grid.jqGrid("GridUnload");
            }
            const prev = document.getElementById("sodPlainTable");
            if (prev) { prev.remove(); }
        }

        function bindGrid(rows) {
            const data = Array.isArray(rows) ? rows : [];
            const cols = columnsOf(data);

            // Nothing to show: display "No record found" instead of an empty grid.
            const isEmpty = data.length === 0;
            showNoRecords(isEmpty);
            if (isEmpty) {
                clearResults();
                return;
            }

            // free-jqGrid missing (CDN blocked) -> degrade to a plain table so data still shows.
            if (!$.fn || typeof $.fn.jqGrid !== "function") {
                bindPlainTable(data, cols);
                return;
            }

            if ($grid[0] && $grid.closest(".ui-jqgrid").length) {
                $grid.jqGrid("GridUnload");
            }

            // Mirrors the legacy EBBillMaster jqGrid: autowidth + shrinkToFit:false + a fixed
            // pixel height gives the grid its OWN inner scroll (horizontal for wide columns,
            // vertical for many rows) while fitting the container width — no outer/page scroll.
            $("#sodGrid").jqGrid({
                datatype: "local",
                data: data,
                colModel: buildColModel(cols, data),
                rowNum: 100,
                rowList: [100, 200, 300, 400, 500],
                pager: "#sodPager",
                viewrecords: true,
                autowidth: true,
                shrinkToFit: false,
                height: "400px",
                rownumbers: true,
                rownumWidth: 35,
                gridview: true,
                autoencode: true,          // jqGrid encodes cell values => XSS-safe
                ignoreCase: true,
                caption: cfg.caption + " (" + data.length + " records)",
                emptyrecords: "No records to display",
                loadComplete: function () {
                    // No alternate-row colouring (plain white rows). Strip cell title tooltips and
                    // keep the inner horizontal scroll on the grid body.
                    $("#sodGrid").find("td").removeAttr("title");
                    $("#sodGrid").closest(".ui-jqgrid-bdiv").css({ "overflow-x": "scroll" });
                }
            });
        }

        function notify(message) {
            if (window.App && window.App.ui && typeof window.App.ui.warning === "function") {
                window.App.ui.warning(message);
            } else {
                window.alert(message);
            }
        }

        // Builds the request parameters from the picked site + time period. The SP needs the
        // numeric backend site Id, which the shared filter captures only when a typeahead
        // suggestion is picked (a typed Site ID such as "004406" is NOT the backend Id).
        // Returns null (after warning the user) when no site is picked.
        function buildQuery() {
            const backendIdInput = document.getElementById("ssfSiteBackendId");
            const siteId = backendIdInput ? (backendIdInput.value || "").trim() : "";
            if (!siteId) {
                notify("Please select a site from the Site ID / Site Name suggestions.");
                return null;
            }
            const range = datePanel.getRange();
            return { siteId: siteId, fromDate: range.from, toDate: range.to };
        }

        function fetchRows(params) {
            return $.ajax({
                url: root + cfg.jsonUrl,
                type: "GET",
                dataType: "json",
                data: params
            });
        }

        function serverMessage(xhr) {
            return xhr && xhr.responseJSON && xhr.responseJSON.message;
        }

        // While a search is running a "Loading..." overlay is shown ON the grid area (the current grid
        // stays underneath until the new data replaces it). A second Search click during that time is
        // ignored. On the first search there is no grid yet, so the area gets a temporary height.
        let searching = false;

        function setSearching(on) {
            searching = on;
            const loading = document.getElementById("sodLoading");
            if (loading) { loading.style.display = on ? "flex" : "none"; }
            const wrap = document.getElementById("sodGridWrap");
            if (wrap) { wrap.style.minHeight = on ? "140px" : ""; }
        }

        function search() {
            if (searching) { return; }
            const params = buildQuery();
            if (!params) { return; }
            showNoRecords(false);
            setSearching(true);
            fetchRows(params).then(
                (rows) => {
                    setSearching(false);
                    bindGrid(rows);
                },
                (xhr) => {
                    setSearching(false);
                    bindGrid([]);
                    const msg = serverMessage(xhr);
                    if (msg) { notify(msg); }
                }
            );
        }

        // ---------------------------------------------------------------------------------
        // Export to Excel (runs in the background: fetches the data itself, then downloads the
        // file in the browser - no page navigation, the screen stays usable meanwhile).
        // ---------------------------------------------------------------------------------
        const btnExport = document.getElementById("sodExport");
        const exportIdleHtml = btnExport ? btnExport.innerHTML : "";

        function setExporting(on) {
            if (!btnExport) { return; }
            btnExport.disabled = on;
            btnExport.innerHTML = on
                ? '<i class="fa-solid fa-spinner fa-spin"></i> Exporting...'
                : exportIdleHtml;
        }

        function pad2(n) { return String(n).padStart(2, "0"); }

        function todayText() {
            const d = new Date();
            return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
        }

        function exportFileName(params, data) {
            const first = data[0] || {};
            const site = String(first.CustomerSiteId || params.siteId).replace(/[^A-Za-z0-9_-]+/g, "_");
            const from = params.fromDate || todayText();
            const to = params.toDate || todayText();
            return cfg.fileBase + "_" + site + "_" + from + "_to_" + to;
        }

        function downloadBlob(blob, fileName) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        function csvCell(v) {
            const shown = formatDateTime(v);
            let s = shown !== null ? shown : ((v === null || v === undefined) ? "" : String(v));
            if (/^[=+\-@]/.test(s)) { s = "'" + s; }
            return '"' + s.replace(/"/g, '""') + '"';
        }

        // CSV fallback (only when the SheetJS CDN script is unavailable). Cells starting with
        // = + - @ are prefixed with ' so Excel cannot treat them as formulas.
        function downloadCsv(data, cols, fileName) {
            const lines = [cols.map((c) => csvCell(humanize(c))).join(",")];
            data.forEach((r) => lines.push(cols.map((c) => csvCell(r[c])).join(",")));
            downloadBlob(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), fileName + ".csv");
        }

        // ISO text -> Excel date-time serial number, computed arithmetically from the text parts.
        // (Deliberately NOT a JS Date: SheetJS converts Dates using the machine's timezone history,
        // which shifts India times by ~10 seconds.) Excel day 0 is 1899-12-30.
        function toExcelSerial(value) {
            const m = ISO_DATETIME.exec(value);
            const days = (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
            return days + (+m[4] * 3600 + +m[5] * 60 + +m[6]) / 86400;
        }

        function downloadExcel(data, fileName) {
            const cols = columnsOf(data);
            if (!window.XLSX || !window.XLSX.utils) {
                downloadCsv(data, cols, fileName);
                return;
            }
            const dtCols = cols.map((c) => isDateTimeColumn(data, c));
            const header = cols.map(humanize);
            const rows = data.map((r) => cols.map((c, i) => {
                const v = r[c];
                if (v === null || v === undefined) { return ""; }
                return (dtCols[i] && typeof v === "string" && ISO_DATETIME.test(v)) ? toExcelSerial(v) : v;
            }));
            const XLSX = window.XLSX;
            const ws = XLSX.utils.aoa_to_sheet([header].concat(rows));
            // Show date-time columns as dd/mm/yyyy hh:mm:ss in Excel (the cell still holds a real date-time).
            dtCols.forEach((isDt, c) => {
                if (!isDt) { return; }
                for (let r = 1; r <= data.length; r++) {
                    const cell = ws[XLSX.utils.encode_cell({ r: r, c: c })];
                    if (cell && cell.t === "n") { cell.z = DISPLAY_DATETIME_XLSX; }
                }
            });
            ws["!cols"] = header.map((h, i) => ({
                wch: dtCols[i] ? 21 : (isWrapColumn(cols[i]) ? WRAP_COLUMN_XLSX_WCH : Math.min(40, Math.max(14, h.length + 2)))
            }));
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, cfg.sheetName);
            XLSX.writeFile(wb, fileName + ".xlsx");
        }

        function exportExcel() {
            const params = buildQuery();
            if (!params) { return; }
            setExporting(true);
            fetchRows(params).then(
                (rows) => {
                    try {
                        const data = Array.isArray(rows) ? rows : [];
                        if (data.length === 0) {
                            notify("No records to export for the selected site and period.");
                            return;
                        }
                        downloadExcel(data, exportFileName(params, data));
                    } finally {
                        setExporting(false);
                    }
                },
                (xhr) => {
                    setExporting(false);
                    notify(serverMessage(xhr) || "Export failed. Please try again.");
                }
            );
        }

        if (btnSearch) { btnSearch.addEventListener("click", search); }
        if (btnExport) { btnExport.addEventListener("click", exportExcel); }

        // Re-fit the grid to its container width (fills the space; removes right-side gap).
        // setGridWidth sets the grid's INNER width; the grid box adds its own borders on top, so
        // they are subtracted - otherwise the grid ends up a couple of pixels wider than its box.
        function refitGrid() {
            const wrap = document.getElementById("sodGridWrap");
            if (wrap && $grid[0] && $grid.closest(".ui-jqgrid").length && typeof $grid.jqGrid === "function") {
                const gbox = $grid.closest(".ui-jqgrid")[0];
                const borders = Math.max(0, gbox.offsetWidth - ($grid.jqGrid("getGridParam", "width") || gbox.offsetWidth));
                $grid.jqGrid("setGridWidth", (wrap.clientWidth || 900) - borders, false);
            }
        }

        // On window resize (debounced).
        let resizeTimer = null;
        window.addEventListener("resize", () => {
            if (resizeTimer) { clearTimeout(resizeTimer); }
            resizeTimer = setTimeout(refitGrid, 150);
        });

        // On sidebar collapse/expand: the burger toggles body.sidebar-collapsed, which changes
        // .app-main margin INSTANTLY (no CSS transition), so refit on the next animation frame —
        // immediate, with no perceptible lag.
        const burger = document.getElementById("tbBurger");
        if (burger) {
            burger.addEventListener("click", () => {
                requestAnimationFrame(refitGrid);
            });
        }

        // The grid box can also get narrower WITHOUT a window resize - most often when the page's
        // own vertical scrollbar appears after the grid is drawn (about 17px). The grid kept its old
        // width and its right edge (pager "View 1 - 100 of ...") was cut off. Watching the box
        // itself re-fits the grid whenever its width changes.
        const gridWrap = document.getElementById("sodGridWrap");
        if (gridWrap && typeof window.ResizeObserver === "function") {
            // Re-fit straight away (no animation-frame wait), and only when the widths really
            // differ, so re-fitting can never trigger itself in a loop.
            new ResizeObserver(() => {
                const gbox = $grid.closest(".ui-jqgrid")[0];
                if (gbox && gbox.offsetWidth !== gridWrap.clientWidth) { refitGrid(); }
            }).observe(gridWrap);
        }
    }

    window.SiteDataGrid = { init: init };
})();
