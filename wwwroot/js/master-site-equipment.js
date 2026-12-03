// Site Equipment: list / add / edit / remove the equipment lines of a site, each with one serial
// number per unit. Used by the Site Management "Site Equipment" tab (SiteEquipmentPanel.setSite)
// and by the standalone /Master/SiteEquipment page (its own site search panel).
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js and
// window.SiteFilter from ~/js/shared/site-filter.js.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    var MAX_QTY = 500;
    var master = { item: [], category: [], make: [], capacity: [], description: [], code: [] };
    var site = null;        // { id, label } of the loaded site
    var lines = [];         // equipment lines of the loaded site

    function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0]; }
    function num(v) { return Number(v) || 0; }
    function isoDate(v) { return v ? String(v).substring(0, 10) : ""; }                    // "2026-11-20"
    function showDate(v) { var d = isoDate(v); return d ? d.substring(8, 10) + "/" + d.substring(5, 7) + "/" + d.substring(0, 4) : ""; }

    // ---------------- master lists (for the dropdowns) ----------------

    function loadMasters() {
        var calls = Object.keys(master).map(function (t) {
            return ajax.getJson("Master/EquipmentList?type=" + t).done(function (rows) { master[t] = rows || []; });
        });
        return $.when.apply($, calls).done(function () {
            $("#seFilterItem").html('<option value="">All items</option>' + master.item.map(function (i) {
                return '<option value="' + i.id + '">' + esc(i.name) + "</option>";
            }).join(""));
        }).fail(function () { msg("Failed to load equipment master lists.", false); });
    }

    // ---------------- site + grid ----------------

    function colspan() { return $("#siteEquipmentTable thead th").length; }
    function gridMessage(text) { $("#siteEquipmentTable tbody").html('<tr><td colspan="' + colspan() + '" class="mstr-loading">' + esc(text) + "</td></tr>"); }

    // Standalone page: the site picked in the shared site search panel.
    function search() {
        var id = num($("#ssfSiteBackendId").val());
        if (!id) { msg("Please pick a site from the Site ID / Site Name list.", false); return; }
        var name = $.trim($("#ssfSiteName").val()), code = $.trim($("#ssfSiteId").val());
        site = { id: id, label: name + (code ? " (" + code + ")" : "") };
        loadLines();
    }

    function loadLines() {
        if (!site) return;
        gridMessage("Loading…");
        $("#btnAddSiteEquipment").prop("disabled", true);
        ajax.getJson("Master/SiteEquipmentList?siteId=" + site.id).done(function (rows) {
            lines = rows || [];
            $("#btnAddSiteEquipment").prop("disabled", false);
            renderRows();
        }).fail(function () { lines = []; gridMessage("Failed to load equipment."); msg("Failed to load equipment.", false); });
    }

    function filteredLines() {
        var itemId = num($("#seFilterItem").val());
        var activeOnly = $("#seFilterStatus").val() === "1";
        var q = $.trim($("#seFilterSearch").val()).toLowerCase();
        return lines.filter(function (l) {
            if (activeOnly && !l.isActive) return false;
            if (itemId && l.itemId !== itemId) return false;
            if (!q) return true;
            return [l.itemName, l.categoryName, l.makeName, l.capacityName, l.descriptionName, l.codeName, l.serialList, l.remarks]
                .join(" ").toLowerCase().indexOf(q) >= 0;
        });
    }

    function renderRows() {
        if (!site) return;
        var active = lines.filter(function (l) { return l.isActive; }).length;
        $("#seSiteInfo").text(site.label + ": " + active + " active line" + (active === 1 ? "" : "s"));
        var rows = filteredLines();
        if (!rows.length) { gridMessage("No records found."); return; }
        $("#siteEquipmentTable tbody").html(rows.map(function (l, i) {
            var full = num(l.serialCount) >= l.quantity;
            var toggle = l.isActive
                ? '<button class="mstr-iconbtn danger" title="Remove from site" data-status="' + l.id + '"><i class="fa-solid fa-ban"></i></button>'
                : '<button class="mstr-iconbtn" title="Restore" data-status="' + l.id + '"><i class="fa-solid fa-rotate-left"></i></button>';
            return "<tr>" +
                "<td>" + (i + 1) + "</td>" +
                "<td>" + esc(l.itemName) + "</td>" +
                "<td>" + esc(l.categoryName || "") + "</td>" +
                "<td>" + esc(l.makeName) + "</td>" +
                "<td>" + esc(l.capacityName || "") + "</td>" +
                "<td>" + esc(l.descriptionName) + "</td>" +
                "<td><b>" + esc(l.codeName || "") + "</b></td>" +
                "<td>" + l.quantity + "</td>" +
                '<td><span class="se-serials ' + (full ? "full" : "part") + '">' + num(l.serialCount) + "/" + l.quantity + "</span></td>" +
                "<td>" + showDate(l.installDate) + "</td>" +
                "<td>" + (l.isActive ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Removed</span>') + "</td>" +
                '<td class="ta-right"><button class="mstr-iconbtn" title="Edit / serials" data-edit="' + l.id + '"><i class="fa-solid fa-pen"></i></button>' + toggle + "</td>" +
                "</tr>";
        }).join(""));
    }

    // ---------------- modal: cascading dropdowns ----------------

    // Active rows, plus the currently selected one when editing (so an inactive value is not lost).
    function fill($sel, rows, keepId, required) {
        var list = rows.filter(function (r) { return r.isActive || r.id === keepId; });
        $sel.html('<option value="">' + (required ? "-- Select --" : "-- None --") + "</option>" + list.map(function (r) {
            return '<option value="' + r.id + '">' + esc(r.name) + (r.isActive ? "" : " (inactive)") + "</option>";
        }).join(""));
        if (keepId && list.some(function (r) { return r.id === keepId; })) $sel.val(String(keepId));
    }

    function fillForItem(categoryId, makeId, capacityId) {
        var itemId = num($("#seItem").val());
        var ofItem = function (r) { return r.itemId === itemId; };
        fill($("#seCategory"), master.category.filter(ofItem), categoryId, false);
        fill($("#seMake"), master.make.filter(ofItem), makeId, true);
        fill($("#seCapacity"), master.capacity.filter(ofItem), capacityId, false);
    }
    function fillForMake(descriptionId) {
        var makeId = num($("#seMake").val());
        fill($("#seDescription"), master.description.filter(function (d) { return d.makeId === makeId; }), descriptionId, true);
    }
    function fillForDescription(codeId) {
        var descId = num($("#seDescription").val());
        fill($("#seCode"), master.code.filter(function (c) { return c.descriptionId === descId; }), codeId, false);
    }

    // ---------------- modal: serial rows ----------------

    function serialValues() { return $("#seSerialRows input").map(function () { return $.trim(this.value); }).get(); }

    function unitLabel(n) {
        var item = byId(master.item, num($("#seItem").val()));
        return (item ? item.name : "Unit") + " " + n;
    }

    // Re-draws one row per unit (1..qty), keeping values already typed.
    function renderSerials(values) {
        var qty = Math.max(1, Math.min(MAX_QTY, num($("#seQty").val()) || 1));
        var html = "";
        for (var i = 0; i < qty; i++) {
            html += "<tr><td>" + esc(unitLabel(i + 1)) + '</td><td><input maxlength="100" placeholder="Serial no." value="' + esc(values[i] || "") + '" /></td></tr>';
        }
        $("#seSerialRows").html(html);
        updateSerialCount();
    }
    function updateSerialCount() {
        var v = serialValues();
        $("#seSerialCount").text("(" + v.filter(Boolean).length + "/" + v.length + " filled)");
    }

    function onQtyChange() {
        var values = serialValues();
        var qty = num($("#seQty").val());
        if (qty < 1 || qty > MAX_QTY) { msg("Quantity must be between 1 and " + MAX_QTY + ".", false); $("#seQty").val(values.length); return; }
        var lost = values.slice(qty).filter(Boolean).length;
        if (!lost) { renderSerials(values); return; }
        ui.confirm({ title: "Reduce quantity", text: lost + " serial no. will be removed from the last units. Continue?", okText: "Continue", danger: true })
            .done(function () { renderSerials(values); })
            .fail(function () { $("#seQty").val(values.length); });
    }

    function openModal(line, serials) {
        var isEdit = !!line;
        $("#siteEquipmentModalTitle").text((isEdit ? "Edit Equipment - " : "Add Equipment - ") + site.label);
        $("#seId").val(isEdit ? line.id : "");
        var itemId = isEdit ? line.itemId : (num($("#seFilterItem").val()) || null);
        fill($("#seItem"), master.item, itemId, true);
        fillForItem(isEdit ? line.categoryId : null, isEdit ? line.makeId : null, isEdit ? line.capacityId : null);
        fillForMake(isEdit ? line.descriptionId : null);
        fillForDescription(isEdit ? line.codeId : null);
        $("#seQty").val(isEdit ? line.quantity : 1);
        $("#seInstallDate").val(isEdit ? isoDate(line.installDate) : "");
        $("#seRemarks").val(isEdit ? (line.remarks || "") : "");
        $("#seActive").prop("checked", isEdit ? !!line.isActive : true);
        var values = [];
        (serials || []).forEach(function (s) { if (s.unitNo >= 1) values[s.unitNo - 1] = s.serialNo || ""; });
        renderSerials(values);
        ui.openModal("siteEquipmentModal");
    }

    function openEdit(id) {
        var line = byId(lines, id);
        if (!line) return;
        ajax.getJson("Master/SiteEquipmentSerials?id=" + id)
            .done(function (serials) { openModal(line, serials || []); })
            .fail(function () { msg("Failed to load serial numbers.", false); });
    }

    // Builds the save body from the modal; returns { error } when invalid.
    function readModal() {
        var body = {
            id: num($("#seId").val()),
            siteId: site.id,
            itemId: num($("#seItem").val()),
            categoryId: num($("#seCategory").val()) || null,
            makeId: num($("#seMake").val()),
            capacityId: num($("#seCapacity").val()) || null,
            descriptionId: num($("#seDescription").val()),
            codeId: num($("#seCode").val()) || null,
            quantity: num($("#seQty").val()),
            installDate: $("#seInstallDate").val() || null,
            remarks: $.trim($("#seRemarks").val()) || null,
            isActive: $("#seActive").is(":checked"),
            serials: serialValues()
        };
        if (!body.itemId) return { error: "Please select an Item." };
        if (!body.makeId) return { error: "Please select a Make." };
        if (!body.descriptionId) return { error: "Please select a Description." };
        if (body.quantity < 1 || body.quantity > MAX_QTY) return { error: "Quantity must be between 1 and " + MAX_QTY + "." };
        if (body.serials.length !== body.quantity) {
            renderSerials(body.serials);          // quantity typed but not yet applied
            body.serials = serialValues();
        }
        var seen = {}, dup = null;
        body.serials.forEach(function (s) { var k = s.toLowerCase(); if (s && seen[k]) dup = dup || s; seen[k] = true; });
        if (dup) return { error: "Serial no. " + dup + " is entered more than once." };
        return { body: body };
    }

    function onSave() {
        var r = readModal();
        if (r.error) { msg(r.error, false); return; }
        ui.confirm({ title: "Save equipment", text: "Save this equipment for " + site.label + "?", okText: "Save" }).done(function () {
            ajax.postJson("Master/SaveSiteEquipment", r.body).done(function (res) {
                if (res && res.success) {
                    ui.closeModal("siteEquipmentModal");
                    msg("Equipment saved.", true);
                    if (res.warning) ui.warning(res.warning);
                    loadLines();
                } else {
                    msg((res && res.message) || "Save failed.", false);
                }
            }).fail(function () { msg("Save failed.", false); });
        });
    }

    function onStatus(id) {
        var line = byId(lines, id);
        if (!line) return;
        var restore = !line.isActive;
        ui.confirm({
            title: restore ? "Restore equipment" : "Remove from site",
            text: (restore ? "Restore " : "Remove ") + line.quantity + " x " + line.descriptionName + (restore ? " to " : " from ") + site.label + "?",
            okText: restore ? "Restore" : "Remove",
            danger: !restore
        }).done(function () {
            ajax.postJson("Master/SetSiteEquipmentStatus", { id: id, isActive: restore }).done(function (res) {
                if (res && res.success) { msg(restore ? "Equipment restored." : "Equipment removed from site.", true); loadLines(); }
                else msg((res && res.message) || "Update failed.", false);
            }).fail(function () { msg("Update failed.", false); });
        });
    }

    function applyPaste() {
        var pasted = $("#pasteSerialsText").val().split(/\r?\n/).map(function (s) { return $.trim(s); }).filter(Boolean);
        var values = serialValues();
        if (pasted.length > values.length) {
            if (pasted.length > MAX_QTY) { msg("At most " + MAX_QTY + " serial numbers.", false); return; }
            $("#seQty").val(pasted.length);       // more serials than units: grow the quantity to fit
        }
        pasted.forEach(function (s, i) { values[i] = s; });
        renderSerials(values);
        ui.closeModal("pasteSerialsModal");
    }

    // ---------------- wiring ----------------

    $(document)
        .on("click", "[data-close]", function () { ui.closeModal($(this).closest(".mstr-modal")); })
        .on("click", "#siteEquipmentTable [data-edit]", function () { openEdit(num($(this).attr("data-edit"))); })
        .on("click", "#siteEquipmentTable [data-status]", function () { onStatus(num($(this).attr("data-status"))); });
    $(".mstr-modal").on("click", function (e) { if (e.target === this) ui.closeModal(this); });

    // Used by the Site Management "Site Equipment" tab: show the equipment of an already chosen site.
    window.SiteEquipmentPanel = {
        setSite: function (id, label) {
            site = { id: num(id), label: label || "" };
            $("#seFilterSearch").val("");
            loadLines();
        }
    };

    $(function () {
        // Standalone page only (it has its own site search panel + Search button).
        if ($("#seSearch").length && window.SiteFilter && window.SiteFilter.init) {
            window.SiteFilter.init({
                locationSelect: "ssfLocation",
                siteIdInput: "ssfSiteId",
                siteIdList: "ssfSiteIdList",
                siteNameInput: "ssfSiteName",
                siteNameList: "ssfSiteNameList",
                backendIdInput: "ssfSiteBackendId"
            });
        }
        $("#seSearch").on("click", search);
        $("#seFilterItem, #seFilterStatus").on("change", renderRows);
        $("#seFilterSearch").on("input", renderRows);
        $("#btnAddSiteEquipment").on("click", function () { if (site) openModal(null, []); });
        $("#seItem").on("change", function () { fillForItem(); fillForMake(); fillForDescription(); renderSerials(serialValues()); });
        $("#seMake").on("change", function () { fillForMake(); fillForDescription(); });
        $("#seDescription").on("change", function () { fillForDescription(); });
        $("#seQty").on("change", onQtyChange);
        $("#seSerialRows").on("input", "input", updateSerialCount);
        $("#btnPasteSerials").on("click", function () { $("#pasteSerialsText").val(""); ui.openModal("pasteSerialsModal"); });
        $("#btnPasteSerialsApply").on("click", applyPaste);
        $("#seSave").on("click", onSave);
        loadMasters();
    });
})(window.jQuery, window.App);
