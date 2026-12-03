// Location Master: list locations + create/edit.
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    function loadLocations() {
        ajax.getJson("Master/Locations").done(function (locations) {
            var $tb = $("#locationTable tbody").empty();
            if (!locations || !locations.length) {
                $tb.html('<tr><td colspan="5" class="mstr-loading">No locations found.</td></tr>');
                return;
            }
            locations.forEach(function (l) {
                $tb.append(
                    "<tr>" +
                    "<td>" + l.id + "</td>" +
                    "<td>" + esc(l.name) + "</td>" +
                    "<td>" + l.stateId + "</td>" +
                    "<td>" + (l.isActive ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Inactive</span>') + "</td>" +
                    '<td class="ta-right">' +
                        '<button class="mstr-iconbtn" title="Edit" data-edit="' + l.id + '"><i class="fa-solid fa-pen"></i></button>' +
                    "</td>" +
                    "</tr>");
            });
        }).fail(function () { msg("Failed to load locations.", false); });
    }

    function openLocation(location) {
        var isEdit = !!location;
        $("#locationModalTitle").text(isEdit ? "Edit Location" : "Add Location");
        $("#lId").val(isEdit ? location.id : "");
        $("#lName").val(isEdit ? location.name : "");
        $("#lStateId").val(isEdit ? location.stateId : 1);
        $("#lActiveWrap").css("display", isEdit ? "inline-flex" : "none");
        $("#lActive").prop("checked", isEdit ? !!location.isActive : true);
        ui.openModal("locationModal");
    }
    function initLocation() {
        $("#btnAddLocation").on("click", function () { openLocation(null); });
        $("#lSave").on("click", function () {
            var id = $("#lId").val();
            var name = $.trim($("#lName").val());
            var stateId = Number($("#lStateId").val());
            if (!name) { msg("Location name is required.", false); return; }
            if (!stateId || stateId < 1) { msg("A valid state id is required.", false); return; }
            var done = function (res) {
                if (res.success) { ui.closeModal("locationModal"); msg("Location saved.", true); loadLocations(); }
                else msg(res.message || "Save failed.", false);
            };
            var fail = function () { msg("Save failed.", false); };
            ui.confirm({ title: "Save location", text: "Save this location?", okText: "Save" }).done(function () {
                if (id) {
                    ajax.postJson("Master/UpdateLocation", { id: Number(id), name: name, stateId: stateId, isActive: $("#lActive").is(":checked") }).done(done).fail(fail);
                } else {
                    ajax.postJson("Master/CreateLocation", { name: name, stateId: stateId }).done(done).fail(fail);
                }
            });
        });
    }
    function openEdit(locationId) {
        ajax.getJson("Master/Locations").done(function (locations) {
            var l = (locations || []).filter(function (x) { return x.id === locationId; })[0];
            if (l) openLocation(l);
        });
    }

    $(document)
        .on("click", "[data-close]", function () { ui.closeModal($(this).closest(".mstr-modal")); })
        .on("click", "[data-edit]", function () { openEdit(Number($(this).attr("data-edit"))); });
    $(".mstr-modal").on("click", function (e) { if (e.target === this) ui.closeModal(this); });

    $(function () { initLocation(); loadLocations(); });
})(window.jQuery, window.App);
