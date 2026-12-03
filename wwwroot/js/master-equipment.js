// Equipment Master: six tabs (Item, Category, Make, Capacity, Description, Code), each with
// a filterable list + create/edit/activate/deactivate.
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    var TYPES = ["item", "category", "make", "capacity", "description", "code"];

    // One definition per tab: columns, which filters apply, name label/placeholder and hint.
    var TABS = {
        item: {
            title: "Item", nameLabel: "Item Name", placeholder: "e.g. Battery", filters: [],
            hint: "Top level. Category, Make and Capacity belong to an Item.",
            head: ["Item"], cells: function () { return []; }
        },
        category: {
            title: "Category", nameLabel: "Category Name", placeholder: "e.g. Lithium", filters: ["item"],
            hint: "Belongs to an Item (e.g. Battery -> Lithium / VRLA).",
            head: ["Category", "Item"], cells: function (r) { return [esc(r.itemName)]; }
        },
        make: {
            title: "Make", nameLabel: "Make Name", placeholder: "e.g. Amara Raja", filters: ["item"],
            hint: "Belongs to an Item (e.g. Battery -> Amara Raja / Exide / HBL).",
            head: ["Make", "Item"], cells: function (r) { return [esc(r.itemName)]; }
        },
        capacity: {
            title: "Capacity", nameLabel: "Display Name", placeholder: "e.g. 100 Ah", filters: ["item"],
            hint: "Belongs to an Item. Value + Unit let the dashboard calculate totals (e.g. 100 Ah x 10 = 1000 Ah).",
            head: ["Capacity", "Value", "Unit", "Item"],
            cells: function (r) { return [num(r.capacityValue), esc(r.unit || ""), esc(r.itemName)]; }
        },
        description: {
            title: "Description", nameLabel: "Description", placeholder: "e.g. 48V 100Ah LFP Module", filters: ["item", "make"],
            hint: "Belongs to a Make (choose Item first, then Make).",
            head: ["Description", "Make", "Item", "Nominal V"],
            cells: function (r) { return [esc(r.makeName), esc(r.itemName), r.nominalVoltage == null ? "" : num(r.nominalVoltage) + " V"]; }
        },
        code: {
            title: "Code", nameLabel: "Code", placeholder: "e.g. AR-LFP-48100", filters: ["item", "make", "description"],
            hint: "Belongs to a Description (choose Item -> Make -> Description).",
            head: ["Code", "Description", "Make", "Item"],
            cells: function (r) { return [esc(r.descriptionName), esc(r.makeName), esc(r.itemName)]; }
        }
    };

    var data = {};          // type -> rows (last loaded)
    var current = "item";

    function num(v) { return v == null ? "" : String(Number(v)); }
    function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0]; }
    function badge(on) { return on ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Inactive</span>'; }

    // ---------------- loading ----------------

    function load(type) {
        return ajax.getJson("Master/EquipmentList?type=" + encodeURIComponent(type)).done(function (rows) {
            data[type] = rows || [];
            $('.em-tab[data-tab="' + type + '"] small').text("(" + data[type].length + ")");
        });
    }

    function loadAll() {
        showLoading();
        var calls = TYPES.map(function (t) { return load(t); });
        $.when.apply($, calls).always(function () {
            if (calls.some(function (c) { return c.state() === "rejected"; })) msg("Failed to load equipment master data.", false);
            renderTab();
        });
    }

    function showLoading() {
        $("#equipmentTable tbody").html('<tr><td colspan="' + (TABS[current].head.length + 3) + '" class="mstr-loading">Loading…</td></tr>');
    }

    // ---------------- filters ----------------

    function options($sel, rows, emptyText, keepValue) {
        var prev = keepValue ? $sel.val() : "";
        $sel.html('<option value="">' + esc(emptyText) + "</option>" + rows.map(function (r) {
            return '<option value="' + r.id + '">' + esc(r.name) + (r.isActive ? "" : " (inactive)") + "</option>";
        }).join(""));
        if (prev && rows.some(function (r) { return String(r.id) === prev; })) $sel.val(prev);
    }

    function refreshFilters(keep) {
        var f = TABS[current].filters;
        options($("#fItem"), data.item || [], "All items", keep);
        var itemId = Number($("#fItem").val()) || 0;
        options($("#fMake"), (data.make || []).filter(function (m) { return !itemId || m.itemId === itemId; }), "All makes", keep);
        var makeId = Number($("#fMake").val()) || 0;
        options($("#fDescription"), (data.description || []).filter(function (d) {
            return (!itemId || d.itemId === itemId) && (!makeId || d.makeId === makeId);
        }), "All descriptions", keep);
        $("#fItem").toggle(f.indexOf("item") >= 0);
        $("#fMake").toggle(f.indexOf("make") >= 0);
        $("#fDescription").toggle(f.indexOf("description") >= 0);
    }

    function filteredRows() {
        var itemId = Number($("#fItem").val()) || 0;
        var makeId = Number($("#fMake").val()) || 0;
        var descId = Number($("#fDescription").val()) || 0;
        var q = $.trim($("#fSearch").val()).toLowerCase();
        var f = TABS[current].filters;
        return (data[current] || []).filter(function (r) {
            if (f.indexOf("item") >= 0 && itemId && r.itemId !== itemId) return false;
            if (f.indexOf("make") >= 0 && makeId && r.makeId !== makeId) return false;
            if (f.indexOf("description") >= 0 && descId && r.descriptionId !== descId) return false;
            return !q || String(r.name || "").toLowerCase().indexOf(q) >= 0;
        });
    }

    // ---------------- rendering ----------------

    function renderTab() {
        var t = TABS[current];
        $(".em-tab").removeClass("active").attr("aria-selected", "false");
        $('.em-tab[data-tab="' + current + '"]').addClass("active").attr("aria-selected", "true");
        $("#btnAddText").text("Add " + t.title);
        $("#emHint").text(t.hint);
        $("#equipmentTable thead").html("<tr><th>#</th>" + t.head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
            '<th>Status</th><th class="ta-right">Actions</th></tr>');
        refreshFilters(true);
        renderRows();
    }

    function renderRows() {
        var t = TABS[current];
        var cols = t.head.length + 3;
        var rows = filteredRows();
        var $tb = $("#equipmentTable tbody").empty();
        if (!rows.length) {
            $tb.html('<tr><td colspan="' + cols + '" class="mstr-loading">No records found.</td></tr>');
            return;
        }
        $tb.html(rows.map(function (r, i) {
            var toggle = r.isActive
                ? '<button class="mstr-iconbtn danger" title="Deactivate" data-toggle="' + r.id + '"><i class="fa-solid fa-ban"></i></button>'
                : '<button class="mstr-iconbtn" title="Activate" data-toggle="' + r.id + '"><i class="fa-solid fa-rotate-left"></i></button>';
            return "<tr><td>" + (i + 1) + "</td><td>" + (current === "code" ? "<b>" + esc(r.name) + "</b>" : esc(r.name)) + "</td>" +
                t.cells(r).map(function (c) { return "<td>" + c + "</td>"; }).join("") +
                "<td>" + badge(r.isActive) + "</td>" +
                '<td class="ta-right"><button class="mstr-iconbtn" title="Edit" data-edit="' + r.id + '"><i class="fa-solid fa-pen"></i></button>' + toggle + "</td></tr>";
        }).join(""));
    }

    // ---------------- modal ----------------

    // Active parents, plus the currently selected one when editing (so an inactive parent is not lost).
    function parentRows(list, keepId, filter) {
        return (list || []).filter(function (x) { return (x.isActive || x.id === keepId) && (!filter || filter(x)); });
    }

    function fillModalMakes(keepId) {
        var itemId = Number($("#eItem").val()) || 0;
        options($("#eMake"), parentRows(data.make, keepId, function (m) { return m.itemId === itemId; }), "-- Select --");
        if (keepId) $("#eMake").val(String(keepId));
    }

    function fillModalDescriptions(keepId) {
        var makeId = Number($("#eMake").val()) || 0;
        options($("#eDescription"), parentRows(data.description, keepId, function (d) { return d.makeId === makeId; }), "-- Select --");
        if (keepId) $("#eDescription").val(String(keepId));
    }

    function openModal(row) {
        var t = TABS[current], isEdit = !!row;
        $("#equipmentModalTitle").text((isEdit ? "Edit " : "Add ") + t.title);
        $("#eNameLabel").text(t.nameLabel);
        $("#eName").attr("placeholder", t.placeholder).val(isEdit ? row.name : "");
        $("#eId").val(isEdit ? row.id : "");
        $("#eActive").prop("checked", isEdit ? !!row.isActive : true);
        $("#eCapValue").val(isEdit && row.capacityValue != null ? num(row.capacityValue) : "");
        $("#eUnit").val(isEdit && row.unit ? row.unit : "Ah");
        if (isEdit && row.unit && !$("#eUnit").val()) {
            $("#eUnit").append('<option value="' + esc(row.unit) + '">' + esc(row.unit) + "</option>").val(row.unit);
        }
        $("#eVolt").val(isEdit && row.nominalVoltage != null ? num(row.nominalVoltage) : "");

        $("#equipmentModal [data-for]").each(function () {
            $(this).toggle(($(this).attr("data-for") || "").split(" ").indexOf(current) >= 0);
        });

        // New rows default to the parent chosen in the filters above the grid.
        var itemId = isEdit ? row.itemId : (Number($("#fItem").val()) || null);
        var makeId = isEdit ? row.makeId : (Number($("#fMake").val()) || null);
        var descId = isEdit ? row.descriptionId : (Number($("#fDescription").val()) || null);
        options($("#eItem"), parentRows(data.item, itemId), "-- Select --");
        if (itemId) $("#eItem").val(String(itemId));
        fillModalMakes(makeId);
        fillModalDescriptions(descId);

        ui.openModal("equipmentModal");
        setTimeout(function () { $("#eName").trigger("focus"); }, 0);
    }

    // Builds the save body from the modal; returns an error string when invalid.
    function readModal() {
        var body = {
            id: Number($("#eId").val()) || 0,
            name: $.trim($("#eName").val()),
            isActive: $("#eActive").is(":checked"),
            parentId: null, capacityValue: null, unit: null, nominalVoltage: null
        };
        if (current === "category" || current === "make" || current === "capacity") body.parentId = Number($("#eItem").val()) || null;
        if (current === "description") body.parentId = Number($("#eMake").val()) || null;
        if (current === "code") body.parentId = Number($("#eDescription").val()) || null;

        if (current !== "item" && !$("#eItem").val()) return { error: "Please select an Item." };
        if ((current === "description" || current === "code") && !$("#eMake").val()) return { error: "Please select a Make." };
        if (current === "code" && !body.parentId) return { error: "Please select a Description." };

        if (current === "capacity") {
            var v = $.trim($("#eCapValue").val());
            if (v !== "" && (isNaN(Number(v)) || Number(v) < 0)) return { error: "Capacity value must be a positive number." };
            body.capacityValue = v === "" ? null : Number(v);
            body.unit = $("#eUnit").val() || null;
            if (!body.name && body.capacityValue != null) body.name = num(body.capacityValue) + (body.unit ? " " + body.unit : "");
        }
        if (current === "description") {
            var nv = $.trim($("#eVolt").val());
            if (nv !== "" && (isNaN(Number(nv)) || Number(nv) < 0)) return { error: "Nominal voltage must be a positive number." };
            body.nominalVoltage = nv === "" ? null : Number(nv);
        }
        if (!body.name) return { error: TABS[current].nameLabel + " is required." };
        return { body: body };
    }

    function save(type, body, okText) {
        return ajax.postJson("Master/SaveEquipment?type=" + encodeURIComponent(type), body).done(function (res) {
            if (res && res.success) {
                ui.closeModal("equipmentModal");
                msg(okText, true);
                loadAll();   // names of parents appear in other tabs, so refresh every list
            } else {
                msg((res && res.message) || "Save failed.", false);
            }
        }).fail(function () { msg("Save failed.", false); });
    }

    function onSave() {
        var r = readModal();
        if (r.error) { msg(r.error, false); return; }
        var title = TABS[current].title;
        ui.confirm({ title: "Save " + title.toLowerCase(), text: "Save this " + title.toLowerCase() + "?", okText: "Save" }).done(function () {
            save(current, r.body, title + " saved.");
        });
    }

    function onToggle(id) {
        var row = byId(data[current], id);
        if (!row) return;
        var title = TABS[current].title, activate = !row.isActive;
        ui.confirm({
            title: (activate ? "Activate " : "Deactivate ") + title.toLowerCase(),
            text: (activate ? "Activate \"" : "Deactivate \"") + row.name + "\"?",
            okText: activate ? "Activate" : "Deactivate",
            danger: !activate
        }).done(function () {
            save(current, {
                id: row.id, name: row.name, isActive: activate, parentId: row.parentId,
                capacityValue: row.capacityValue, unit: row.unit, nominalVoltage: row.nominalVoltage
            }, title + (activate ? " activated." : " deactivated."));
        });
    }

    // ---------------- wiring ----------------

    $(document)
        .on("click", "[data-close]", function () { ui.closeModal($(this).closest(".mstr-modal")); })
        .on("click", "#equipmentTable [data-edit]", function () { var r = byId(data[current], Number($(this).attr("data-edit"))); if (r) openModal(r); })
        .on("click", "#equipmentTable [data-toggle]", function () { onToggle(Number($(this).attr("data-toggle"))); });
    $(".mstr-modal").on("click", function (e) { if (e.target === this) ui.closeModal(this); });

    $(function () {
        $("#emTabs").on("click", ".em-tab", function () {
            current = $(this).attr("data-tab");
            $("#fSearch").val("");
            renderTab();
        });
        $("#fItem").on("change", function () { $("#fMake").val(""); $("#fDescription").val(""); refreshFilters(true); renderRows(); });
        $("#fMake").on("change", function () { $("#fDescription").val(""); refreshFilters(true); renderRows(); });
        $("#fDescription").on("change", renderRows);
        $("#fSearch").on("input", renderRows);
        $("#eItem").on("change", function () { fillModalMakes(null); fillModalDescriptions(null); });
        $("#eMake").on("change", function () { fillModalDescriptions(null); });
        $("#btnAddEquipment").on("click", function () { openModal(null); });
        $("#eSave").on("click", onSave);
        loadAll();
    });
})(window.jQuery, window.App);
