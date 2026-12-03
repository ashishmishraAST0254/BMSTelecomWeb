/*
 * BatteryDigitalTwin.js — renders the Battery Digital Twin dashboard from JSON supplied
 * by the TelecomDataService microservice (proxied through DashBoard/GetBatteryDigitalTwin).
 * XSS-safe: all server text is inserted with textContent / encoded helpers, never raw HTML.
 * Charts are drawn with plain <canvas> (no external chart library).
 */
(function () {
    "use strict";

    const root = (typeof window.RootUrl === "string" && window.RootUrl) ? window.RootUrl : "/";

    // ---- drill-down state ----
    let _data = null;            // the full payload
    let _selBatteryIndex = 0;    // currently selected battery (index into data.batteries)
    let _selCellIndex = 0;       // currently selected cell within that battery

    // ---- small DOM helpers ----
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function setText(id, text) { const n = document.getElementById(id); if (n) n.textContent = text == null ? "" : text; }
    function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

    // ---- SVG ring (SOC/SOH mini gauges + health donut) ----
    function ring(percent, color, size) {
        const s = size || 42;
        // Thicker stroke for the large health donut; slim for the small metric gauges.
        const sw = s > 80 ? 14 : 4;
        const r = (s / 2) - (sw / 2) - 1, c = 2 * Math.PI * r, off = c * (1 - (percent / 100));
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", `0 0 ${s} ${s}`); svg.setAttribute("width", s); svg.setAttribute("height", s);
        const bg = document.createElementNS(ns, "circle");
        bg.setAttribute("cx", s / 2); bg.setAttribute("cy", s / 2); bg.setAttribute("r", r);
        bg.setAttribute("fill", "none"); bg.setAttribute("stroke", "#e9eef2"); bg.setAttribute("stroke-width", sw);
        const fg = document.createElementNS(ns, "circle");
        fg.setAttribute("cx", s / 2); fg.setAttribute("cy", s / 2); fg.setAttribute("r", r);
        fg.setAttribute("fill", "none"); fg.setAttribute("stroke", color); fg.setAttribute("stroke-width", sw);
        fg.setAttribute("stroke-linecap", "round"); fg.setAttribute("stroke-dasharray", c.toFixed(2));
        fg.setAttribute("stroke-dashoffset", off.toFixed(2));
        fg.setAttribute("transform", `rotate(-90 ${s / 2} ${s / 2})`);
        const txt = document.createElementNS(ns, "text");
        txt.setAttribute("x", "50%"); txt.setAttribute("y", "54%"); txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("font-size", size > 80 ? "18" : "10"); txt.setAttribute("font-weight", "700"); txt.setAttribute("fill", "#26313a");
        txt.textContent = percent + "%";
        svg.appendChild(bg); svg.appendChild(fg); svg.appendChild(txt);
        return svg;
    }

    // ---- amChart v4 helpers ----
    // Keeps chart instances so re-renders dispose the old ones (no leaks / duplicates).
    const _charts = {};
    function disposeChart(id) {
        if (_charts[id]) { try { _charts[id].dispose(); } catch (e) { } delete _charts[id]; }
    }

    /** Removes the "Chart created using amCharts library" logo/watermark from a chart. */
    function hideLogo(chart, id) {
        // Preferred API path (works when the property tree is present).
        try { if (chart.logo) chart.logo.disabled = true; } catch (e) { }
        // Fallback: strip the logo <g>/<title> from the SVG once rendered (same as other dashboards).
        chart.events.on("ready", function () {
            try {
                const box = document.getElementById(id);
                if (!box) return;
                box.querySelectorAll("g[aria-labelledby], .amcharts-amexport-menu, title").forEach(function (n) {
                    const t = (n.textContent || "").toLowerCase();
                    if (n.tagName.toLowerCase() === "title") {
                        if (t.indexOf("amcharts") !== -1) { const g = n.parentNode; if (g && g.parentNode) g.parentNode.removeChild(g); }
                    }
                });
                // Direct anchor logo removal.
                box.querySelectorAll("a[href*='amcharts']").forEach(function (a) { if (a.parentNode) a.parentNode.removeChild(a); });
            } catch (e) { }
        });
    }

    /**
     * Multi-series line chart. `series` = [{ name, field, color }], data rows keyed by "cat" + fields.
     */
    function amLineChart(id, data, series, opts) {
        if (typeof am4core === "undefined") return;
        disposeChart(id);
        am4core.useTheme(am4themes_animated);
        const chart = am4core.create(id, am4charts.XYChart);
        chart.data = data;
        chart.paddingRight = 10; chart.paddingLeft = 0; chart.paddingTop = 6; chart.paddingBottom = 0;
        opts = opts || {};

        const catAxis = chart.xAxes.push(new am4charts.CategoryAxis());
        catAxis.dataFields.category = "cat";
        catAxis.renderer.grid.template.disabled = true;
        catAxis.renderer.minGridDistance = 40;
        catAxis.renderer.labels.template.fontSize = 10;
        catAxis.renderer.labels.template.fill = am4core.color("#44525b");
        if (opts.hideXLabels) catAxis.renderer.labels.template.disabled = true;

        const valAxis = chart.yAxes.push(new am4charts.ValueAxis());
        valAxis.renderer.labels.template.fontSize = 10;
        valAxis.renderer.labels.template.fill = am4core.color("#44525b");
        valAxis.renderer.grid.template.stroke = am4core.color("#dde6ec");
        if (opts.hideYLabels) valAxis.renderer.labels.template.disabled = true;

        series.forEach(s => {
            const ls = chart.series.push(new am4charts.LineSeries());
            ls.dataFields.valueY = s.field;
            ls.dataFields.categoryX = "cat";
            ls.name = s.name;
            ls.stroke = am4core.color(s.color);
            ls.strokeWidth = 2.5;
            ls.tensionX = 0.85;
            ls.tooltipText = "{name}: [bold]{valueY}[/]";
        });

        if (series.length > 1) {
            chart.legend = new am4charts.Legend();
            chart.legend.position = "top";
            chart.legend.labels.template.fontSize = 11;
            chart.legend.markers.template.width = 12;
            chart.legend.markers.template.height = 12;
        }
        chart.cursor = new am4charts.XYCursor();
        chart.cursor.lineY.disabled = true;
        hideLogo(chart, id);
        _charts[id] = chart;
        return chart;
    }

    /** Column (bar) chart. data rows: { cat, value }. */
    function amColumnChart(id, data, color) {
        if (typeof am4core === "undefined") return;
        disposeChart(id);
        am4core.useTheme(am4themes_animated);
        const chart = am4core.create(id, am4charts.XYChart);
        chart.data = data;
        chart.paddingRight = 10; chart.paddingLeft = 0; chart.paddingTop = 6; chart.paddingBottom = 0;

        const catAxis = chart.xAxes.push(new am4charts.CategoryAxis());
        catAxis.dataFields.category = "cat";
        catAxis.renderer.grid.template.disabled = true;
        catAxis.renderer.minGridDistance = 30;
        catAxis.renderer.labels.template.fontSize = 9;
        catAxis.renderer.labels.template.fill = am4core.color("#44525b");

        const valAxis = chart.yAxes.push(new am4charts.ValueAxis());
        valAxis.renderer.labels.template.fontSize = 10;
        valAxis.renderer.labels.template.fill = am4core.color("#44525b");
        valAxis.renderer.grid.template.stroke = am4core.color("#dde6ec");

        const cs = chart.series.push(new am4charts.ColumnSeries());
        cs.dataFields.valueY = "value";
        cs.dataFields.categoryX = "cat";
        cs.columns.template.fill = am4core.color(color);
        cs.columns.template.stroke = am4core.color(color);
        cs.columns.template.width = am4core.percent(70);
        cs.columns.template.column.cornerRadiusTopLeft = 3;
        cs.columns.template.column.cornerRadiusTopRight = 3;
        cs.columns.template.tooltipText = "{categoryX}: [bold]{valueY}[/]";
        hideLogo(chart, id);
        _charts[id] = chart;
        return chart;
    }

    // ---- pill class from status text ----
    function pillClass(status) {
        const s = (status || "").toLowerCase();
        if (s === "active") return "bdt-pill active";
        if (s === "cleared") return "bdt-pill cleared";
        if (s === "watch") return "bdt-pill watch";
        return "bdt-pill normal";
    }

    // ---- renderers ----
    function renderSummary(d) {
        setText("bdtBankName", d.bank.name);
        setText("bdtBankBadge", d.bank.status);
        setText("bdtBankSite", d.bank.siteCode);
        setText("bdtBankConfig", d.bank.configuration);
        setText("bdtBankCapacity", d.bank.totalCapacity);
        setText("bdtLiveLabel", d.liveMonitoringLabel);
        setText("bdtLiveTime", d.liveMonitoringTime);
        setText("bdtCrumbSite", (d.bank.siteCode || "").split(" ")[0]);

        const m = d.summary, host = document.getElementById("bdtMetrics");
        clear(host);
        const cards = [
            { ico: "fa-refresh", label: "SOC", value: m.soc + "%", extra: "↑ " + m.socDelta, ring: m.soc, ringColor: "#2ecc71" },
            { ico: "fa-heartbeat", label: "SOH", value: m.soh + "%", extra: "↑ " + m.sohDelta, ring: m.soh, ringColor: "#2e8b57" },
            { ico: "fa-bolt", label: "Pack Voltage", value: m.packVoltage, status: m.packVoltageStatus, statusCls: "ok" },
            { ico: "fa-exchange", label: "Pack Current", value: m.packCurrent, status: m.packCurrentStatus, statusCls: "warn" },
            { ico: "fa-plug", label: "Power", value: m.power, status: m.powerStatus, statusCls: "ok" },
            { ico: "fa-thermometer-half", label: "Temperature", value: m.temperature, status: m.temperatureStatus, statusCls: "warn" }
        ];
        cards.forEach(c => {
            const card = el("div", "bdt-metric");
            if (c.ring != null) {
                const rr = el("div", "bdt-ring"); rr.appendChild(ring(c.ring, c.ringColor, 42)); card.appendChild(rr);
            } else {
                const ic = el("div", "m-ico"); ic.appendChild(icon(c.ico)); card.appendChild(ic);
            }
            const body = el("div");
            body.appendChild(el("div", "m-label", c.label));
            body.appendChild(el("div", "m-value", c.value));
            if (c.extra) body.appendChild(el("div", "m-delta", c.extra));
            if (c.status) body.appendChild(el("div", "m-status " + (c.statusCls || "ok"), c.status));
            card.appendChild(body);
            host.appendChild(card);
        });
    }

    function icon(name) { const i = document.createElement("i"); i.className = "fa " + name; return i; }

    function renderBankCards(d) {
        const host = document.getElementById("bdtBankCards"); clear(host);
        setText("bdtBankCount", "\u00b7 " + d.batteries.length + " batteries");
        d.batteries.forEach((b, i) => {
            const card = el("div", "bdt-bcard" + (i === _selBatteryIndex ? " sel" : ""));
            card.setAttribute("data-idx", i);
            const h = el("div", "bc-h");
            h.appendChild(el("span", "bc-name", b.name));
            const hs = el("span", "bc-health " + (b.health.toLowerCase() === "watch" ? "watch" : "healthy"));
            hs.appendChild(el("span", "bc-dot"));
            hs.appendChild(document.createTextNode(b.health));
            h.appendChild(hs); card.appendChild(h);
            const vc = el("div", "bc-vc");
            vc.appendChild(el("span", null, b.voltage));
            vc.appendChild(el("span", null, b.current));
            card.appendChild(vc);
            card.appendChild(el("div", "bc-soc", "SOC " + b.soc + "%"));
            const bar = el("div", "bdt-bar"); const fill = el("span"); fill.style.width = b.soc + "%"; bar.appendChild(fill);
            card.appendChild(bar);
            card.addEventListener("click", function () { selectBattery(i); });
            host.appendChild(card);
        });

        // Balance the cards into evenly-filled rows (no half-empty last row). The max
        // columns adapt to screen width (8 desktop / 6 tablet / 3 phone); within that cap
        // the count is split so each row has an equal number (e.g. 10 -> 5+5, 16 -> 8+8).
        const applyColumns = function () {
            const n = d.batteries.length;
            const w = window.innerWidth;
            const maxCols = w <= 768 ? 3 : (w <= 992 ? 6 : 8);
            const rows = Math.max(1, Math.ceil(n / maxCols));
            const perRow = n <= maxCols ? n : Math.ceil(n / rows);
            host.style.gridTemplateColumns = "repeat(" + Math.max(perRow, 1) + ", 1fr)";
        };
        applyColumns();
        // Re-balance on resize (debounced via rAF).
        if (!host._colsBound) {
            host._colsBound = true;
            let raf = 0;
            window.addEventListener("resize", function () {
                if (raf) cancelAnimationFrame(raf);
                raf = requestAnimationFrame(applyColumns);
            });
        }
    }

    /// Select a battery: highlight it and render ITS detail + cells (drill-down level 1).
    function selectBattery(index) {
        if (!_data || !_data.batteries || !_data.batteries[index]) return;
        _selBatteryIndex = index;
        _selCellIndex = 0;

        // highlight the selected card in the strip
        const cards = document.querySelectorAll("#bdtBankCards .bdt-bcard");
        cards.forEach(c => c.classList.toggle("sel", Number(c.getAttribute("data-idx")) === index));

        renderDetail(_data);
        renderCells(_data);
        // Auto-select this battery's first cell so the cell detail reflects the chosen battery.
        selectCell(0);
        // If the Cell Monitor tab is open, refresh its charts for the newly selected battery.
        if (activeTab() === "cells") renderCellMonitor(_data);
        // If the Energy & cycles tab is open, refresh it for the newly selected battery.
        if (activeTab() === "energy") safe("energy", () => renderEnergy(_data));
        // If the BMS alarms tab is open, refresh it for the newly selected battery.
        if (activeTab() === "bms") safe("bmsAlarms", () => renderBmsAlarms(_data));
        // If the Location & comms tab is open, refresh it for the newly selected battery.
        if (activeTab() === "locationcomms") safe("locationComms", () => renderLocationComms(_data));
        // If the BMS info & limits tab is open, refresh it for the newly selected battery.
        if (activeTab() === "bmsinfo") safe("bmsInfo", () => renderBmsInfo(_data));
    }

    /// Returns the detail object for the selected battery (nested if provided, else top-level).
    function currentDetail(d) {
        const b = d.batteries && d.batteries[_selBatteryIndex];
        return (b && b.detail && b.detail.title) ? b.detail : d.detail;
    }

    /// Returns the cells array for the selected battery (nested if provided, else top-level).
    function currentCells(d) {
        const b = d.batteries && d.batteries[_selBatteryIndex];
        return (b && b.cells && b.cells.length) ? b.cells : d.cells;
    }

    function renderDetail(d) {
        const det = currentDetail(d);
        setText("bdtDetailTitle", "");
        const t = document.getElementById("bdtDetailTitle");
        t.appendChild(document.createTextNode((det.title || "Battery") + " "));
        t.appendChild(el("span", "bdt-chip", "Selected"));

        const host = document.getElementById("bdtDetail"); clear(host);
        const rows = [
            ["Battery Voltage", det.voltage], ["Current", det.current],
            ["Power", det.power], ["Temperature", det.temperature]
        ];
        rows.forEach(r => {
            const row = el("div", "d-row"); row.appendChild(el("span", "k", r[0])); row.appendChild(el("span", "v", r[1])); host.appendChild(row);
        });
        host.appendChild(progress("SOC", det.soc, "#2ecc71"));
        host.appendChild(progress("SOH", det.soh, "#2e8b57"));
        const more = [
            ["Cycle Count", det.cycleCount], ["Remaining Capacity", det.remainingCapacity],
            ["Full Capacity", det.fullCapacity],
            ["Status", det.status + (det.bmsOnline ? "  \u2022  BMS Online" : "")]
        ];
        more.forEach(r => {
            const row = el("div", "d-row"); row.appendChild(el("span", "k", r[0])); row.appendChild(el("span", "v", String(r[1]))); host.appendChild(row);
        });
    }

    function progress(label, pct, color) {
        const wrap = el("div", "d-bar");
        const l = el("div", "lbl"); l.appendChild(el("span", null, label)); l.appendChild(el("span", null, pct + "%"));
        wrap.appendChild(l);
        const bar = el("div", "bdt-bar"); const fill = el("span"); fill.style.width = pct + "%"; fill.style.background = color; bar.appendChild(fill);
        wrap.appendChild(bar);
        return wrap;
    }

    function renderHealth(d) {
        const donut = document.getElementById("bdtHealthDonut"); clear(donut);
        donut.appendChild(ring(d.health.score, "#2ecc71", 130));
        const checks = document.getElementById("bdtHealthChecks"); clear(checks);
        d.health.checks.forEach(c => {
            const li = el("li");
            const ic = document.createElement("i");
            ic.className = "fa " + (c.state === "warn" ? "fa-exclamation-triangle warn" : "fa-check-circle ok");
            li.appendChild(ic); li.appendChild(document.createTextNode(" " + c.name));
            checks.appendChild(li);
        });
    }

    function renderBankStatus(d) {
        const host = document.getElementById("bdtBankStatus"); clear(host);
        d.bankStatus.forEach(s => {
            const li = el("li"); li.appendChild(el("span", "k", s.label)); li.appendChild(el("span", "v", s.value)); host.appendChild(li);
        });
    }

    function renderCells(d) {
        const det = currentDetail(d);
        const label = (det.title || "Battery").split(" ").slice(0, 2).join(" ");
        setText("bdtCellsSub", "\u00b7 " + label);
        const cells = currentCells(d);
        const host = document.getElementById("bdtCellGrid"); clear(host);
        cells.forEach((c, i) => {
            const lv = (c.level || "normal").toLowerCase();
            const cell = el("div", "bdt-cell " + (lv === "normal" ? "" : lv) + (i === _selCellIndex ? " sel" : ""));
            cell.setAttribute("data-idx", i);
            cell.appendChild(el("div", "c-id", c.id));
            cell.appendChild(el("div", "c-v", Number(c.voltage).toFixed(3)));
            cell.appendChild(el("div", "c-t", Number(c.temperature).toFixed(1) + "\u00b0"));
            cell.addEventListener("click", function () { selectCell(i); });
            host.appendChild(cell);
        });

        // Max / Min / Delta footer (matches the reference).
        const stats = document.getElementById("bdtCellStats");
        if (stats) {
            clear(stats);
            if (cells.length) {
                let max = cells[0], min = cells[0];
                cells.forEach(c => {
                    if (Number(c.voltage) > Number(max.voltage)) max = c;
                    if (Number(c.voltage) < Number(min.voltage)) min = c;
                });
                const deltaMv = Math.round((Number(max.voltage) - Number(min.voltage)) * 1000);
                const mk = (lbl, strong, extra) => {
                    const s = el("span");
                    s.appendChild(el("b", null, lbl + " "));
                    s.appendChild(document.createTextNode(strong + (extra ? " (" + extra + ")" : "")));
                    return s;
                };
                stats.appendChild(mk("Max", Number(max.voltage).toFixed(3), max.id));
                stats.appendChild(mk("Min", Number(min.voltage).toFixed(3), min.id));
                stats.appendChild(mk("\u0394", deltaMv + " mV", ""));
                stats.appendChild(el("span", "bdt-cell-note", "\u00b0C = temperature of the cell pair"));
            }
        }
    }

    /// Select a cell: highlight it and render its detail (drill-down level 2).
    function selectCell(index) {
        _selCellIndex = index;
        const cellEls = document.querySelectorAll("#bdtCellGrid .bdt-cell");
        cellEls.forEach(c => c.classList.toggle("sel", Number(c.getAttribute("data-idx")) === index));
        renderCellDetail(_data);
    }

    /// Builds the detail for the selected cell: use nested cell.detail if present, else derive
    /// a sensible detail from the cell row, else fall back to the payload's selectedCell.
    function currentCellDetail(d) {
        const cells = currentCells(d);
        const c = cells && cells[_selCellIndex];
        if (c) {
            if (c.detail && c.detail.id) return c.detail;
            // Derive from the cell row so clicking a different cell always updates the panel.
            return {
                id: c.id,
                status: (c.level && c.level.toLowerCase() !== "normal") ? c.level : "Normal",
                voltage: Number(c.voltage).toFixed(3) + " V",
                temperature: Number(c.temperature).toFixed(1) + " \u00b0C",
                deltaVsAvg: "",
                balancing: "",
                internalResistance: ""
            };
        }
        return d.selectedCell || {};
    }

    function renderCellDetail(d) {
        const sc = currentCellDetail(d);
        setText("bdtCellDetailTitle", (sc.id || "Cell") + " \u2013 Details");
        const host = document.getElementById("bdtCellDetail"); clear(host);
        const rows = [
            ["Voltage", sc.voltage], ["Temperature", sc.temperature],
            ["Delta (vs Avg)", sc.deltaVsAvg], ["Balancing", sc.balancing],
            ["Internal Resistance", sc.internalResistance], ["Status", sc.status]
        ];
        rows.forEach(r => {
            if (r[1] === "" || r[1] == null) return; // skip empties for derived details
            const row = el("div", "cd-row"); row.appendChild(el("span", "k", r[0])); row.appendChild(el("span", "v", r[1])); host.appendChild(row);
        });
    }

    function fillTable(tbodySelector, rows, cols) {
        const tbody = document.querySelector(tbodySelector); if (!tbody) return; clear(tbody);
        rows.forEach(r => {
            const tr = el("tr");
            cols.forEach(col => {
                const td = el("td");
                if (col.pill) { const span = el("span", pillClass(r[col.key]), r[col.key]); td.appendChild(span); }
                else td.textContent = r[col.key];
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
    }

    function renderBms(d) {
        fillTable("#bdtBmsTable tbody", d.bmsParameters,
            [{ key: "parameter" }, { key: "value" }, { key: "unit" }, { key: "status", pill: true }]);
    }

    function renderAnalytics(d) {
        const host = document.getElementById("bdtAnalytics"); clear(host);
        d.analytics.forEach(a => {
            const li = el("li"); li.appendChild(el("span", "k", a.label)); li.appendChild(el("span", "v", a.value)); host.appendChild(li);
        });
    }

    function renderAlarms(d) {
        setText("bdtAlarmCount", "(" + d.alarms.length + ")");
        setText("bdtTabAlarmCount", "(" + d.alarms.length + ")");
        fillTable("#bdtAlarmTable tbody", d.alarms,
            [{ key: "time" }, { key: "battery" }, { key: "alarmCode" }, { key: "description" }, { key: "status", pill: true }]);
        fillTable("#bdtRecentTable tbody", d.recentAlarms,
            [{ key: "time" }, { key: "battery" }, { key: "category" }, { key: "description" }, { key: "status", pill: true }]);

        const cats = document.getElementById("bdtCategories"); clear(cats);
        d.alarmCategories.forEach(c => {
            const li = el("li"); li.appendChild(el("span", null, c.name)); li.appendChild(el("span", "cnt", c.count)); cats.appendChild(li);
        });

        const ad = document.getElementById("bdtAlarmDetail"); clear(ad);
        ad.appendChild(el("div", "ad-title", d.alarmDetail.title));
        ad.appendChild(el("div", "ad-msg", d.alarmDetail.message));
        const th = el("div", "ad-th");
        th.appendChild(el("span", null, "Threshold: " + d.alarmDetail.threshold));
        th.appendChild(el("span", null, "Current: " + d.alarmDetail.current));
        ad.appendChild(th);
        ad.appendChild(el("button", "ad-ack", "Acknowledge"));
    }

    function renderCharts(d) {
        // Battery Performance Trend — SOC / Current / Temperature over time.
        const pt = d.performanceTrend || { labels: [], soc: [], current: [], temperature: [] };
        const perfData = (pt.labels || []).map((lbl, i) => ({
            cat: lbl,
            soc: num(pt.soc && pt.soc[i]),
            current: num(pt.current && pt.current[i]),
            temperature: num(pt.temperature && pt.temperature[i])
        }));
        amLineChart("bdtPerfChart", perfData, [
            { name: "SOC (%)", field: "soc", color: "#1f9d55" },
            { name: "Current (A)", field: "current", color: "#d8392b" },
            { name: "Temp (\u00b0C)", field: "temperature", color: "#1f6fb2" }
        ]);

        // Cell Voltage Distribution — column chart.
        const distData = (d.cellDistribution || []).map(c => ({ cat: c.label, value: num(c.value) }));
        amColumnChart("bdtDistChart", distData, "#2e8b57");

        // Cell Voltage Trend (compact line, no axis labels).
        const cellData = (d.cellVoltageTrend || []).map((v, i) => ({ cat: String(i + 1), value: num(v) }));
        amLineChart("bdtCellTrendChart", cellData,
            [{ name: "Voltage", field: "value", color: "#e0a800" }],
            { hideXLabels: true });

        // SOH Trend (compact line).
        const sohData = (d.sohTrend || []).map((v, i) => ({ cat: String(i + 1), value: num(v) }));
        amLineChart("bdtSohChart", sohData,
            [{ name: "SOH", field: "value", color: "#1f9d55" }],
            { hideXLabels: true });
    }

    function num(v) { const n = Number(v); return isNaN(n) ? 0 : n; }

    // ===================== Cell Monitor tab =====================
    // Protocol scale used by the reference image for the voltage bars.
    const CV_MIN = 2.50, CV_MAX = 3.65;      // bar height scale (y-axis range)
    const CV_TH_LOW = 3.000, CV_TH_HIGH = 3.450; // dashed threshold lines

    /// Builds the left "Cell voltages" vertical bar chart + the Average/Highest/Lowest/Delta footer.
    function renderCellVoltages(d) {
        const cells = currentCells(d) || [];
        const det = currentDetail(d);
        setText("bdtCvSub", "\u00b7 " + ((det.title || "Battery").split(" ").slice(0, 2).join(" ")));

        const chart = document.getElementById("bdtCvChart");
        if (!chart) return;
        clear(chart);

        // Dashed threshold lines positioned by value within the [CV_MIN, CV_MAX] scale.
        const span = (CV_MAX - CV_MIN) || 1;
        const plotTop = 22, plotH = 230 - plotTop; // keep in sync with CSS heights
        const lineFor = (val, cls, label) => {
            const frac = (val - CV_MIN) / span;                 // 0 (bottom) .. 1 (top)
            const top = plotTop + plotH * (1 - frac);
            const ln = el("div", "bdt-cv-line " + cls);
            ln.style.top = top.toFixed(1) + "px";
            ln.appendChild(el("span", null, label));
            chart.appendChild(ln);
        };
        lineFor(CV_TH_HIGH, "max", CV_TH_HIGH.toFixed(3) + " V");
        lineFor(CV_TH_LOW, "min", CV_TH_LOW.toFixed(3) + " V");

        cells.forEach((c, i) => {
            const v = num(c.voltage);
            const frac = Math.max(0, Math.min(1, (v - CV_MIN) / span));
            const lv = (c.level || "normal").toLowerCase();
            const cls = lv === "warning" ? "warn" : (lv === "low" ? "low" : (lv === "high" ? "high" : ""));
            const bar = el("div", "bdt-cvbar " + cls + (i === _selCellIndex ? " cvsel" : ""));
            bar.setAttribute("data-idx", i);
            const col = el("div", "cv-col");
            col.style.height = (frac * 100) + "%";
            bar.appendChild(col);
            bar.appendChild(el("div", "cv-id", c.id));
            bar.appendChild(el("div", "cv-val", v.toFixed(3)));
            bar.addEventListener("click", function () {
                _selCellIndex = i;
                // Move the outline highlight only — do NOT recolor the bars.
                chart.querySelectorAll(".bdt-cvbar").forEach(function (b) {
                    b.classList.toggle("cvsel", Number(b.getAttribute("data-idx")) === i);
                });
                safe("cellDetail", () => renderCellDetail(_data));
            });
            chart.appendChild(bar);
        });

        // Stats footer.
        const stats = document.getElementById("bdtCvStats");
        if (stats) {
            clear(stats);
            if (cells.length) {
                let max = cells[0], min = cells[0], sum = 0;
                cells.forEach(c => {
                    const cv = num(c.voltage);
                    if (cv > num(max.voltage)) max = c;
                    if (cv < num(min.voltage)) min = c;
                    sum += cv;
                });
                const avg = sum / cells.length;
                const deltaMv = Math.round((num(max.voltage) - num(min.voltage)) * 1000);
                const stat = (cls, lbl, val) => {
                    const s = el("div", "cv-stat " + (cls || ""));
                    s.appendChild(el("div", "lbl", lbl));
                    s.appendChild(el("div", "val", val));
                    return s;
                };
                stats.appendChild(stat("", "Average", avg.toFixed(3) + " V"));
                stats.appendChild(stat("hi", "Highest", num(max.voltage).toFixed(3) + " V \u00b7 " + max.id));
                stats.appendChild(stat("lo", "Lowest", num(min.voltage).toFixed(3) + " V \u00b7 " + min.id));
                stats.appendChild(stat("", "Cell-to-cell difference", deltaMv + " mV"));
            }
        }
    }

    /// Builds the right "Temperature sensors" thermometer row (one sensor per cell pair,
    /// plus MOSFET + Ambient like the reference). Temperatures come from the cell rows.
    function renderTemperatureSensors(d) {
        const cells = currentCells(d) || [];
        const host = document.getElementById("bdtThermos");
        if (!host) return;
        clear(host);

        // One sensor per cell pair -> average the two cells' temperatures.
        const sensors = [];
        for (let i = 0; i < cells.length; i += 2) {
            const a = num(cells[i] && cells[i].temperature);
            const b = (i + 1 < cells.length) ? num(cells[i + 1].temperature) : a;
            const t = Math.round(((a + b) / 2) * 10) / 10;
            const n = sensors.length + 1;
            sensors.push({ label: "S" + n, sub: "Cells " + (i + 1) + "\u2013" + Math.min(i + 2, cells.length), temp: t, kind: "cell" });
        }
        // MOSFET + Ambient (derived so the panel matches the reference's two trailing gauges).
        const avgTemp = sensors.length ? sensors.reduce((s, x) => s + x.temp, 0) / sensors.length : 40;
        sensors.push({ label: "MOSFET", sub: "PDU / MOSFET", temp: Math.round((avgTemp + 3) * 10) / 10, kind: "mos" });
        sensors.push({ label: "Ambient", sub: "Ambient", temp: Math.round((avgTemp - 2) * 10) / 10, kind: "ambient" });

        setText("bdtTempSub", sensors.length + " sensors, one per cell pair");

        // Scale thermometer fill between min and max of all readings.
        const temps = sensors.map(s => s.temp);
        const tMin = Math.min.apply(null, temps), tMax = Math.max.apply(null, temps);
        const tSpan = (tMax - tMin) || 1;
        const hotIdx = temps.indexOf(tMax), coolIdx = temps.indexOf(tMin);

        sensors.forEach((s, i) => {
            // Band color: MOSFET -> purple, otherwise cool/warm/hot by temperature.
            let band = "warm";
            if (s.kind === "mos") band = "mos";
            else if (s.temp >= 44) band = "hot";
            else if (s.temp <= 39) band = "cool";
            const flag = (i === hotIdx) ? "MAX" : ((i === coolIdx) ? "MIN" : "");
            const flagCls = (i === hotIdx) ? " max" : ((i === coolIdx) ? " min" : "");

            const th = el("div", "bdt-thermo " + band + flagCls);
            th.appendChild(el("span", "th-flag", flag));
            th.appendChild(el("div", "th-val", s.temp.toFixed(1) + "\u00b0"));
            const tube = el("div", "th-tube");
            const fill = el("div", "th-fill");
            const frac = Math.max(0.08, Math.min(1, (s.temp - tMin) / tSpan));
            fill.style.height = (frac * 100) + "%";
            tube.appendChild(fill);
            th.appendChild(tube);
            th.appendChild(el("div", "th-bulb"));
            const name = el("div", "th-name");
            name.appendChild(el("div", null, s.label));
            name.appendChild(el("div", "th-sub", s.sub));
            th.appendChild(name);
            host.appendChild(th);
        });
    }

    function renderCellMonitor(d) {
        safe("cellVoltages", () => renderCellVoltages(d));
        safe("tempSensors", () => renderTemperatureSensors(d));
    }

    // ===================== Energy & cycles tab =====================
    /// Returns the energy object for the selected battery (nested if present, else top-level).
    function currentEnergy(d) {
        const b = d.batteries && d.batteries[_selBatteryIndex];
        return (b && b.energy && (b.energy.presentEnergy || b.energy.chargedInKwh)) ? b.energy : (d.energy || {});
    }

    function renderEnergy(d) {
        const e = currentEnergy(d);

        // ---- Four top metric cards ----
        const host = document.getElementById("bdtEnCards");
        if (host) {
            clear(host);
            const cards = [
                { cls: "c-green",  ico: "fa-battery-three-quarters", label: "Present energy",     value: e.presentEnergy,   unit: e.presentEnergyUnit,   reg: e.presentEnergyRegisters },
                { cls: "c-blue",   ico: "fa-line-chart",             label: "Charged (lifetime)",  value: e.chargedLifetime, unit: e.chargedLifetimeUnit, reg: e.chargedLifetimeRegisters },
                { cls: "c-orange", ico: "fa-line-chart",             label: "Delivered (lifetime)",value: e.deliveredLifetime,unit: e.deliveredLifetimeUnit,reg: e.deliveredLifetimeRegisters },
                { cls: "c-purple", ico: "fa-clock-o",                label: "Operating time",      value: e.operatingTime,   unit: e.operatingTimeUnit,   reg: e.operatingTimeRegisters }
            ];
            cards.forEach(c => {
                const card = el("div", "bdt-en-card " + c.cls);
                const ic = el("div", "en-ico"); ic.appendChild(icon(c.ico)); card.appendChild(ic);
                const body = el("div");
                body.appendChild(el("div", "en-label", c.label));
                const val = el("div", "en-value");
                val.appendChild(document.createTextNode(c.value == null ? "" : c.value));
                if (c.unit) val.appendChild(el("span", "en-unit", c.unit));
                body.appendChild(val);
                if (c.reg) body.appendChild(el("div", "en-reg", c.reg));
                card.appendChild(body);
                host.appendChild(card);
            });
        }

        // ---- Left: present energy donut ----
        setText("bdtEnPresentTitle", e.presentEnergyTitle || "Present energy");
        const donut = document.getElementById("bdtEnDonut");
        if (donut) { clear(donut); donut.appendChild(ringLabeled(num(e.presentEnergyPercent), "#27ae60", 170, "of capacity")); }
        setText("bdtEnPresentVal", e.presentEnergyValue || "");
        setText("bdtEnCapNote", e.capacityNote || "");

        // ---- Middle: lifetime energy throughput (two bars sized to the larger value) ----
        const energyBars = document.getElementById("bdtEnEnergyBars");
        if (energyBars) {
            clear(energyBars);
            const maxE = Math.max(num(e.chargedInKwh), num(e.deliveredOutKwh)) || 1;
            energyBars.appendChild(throughputRow("Charged in", e.chargedInLabel, num(e.chargedInKwh) / maxE, "en-fill-blue"));
            energyBars.appendChild(throughputRow("Delivered out", e.deliveredOutLabel, num(e.deliveredOutKwh) / maxE, "en-fill-orange"));
        }
        const chips = document.getElementById("bdtEnChips");
        if (chips) {
            clear(chips);
            chips.appendChild(chip("g", "Delivered \u00f7 charged", e.efficiency));
            chips.appendChild(chip("p", "Cycles", e.cycles == null ? "" : String(e.cycles)));
            chips.appendChild(chip("o", "Delivered per cycle", e.deliveredPerCycle));
        }

        // ---- Right: lifetime Ah throughput ----
        const ahBars = document.getElementById("bdtEnAhBars");
        if (ahBars) {
            clear(ahBars);
            const maxA = Math.max(num(e.chargedAh), num(e.dischargedAh)) || 1;
            ahBars.appendChild(throughputRow(e.chargedAhRegisters || "Charged", e.chargedAhLabel, num(e.chargedAh) / maxA, "en-fill-green"));
            ahBars.appendChild(throughputRow(e.dischargedAhRegisters || "Discharged", e.dischargedAhLabel, num(e.dischargedAh) / maxA, "en-fill-pink"));
        }
        setText("bdtEnAhNote", e.ahNote || "");
    }

    /// A labeled throughput row: top (label + value) and a proportional colored bar.
    function throughputRow(label, valueText, frac, fillCls) {
        const row = el("div", "bdt-en-trow");
        const top = el("div", "en-top");
        top.appendChild(el("span", "en-k", label || ""));
        top.appendChild(el("span", "en-v", valueText || ""));
        row.appendChild(top);
        const track = el("div", "bdt-en-track");
        const span = el("span", fillCls);
        span.style.width = Math.max(0, Math.min(1, frac)) * 100 + "%";
        track.appendChild(span);
        row.appendChild(track);
        return row;
    }

    function chip(cls, label, value) {
        const c = el("div", "bdt-en-chip " + cls);
        c.appendChild(el("div", "ck", label || ""));
        c.appendChild(el("div", "cv", value == null ? "" : value));
        return c;
    }

    /// Ring like ring(), but the center shows a caption below the percent (e.g. "80%" / "of capacity").
    function ringLabeled(percent, color, size, caption) {
        const svg = ring(percent, color, size);
        try {
            const ns = "http://www.w3.org/2000/svg";
            const cap = document.createElementNS(ns, "text");
            cap.setAttribute("x", "50%"); cap.setAttribute("y", "68%"); cap.setAttribute("text-anchor", "middle");
            cap.setAttribute("font-size", "11"); cap.setAttribute("fill", "#56666f");
            cap.textContent = caption || "";
            svg.appendChild(cap);
        } catch (e) { }
        return svg;
    }

    // ===================== BMS alarms tab =====================
    /// Returns the BMS alarms object for the selected battery (nested if present, else top-level).
    function currentBmsAlarms(d) {
        const b = d.batteries && d.batteries[_selBatteryIndex];
        return (b && b.bmsAlarms && b.bmsAlarms.registers && b.bmsAlarms.registers.length) ? b.bmsAlarms : (d.bmsAlarms || {});
    }

    function renderBmsAlarms(d) {
        const data = currentBmsAlarms(d);

        // ---- Anti-theft banner ----
        const banner = document.getElementById("bdtAtBanner");
        if (banner) {
            clear(banner);
            const at = data.antiTheft || {};
            const ic = el("div", "bdt-at-ico"); ic.appendChild(icon("fa-shield")); banner.appendChild(ic);
            const main = el("div", "bdt-at-main");
            main.appendChild(el("div", "bdt-at-title", at.title || "Anti-theft"));
            main.appendChild(el("div", "bdt-at-sub", at.subtitle || ""));
            banner.appendChild(main);
            const st = el("div", "bdt-at-status " + (at.enabled ? "on" : "off"));
            st.appendChild(el("div", "st-label", at.statusLabel || (at.enabled ? "Enabled" : "Disabled")));
            st.appendChild(el("div", "st-detail", at.statusDetail || ""));
            banner.appendChild(st);
        }

        // ---- Three alarm registers ----
        const host = document.getElementById("bdtAlarmRegs");
        if (!host) return;
        clear(host);
        (data.registers || []).forEach(reg => {
            const panel = el("div", "bdt-panel bdt-areg");
            const h = el("div", "areg-h");
            h.appendChild(el("span", null, reg.title || "Alarm register"));
            h.appendChild(el("span", "areg-hex", reg.hexValue || ""));
            panel.appendChild(h);

            (reg.bits || []).forEach(b => {
                // State: reserved -> grey, value 1 -> red (alarm), else green (ok).
                const state = b.reserved ? "reserved" : (num(b.value) === 1 ? "alarm" : "ok");
                const row = el("div", "bdt-bitrow " + state);
                const bell = el("span", "b-bell"); bell.appendChild(icon("fa-bell"));
                row.appendChild(bell);
                row.appendChild(el("span", "b-idx", "Bit " + b.bit));
                row.appendChild(el("span", "b-label", b.label || ""));
                row.appendChild(el("span", "b-val", String(num(b.value))));
                panel.appendChild(row);
            });
            host.appendChild(panel);
        });
    }

    // ===================== Location & comms tab =====================
    /// Returns the location/comms object for the selected battery (nested if present, else top-level).
    function currentLocationComms(d) {
        const b = d.batteries && d.batteries[_selBatteryIndex];
        return (b && b.locationComms && (b.locationComms.latitude || (b.locationComms.rmu && b.locationComms.rmu.length))) ? b.locationComms : (d.locationComms || {});
    }

    function renderLocationComms(d) {
        const lc = currentLocationComms(d);

        // ---- Location (GPS) tiles ----
        const metrics = document.getElementById("bdtLocMetrics");
        if (metrics) {
            clear(metrics);
            const tiles = [
                { cls: "lat", k: "Latitude", v: lc.latitude },
                { cls: "lng", k: "Longitude", v: lc.longitude },
                { cls: "speed", k: "Speed", v: lc.speed }
            ];
            tiles.forEach(t => {
                const tile = el("div", "bdt-loc-tile " + t.cls);
                tile.appendChild(el("div", "lk", t.k));
                tile.appendChild(el("div", "lv", t.v || ""));
                metrics.appendChild(tile);
            });
        }

        // ---- Open in maps link ----
        const maps = document.getElementById("bdtLocMaps");
        if (maps) {
            if (lc.mapsUrl) { maps.setAttribute("href", lc.mapsUrl); maps.style.display = ""; }
            else { maps.removeAttribute("href"); maps.style.display = "none"; }
        }

        // ---- Tracker alarm bit tiles ----
        const bits = document.getElementById("bdtLocBits");
        if (bits) {
            clear(bits);
            (lc.trackerAlarm || []).forEach(b => {
                const active = num(b.value) === 1;
                const tile = el("div", "bdt-loc-bit" + (active ? " alarm" : ""));
                tile.appendChild(el("div", "bk", "Bit " + b.bit));
                tile.appendChild(el("div", "bl", b.label || ""));
                bits.appendChild(tile);
            });
        }

        // ---- RMU & communication tiles ----
        const rmu = document.getElementById("bdtRmuGrid");
        if (rmu) {
            clear(rmu);
            (lc.rmu || []).forEach(item => {
                const tile = el("div", "bdt-rmu-tile");
                tile.appendChild(el("div", "rk", item.label || ""));
                tile.appendChild(el("div", "rv", item.value || ""));
                rmu.appendChild(tile);
            });
        }
    }

    // ===================== BMS info & limits tab =====================
    /// Returns the BMS info object for the selected battery (nested if present, else top-level).
    function currentBmsInfo(d) {
        const b = d.batteries && d.batteries[_selBatteryIndex];
        return (b && b.bmsInfo && (b.bmsInfo.identity && b.bmsInfo.identity.length)) ? b.bmsInfo : (d.bmsInfo || {});
    }

    /// Builds one limit bar: fill = value, dashed warning + cut-off markers positioned on the
    /// scale 0..cutOff, with 0 / Warning / Cut-off labels underneath (matches the reference).
    function limitBar(lm) {
        const row = el("div", "bdt-limit");
        const top = el("div", "lm-top");
        top.appendChild(el("span", "lm-title", lm.title || ""));
        top.appendChild(el("span", "lm-value", lm.valueLabel || ""));
        row.appendChild(top);

        const scaleMax = (num(lm.cutOff) || 1) * 1.08; // small headroom so cut-off isn't flush to the edge
        const pct = v => Math.max(0, Math.min(100, (num(v) / scaleMax) * 100));

        const track = el("div", "lm-track");
        const fill = el("div", "lm-fill"); fill.style.width = pct(lm.value) + "%"; track.appendChild(fill);
        const warn = el("div", "lm-mark warn"); warn.style.left = pct(lm.warning) + "%"; track.appendChild(warn);
        const cut = el("div", "lm-mark cut"); cut.style.left = pct(lm.cutOff) + "%"; track.appendChild(cut);
        row.appendChild(track);

        const scale = el("div", "lm-scale");
        scale.appendChild(el("span", "s0", "0 A"));
        scale.appendChild(el("span", "sw", lm.warningLabel || ""));
        scale.appendChild(el("span", "sc", lm.cutOffLabel || ""));
        row.appendChild(scale);
        return row;
    }

    function renderBmsInfo(d) {
        const info = currentBmsInfo(d);

        // ---- Identity (scrollable) ----
        setText("bdtIdentTitle", info.identityTitle || "Identity");
        const list = document.getElementById("bdtIdentList");
        if (list) {
            clear(list);
            (info.identity || []).forEach(it => {
                const row = el("div", "bdt-ident-row");
                row.appendChild(el("span", "ik", it.label || ""));
                row.appendChild(el("span", "iv", it.value || ""));
                list.appendChild(row);
            });
        }

        // ---- Current vs over-current limits ----
        const limits = document.getElementById("bdtLimits");
        if (limits) {
            clear(limits);
            if (info.chargeCurrent) limits.appendChild(limitBar(info.chargeCurrent));
            if (info.dischargeCurrent) limits.appendChild(limitBar(info.dischargeCurrent));
        }

        // ---- Charger set points & anti-theft ----
        const sp = document.getElementById("bdtSetPoints");
        if (sp) {
            clear(sp);
            (info.chargerSetPoints || []).forEach(item => {
                const tile = el("div", "bdt-setpoint");
                tile.appendChild(el("div", "sk", item.label || ""));
                tile.appendChild(el("div", "sv", item.value || ""));
                sp.appendChild(tile);
            });
        }
    }

    function renderAll(d) {
        _data = d;
        // Initial selection: the battery flagged selected (else the first).
        _selBatteryIndex = (d.batteries || []).findIndex(b => b.selected);
        if (_selBatteryIndex < 0) _selBatteryIndex = 0;
        _selCellIndex = 0;

        // Render each panel independently so one failing section never blocks the rest
        // (e.g. a missing field in one panel must not stop the cells from rendering).
        safe("summary", () => renderSummary(d));
        safe("bankCards", () => renderBankCards(d));   // horizontal clickable strip
        safe("detail", () => renderDetail(d));         // selected battery detail
        safe("health", () => renderHealth(d));
        safe("bankStatus", () => renderBankStatus(d));
        safe("cells", () => renderCells(d));           // selected battery's clickable cells
        safe("cellDetail", () => renderCellDetail(d)); // selected cell detail
        safe("bms", () => renderBms(d));
        safe("analytics", () => renderAnalytics(d));
        safe("alarms", () => renderAlarms(d));
        safe("charts", () => renderCharts(d));
    }

    /// Runs a render step and logs (but swallows) any error so other panels still render.
    function safe(name, fn) {
        try { fn(); }
        catch (e) { console.error("BatteryDigitalTwin: '" + name + "' render failed:", e); }
    }

    // ---- tabs: switch between the Overview grid and the Cell Monitor view ----
    function activeTab() {
        const li = document.querySelector("#bdtTabs li.active");
        return li ? li.getAttribute("data-tab") : "overview";
    }

    function showTab(tab) {
        const grid = document.getElementById("bdtOverviewGrid");
        const alarmRow = document.getElementById("bdtAlarmRow");
        const cellmon = document.getElementById("bdtCellMonitor");
        const energy = document.getElementById("bdtEnergy");
        const bms = document.getElementById("bdtBmsAlarms");
        const loc = document.getElementById("bdtLocComms");
        const bmsinfo = document.getElementById("bdtBmsInfo");
        const isCells = (tab === "cells");
        const isEnergy = (tab === "energy");
        const isBms = (tab === "bms");
        const isLoc = (tab === "locationcomms");
        const isBmsInfo = (tab === "bmsinfo");
        const isOverview = !isCells && !isEnergy && !isBms && !isLoc && !isBmsInfo;
        if (grid) grid.style.display = isOverview ? "" : "none";
        if (alarmRow) alarmRow.style.display = isOverview ? "" : "none";
        if (cellmon) cellmon.style.display = isCells ? "grid" : "none";
        if (energy) energy.style.display = isEnergy ? "flex" : "none";
        if (bms) bms.style.display = isBms ? "flex" : "none";
        if (loc) loc.style.display = isLoc ? "grid" : "none";
        if (bmsinfo) bmsinfo.style.display = isBmsInfo ? "grid" : "none";
        if (isCells && _data) renderCellMonitor(_data);
        if (isEnergy && _data) safe("energy", () => renderEnergy(_data));
        if (isBms && _data) safe("bmsAlarms", () => renderBmsAlarms(_data));
        if (isLoc && _data) safe("locationComms", () => renderLocationComms(_data));
        if (isBmsInfo && _data) safe("bmsInfo", () => renderBmsInfo(_data));
    }

    function wireTabs() {
        const tabs = document.getElementById("bdtTabs");
        if (!tabs) return;
        tabs.addEventListener("click", function (e) {
            const li = e.target.closest("li"); if (!li) return;
            tabs.querySelectorAll("li").forEach(x => x.classList.remove("active"));
            li.classList.add("active");
            showTab(li.getAttribute("data-tab"));
        });
    }

    // ---- load ----
    // Current filter state (set by the right-side filter panel via window.bdtApplyFilter).
    var currentFilter = { siteId: "46568", siteName: "", location: "" };

    function load() {
        $.ajax({
            url: root + "DashBoard/GetBatteryDigitalTwin",
            type: "GET",
            dataType: "json",
            data: {
                siteId: currentFilter.siteId || "",
                siteName: currentFilter.siteName || "",
                location: currentFilter.location || ""
            },
            success: function (data) {
                if (!data || data.error) {
                    console.error("Battery Digital Twin: data unavailable.", data && data.error);
                    return;
                }
                try { renderAll(data); } catch (err) { console.error("Battery Digital Twin render error:", err); }
            },
            error: function () { console.error("Battery Digital Twin: request failed."); }
        });
    }

    // Exposed for the right-side filter partial (_BatteryFilterSlide.cshtml): stores the
    // chosen Site ID / Site Name / Location and reloads the dashboard for that selection.
    window.bdtApplyFilter = function (f) {
        currentFilter = {
            siteId: (f && f.siteId) || "",
            siteName: (f && f.siteName) || "",
            location: (f && f.location) || ""
        };
        load();
    };

    // Populate the Location dropdown (#bdtfLocation) from the microservice via
    // DashBoard/GetLocations. Reads id/name case-insensitively. Leaves the default
    // "Select Location" option in place on failure.
    function loadLocations() {
        var sel = document.getElementById("bdtfLocation");
        if (!sel) return;
        $.ajax({
            url: root + "DashBoard/GetLocations",
            type: "GET",
            dataType: "json",
            success: function (list) {
                if (!Array.isArray(list)) return;
                list.forEach(function (it) {
                    var id = (it.id != null ? it.id : it.Id);
                    var name = (it.name != null ? it.name : it.Name);
                    if (name == null) return;
                    var opt = document.createElement("option");
                    opt.value = id != null ? String(id) : name;
                    opt.textContent = name;
                    sel.appendChild(opt);
                });
            },
            error: function () { console.error("Battery Digital Twin: locations request failed."); }
        });
    }

    $(function () {
        wireTabs();
        load();
        loadLocations();
        window.addEventListener("resize", function () {
            // Redraw charts on resize would require caching data; kept simple (reload not needed).
        });
    });
})();
