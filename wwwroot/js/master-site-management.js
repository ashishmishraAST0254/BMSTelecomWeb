// Site Management: search sites (shared site search panel + Customer / Status), then Edit or
// New Site opens two tabs: Basic Detail (tblSite) and Site Equipment (window.SiteEquipmentPanel
// from master-site-equipment.js). Back returns to the list (re-searching if something was saved).
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js and
// window.SiteFilter from ~/js/shared/site-filter.js.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    var clients = [];
    var geo = { countries: [], states: [], districts: [] };
    var sites = [];             // last search result
    var lastQuery = null;       // last search query string (re-run after a save)
    var dirty = false;          // a site was saved since the last search
    var current = null;         // site being edited ({ id, label }); id 0 = new site
    var equipmentLoadedFor = 0; // site id currently shown in the Site Equipment tab

    function num(v) { return Number(v) || 0; }
    function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0]; }
    function siteLabel(s) { return s.siteName + " (" + s.customerSiteId + ")"; }
    function showDateTime(v) {
        if (!v) return "";
        var s = String(v);   // "2026-10-27T15:20:07"
        return s.substring(8, 10) + "/" + s.substring(5, 7) + "/" + s.substring(0, 4) + (s.length >= 16 ? " " + s.substring(11, 16) : "");
    }
    function coord(v) { return v == null ? "" : String(v); }

    // ---------------- lookups ----------------

    function loadLookups() {
        var c = ajax.getJson("Master/ClientsLookup").done(function (rows) {
            clients = rows || [];
            $("#smCustomer").html('<option value="">All Customers</option>' + clients.map(function (x) {
                return '<option value="' + x.id + '">' + esc(x.name) + (x.isActive ? "" : " (inactive)") + "</option>";
            }).join(""));
        });
        var g = ajax.getJson("Master/SiteLookups").done(function (res) {
            geo.countries = (res && res.countries) || [];
            geo.states = (res && res.states) || [];
            geo.districts = (res && res.districts) || [];
        });
        return $.when(c, g).fail(function () { msg("Failed to load customers / locations.", false); });
    }

    // Active rows, plus the currently selected one (so an inactive value is not lost on edit).
    function fill($sel, rows, keepId, emptyText) {
        var list = rows.filter(function (r) { return r.isActive || r.id === keepId; });
        $sel.html('<option value="">' + esc(emptyText) + "</option>" + list.map(function (r) {
            return '<option value="' + r.id + '">' + esc(r.name) + (r.isActive ? "" : " (inactive)") + "</option>";
        }).join(""));
        if (keepId && list.some(function (r) { return r.id === keepId; })) $sel.val(String(keepId));
    }
    function fillStates(keepId) {
        var countryId = num($("#sCountry").val());
        fill($("#sState"), geo.states.filter(function (s) { return !countryId || s.parentId === countryId; }), keepId, "-- Select --");
    }
    function fillDistricts(keepId) {
        var stateId = num($("#sState").val());
        fill($("#sDistrict"), geo.districts.filter(function (d) { return stateId && d.parentId === stateId; }), keepId, "-- Select --");
    }

    // ---------------- list ----------------

    function colspan() { return $("#siteTable thead th").length; }
    function gridMessage(text) { $("#siteTable tbody").html('<tr><td colspan="' + colspan() + '" class="mstr-loading">' + esc(text) + "</td></tr>"); }

    function buildQuery() {
        var siteId = num($("#ssfSiteBackendId").val());
        var term = siteId ? "" : ($.trim($("#ssfSiteId").val()) || $.trim($("#ssfSiteName").val()));
        return "siteId=" + siteId +
            "&term=" + encodeURIComponent(term) +
            "&clientId=" + num($("#smCustomer").val()) +
            "&locationId=" + num($("#ssfLocation").val()) +
            "&activeOnly=" + ($("#smStatus").val() === "1" ? "true" : "false");
    }

    function search(query) {
        lastQuery = query || buildQuery();
        dirty = false;
        gridMessage("Loading…");
        $("#smExport").prop("disabled", true);
        return ajax.getJson("Master/SiteList?" + lastQuery).done(function (rows) {
            sites = rows || [];
            renderSites();
        }).fail(function () { sites = []; gridMessage("Failed to load sites."); msg("Failed to load sites.", false); });
    }

    function renderSites() {
        if (!sites.length) { gridMessage("No records found."); return; }
        $("#smExport").prop("disabled", false);
        $("#siteTable tbody").html(sites.map(function (s, i) {
            return "<tr>" +
                "<td>" + (i + 1) + "</td>" +
                '<td><button class="mstr-iconbtn" style="margin-left:0" title="Edit site" data-site="' + s.id + '"><i class="fa-solid fa-pen-to-square"></i></button></td>' +
                "<td><b>" + esc(s.customerSiteId) + "</b></td>" +
                "<td>" + esc(s.siteName) + "</td>" +
                "<td>" + esc(s.clientName || "") + "</td>" +
                '<td class="wrap">' + esc(s.address || "") + "</td>" +
                "<td>" + esc(s.stateName || "") + "</td>" +
                "<td>" + esc(s.districtName || "") + "</td>" +
                "<td>" + esc(coord(s.latitude)) + "</td>" +
                "<td>" + esc(coord(s.longitude)) + "</td>" +
                "<td>" + num(s.equipmentCount) + "</td>" +
                "<td>" + (s.isActive ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Inactive</span>') + "</td>" +
                "</tr>";
        }).join(""));
    }

    // CSV of the current result (opens in Excel).
    function exportCsv() {
        if (!sites.length) return;
        var head = ["Site ID", "Site Name", "Customer", "Address", "Country", "State", "District", "Latitude", "Longitude", "Equipment Lines", "Status", "Created On"];
        var cell = function (v) { var s = v == null ? "" : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        var lines = [head.join(",")].concat(sites.map(function (s) {
            return [s.customerSiteId, s.siteName, s.clientName, s.address, s.countryName, s.stateName, s.districtName,
                coord(s.latitude), coord(s.longitude), num(s.equipmentCount), s.isActive ? "Active" : "Inactive", showDateTime(s.creationDate)].map(cell).join(",");
        }));
        var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "SiteManagement_" + new Date().toISOString().substring(0, 10) + ".csv";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }

    // ---------------- edit view ----------------

    function showTab(tab) {
        $(".sm-tab").removeClass("active").attr("aria-selected", "false");
        $('.sm-tab[data-tab="' + tab + '"]').addClass("active").attr("aria-selected", "true");
        $("#smTabBasic").prop("hidden", tab !== "basic");
        $("#smTabEquipment").prop("hidden", tab !== "equipment");
        if (tab === "equipment" && current && current.id && equipmentLoadedFor !== current.id && window.SiteEquipmentPanel) {
            equipmentLoadedFor = current.id;
            window.SiteEquipmentPanel.setSite(current.id, current.label);
        }
    }

    function setTitle() {
        $("#smEditTitle").html(current.id ? "Editing: <b>" + esc(current.label) + "</b>" : "<b>New Site</b>");
        $('.sm-tab[data-tab="equipment"]').prop("disabled", !current.id)
            .attr("title", current.id ? "" : "Save the Basic Detail first");
    }

    function fillForm(s) {
        $("#sId").val(s ? s.id : "");
        $("#sCustomerSiteId").val(s ? s.customerSiteId : "");
        $("#sSiteName").val(s ? s.siteName : "");
        fill($("#sClient"), clients, s ? s.clientId : null, "-- Select --");
        $("#sActive").val(!s || s.isActive ? "1" : "0");
        fill($("#sCountry"), geo.countries, s ? s.countryId : null, "-- Select --");
        if (!s && geo.countries.filter(function (c) { return c.isActive; }).length === 1) {
            $("#sCountry").val(String(geo.countries.filter(function (c) { return c.isActive; })[0].id));   // only one country: preselect it
        }
        fillStates(s ? s.stateId : null);
        fillDistricts(s ? s.districtId : null);
        $("#sLatitude").val(s ? coord(s.latitude) : "");
        $("#sLongitude").val(s ? coord(s.longitude) : "");
        $("#sAddress").val(s ? (s.address || "") : "");
        $("#sCreatedBy").val(s ? (s.createdByName || (s.createdBy != null ? "User " + s.createdBy : "")) : "");
        $("#sCreatedOn").val(s ? showDateTime(s.creationDate) : "");
        updateMapLink();
    }

    function updateMapLink() {
        var lat = $.trim($("#sLatitude").val()), lng = $.trim($("#sLongitude").val());
        var ok = lat !== "" && lng !== "" && !isNaN(Number(lat)) && !isNaN(Number(lng));
        $("#sMap").prop("hidden", !ok).attr("href", ok ? "https://www.google.com/maps?q=" + encodeURIComponent(lat) + "," + encodeURIComponent(lng) : "#");
    }

    function openEdit(site) {
        current = site ? { id: site.id, label: siteLabel(site) } : { id: 0, label: "" };
        equipmentLoadedFor = 0;
        fillForm(site);
        setTitle();
        $("#smList").prop("hidden", true);
        $("#smEdit").prop("hidden", false);
        showTab("basic");
    }

    function loadAndEdit(id) {
        ajax.getJson("Master/SiteDetail?id=" + id)
            .done(function (s) { if (s && s.id) openEdit(s); else msg("Site not found.", false); })
            .fail(function () { msg("Failed to load the site.", false); });
    }

    function back() {
        $("#smEdit").prop("hidden", true);
        $("#smList").prop("hidden", false);
        current = null;
        if (dirty && lastQuery) search(lastQuery);
    }

    // Builds the save body; returns { error } when invalid.
    function readForm() {
        var lat = $.trim($("#sLatitude").val()), lng = $.trim($("#sLongitude").val());
        var body = {
            id: num($("#sId").val()),
            customerSiteId: $.trim($("#sCustomerSiteId").val()),
            siteName: $.trim($("#sSiteName").val()),
            clientId: num($("#sClient").val()),
            isActive: $("#sActive").val() === "1",
            countryId: num($("#sCountry").val()) || null,
            stateId: num($("#sState").val()) || null,
            districtId: num($("#sDistrict").val()) || null,
            latitude: lat === "" ? null : Number(lat),
            longitude: lng === "" ? null : Number(lng),
            address: $.trim($("#sAddress").val()) || null
        };
        if (!body.customerSiteId) return { error: "Customer Site ID is required." };
        if (!body.siteName) return { error: "Site Name is required." };
        if (!body.clientId) return { error: "Please select a Customer." };
        if (lat !== "" && (isNaN(body.latitude) || body.latitude < -90 || body.latitude > 90)) return { error: "Latitude must be between -90 and 90." };
        if (lng !== "" && (isNaN(body.longitude) || body.longitude < -180 || body.longitude > 180)) return { error: "Longitude must be between -180 and 180." };
        return { body: body };
    }

    function onSave() {
        var r = readForm();
        if (r.error) { msg(r.error, false); return; }
        var isNew = !r.body.id;
        ui.confirm({ title: isNew ? "Create site" : "Save site", text: (isNew ? "Create site " : "Save changes to ") + r.body.siteName + "?", okText: "Save" }).done(function () {
            ajax.postJson("Master/SaveSite", r.body).done(function (res) {
                if (res && res.success) {
                    dirty = true;
                    msg(res.message || "Site saved.", true);
                    loadAndEdit(res.id || r.body.id);      // reload (names, Created By/On) and enable the Site Equipment tab
                } else {
                    msg((res && res.message) || "Save failed.", false);
                }
            }).fail(function () { msg("Save failed.", false); });
        });
    }

    // ---------------- wiring ----------------

    $(function () {
        if (window.SiteFilter && window.SiteFilter.init) {
            window.SiteFilter.init({
                locationSelect: "ssfLocation",
                siteIdInput: "ssfSiteId",
                siteIdList: "ssfSiteIdList",
                siteNameInput: "ssfSiteName",
                siteNameList: "ssfSiteNameList",
                backendIdInput: "ssfSiteBackendId"
            });
        }
        $("#smSearch").on("click", function () { search(); });
        $("#smExport").on("click", exportCsv);
        $("#smNew").on("click", function () { openEdit(null); });
        $("#siteTable").on("click", "[data-site]", function () { loadAndEdit(num($(this).attr("data-site"))); });
        $(".sm-tab").on("click", function () { if (!$(this).prop("disabled")) showTab($(this).attr("data-tab")); });
        $("#smBack").on("click", back);
        $("#sCountry").on("change", function () { fillStates(); fillDistricts(); });
        $("#sState").on("change", function () { fillDistricts(); });
        $("#sLatitude, #sLongitude").on("input", updateMapLink);
        $("#sSave").on("click", onSave);
        loadLookups();
    });
})(window.jQuery, window.App);
