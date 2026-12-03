/*
 * date-search-panel.js — SHARED, CUSTOMIZABLE "Time Period" logic for _DateSearchPanel.cshtml.
 *
 * Presets (1 Month / 1 Week / Yesterday / Today / Custom) resolve to a { from, to } range
 * (yyyy-MM-dd). From/To are editable only for "custom". The range always satisfies
 * From <= To (enforced live: picking From limits To's minimum and vice-versa).
 *
 * Uses flatpickr when present (nicer calendar); otherwise falls back to native
 * <input type="date"> with min/max — so it works either way.
 *
 * CUSTOMIZABLE: pass options to init() to add/override presets or the default without
 * touching this file, e.g.:
 *     window.DateSearchPanel.init({
 *         defaultPeriod: "week",
 *         presets: { quarter: (today) => { const s = new Date(today); s.setMonth(s.getMonth()-3); return { from: s, to: today }; } }
 *     });
 *
 * API: init(options) -> { getRange(): { period, from, to }, setPeriod(name) }.
 */
(function () {
    "use strict";

    function fmt(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return y + "-" + m + "-" + day;
    }

    // Built-in presets: each returns { from: Date, to: Date } given "today". Override/extend
    // via init({ presets: {...} }).  "custom" is special (user-entered; no auto range).
    const DEFAULT_PRESETS = {
        month: (today) => { const s = new Date(today); s.setMonth(s.getMonth() - 1); return { from: s, to: today }; },
        week: (today) => { const s = new Date(today); s.setDate(s.getDate() - 7); return { from: s, to: today }; },
        yesterday: (today) => { const y = new Date(today); y.setDate(y.getDate() - 1); return { from: y, to: y }; },
        today: (today) => ({ from: today, to: today })
    };

    function init(options) {
        const opts = options || {};
        const presets = Object.assign({}, DEFAULT_PRESETS, opts.presets || {});
        const defaultPeriod = opts.defaultPeriod || "today";

        const fromEl = document.getElementById("dspFrom");
        const toEl = document.getElementById("dspTo");
        const radios = Array.prototype.slice.call(document.querySelectorAll('input[name="dspPeriod"]'));

        const hasFlatpickr = typeof window.flatpickr === "function";
        let fpFrom = null;
        let fpTo = null;

        function selected() {
            const hit = radios.find((r) => r.checked);
            return hit ? hit.value : defaultPeriod;
        }

        function setInputValue(el, fp, isoVal) {
            if (fp) { fp.setDate(isoVal || null, false); }
            else if (el) { el.value = isoVal || ""; }
        }

        function getInputValue(el, fp) {
            if (fp) {
                const d = fp.selectedDates && fp.selectedDates[0];
                return d ? fmt(d) : "";
            }
            return el ? el.value : "";
        }

        function setEnabled(enabled) {
            if (fpFrom) { enabled ? fpFrom._input.removeAttribute("disabled") : fpFrom._input.setAttribute("disabled", "disabled"); }
            else if (fromEl) { fromEl.disabled = !enabled; }
            if (fpTo) { enabled ? fpTo._input.removeAttribute("disabled") : fpTo._input.setAttribute("disabled", "disabled"); }
            else if (toEl) { toEl.disabled = !enabled; }
        }

        // Enforce From <= To by linking the two pickers' min/max.
        function linkMinMax() {
            const f = getInputValue(fromEl, fpFrom);
            const t = getInputValue(toEl, fpTo);
            if (fpTo) { fpTo.set("minDate", f || null); }
            else if (toEl) { toEl.min = f || ""; }
            if (fpFrom) { fpFrom.set("maxDate", t || null); }
            else if (fromEl) { fromEl.max = t || ""; }
        }

        function applyPreset(period) {
            const custom = period === "custom";
            setEnabled(custom);

            if (!custom && presets[period]) {
                const today = new Date();
                const r = presets[period](today);
                // Lift the From<=To limits first: the pickers silently REJECT a date that falls
                // outside the previous limits (e.g. Today -> Yesterday: To's min was still today,
                // so To stayed empty). linkMinMax() below re-applies them for the new range.
                if (fpFrom) { fpFrom.set("maxDate", null); }
                else if (fromEl) { fromEl.max = ""; }
                if (fpTo) { fpTo.set("minDate", null); }
                else if (toEl) { toEl.min = ""; }
                setInputValue(fromEl, fpFrom, fmt(r.from));
                setInputValue(toEl, fpTo, fmt(r.to));
            }
            linkMinMax();
        }

        // Build flatpickr instances (if available).
        if (hasFlatpickr) {
            const common = { dateFormat: "Y-m-d", allowInput: true };
            if (fromEl) {
                fpFrom = window.flatpickr(fromEl, Object.assign({}, common, {
                    onChange: () => linkMinMax()
                }));
            }
            if (toEl) {
                fpTo = window.flatpickr(toEl, Object.assign({}, common, {
                    onChange: () => linkMinMax()
                }));
            }
        } else {
            // Native inputs: keep From <= To live.
            if (fromEl) { fromEl.addEventListener("change", linkMinMax); }
            if (toEl) { toEl.addEventListener("change", linkMinMax); }
        }

        radios.forEach((r) => r.addEventListener("change", () => applyPreset(r.value)));
        applyPreset(selected());

        function getRange() {
            let from = getInputValue(fromEl, fpFrom);
            let to = getInputValue(toEl, fpTo);
            // Final guard: never return From > To (swap if somehow inverted).
            if (from && to && from > to) { const tmp = from; from = to; to = tmp; }
            return { period: selected(), from: from, to: to };
        }

        function setPeriod(name) {
            const r = radios.find((x) => x.value === name);
            if (r) { r.checked = true; applyPreset(name); }
        }

        // Collapsible panel: clicking (or Enter / Space on) the "Time Period" header shows or
        // hides the body. The selection is kept while collapsed, so Search / Export still use it.
        const headEl = document.querySelector(".dsp-head");
        const bodyEl = document.getElementById("dspBody");

        function setCollapsed(collapsed) {
            if (!headEl || !bodyEl) { return; }
            bodyEl.hidden = collapsed;
            headEl.classList.toggle("collapsed", collapsed);
            headEl.setAttribute("aria-expanded", String(!collapsed));
        }

        function toggle() { setCollapsed(!(bodyEl && bodyEl.hidden)); }

        if (headEl && bodyEl) {
            headEl.addEventListener("click", toggle);
            headEl.addEventListener("keydown", (ev) => {
                if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); }
            });
            setCollapsed(opts.collapsed === true);   // expanded by default; init({ collapsed: true }) starts it closed
        }

        return { getRange: getRange, setPeriod: setPeriod, toggle: toggle, setCollapsed: setCollapsed };
    }

    window.DateSearchPanel = { init: init };
})();
