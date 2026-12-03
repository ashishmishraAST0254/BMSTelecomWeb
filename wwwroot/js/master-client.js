// Customer Management (Client Master): list clients + create/edit.
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    function loadClients() {
        ajax.getJson("Master/Clients").done(function (clients) {
            var $tb = $("#clientTable tbody").empty();
            if (!clients || !clients.length) {
                $tb.html('<tr><td colspan="5" class="mstr-loading">No clients found.</td></tr>');
                return;
            }
            clients.forEach(function (c) {
                $tb.append(
                    "<tr>" +
                    "<td>" + c.id + "</td>" +
                    "<td>" + esc(c.name) + "</td>" +
                    "<td>" + c.userCount + "</td>" +
                    "<td>" + (c.isActive ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Inactive</span>') + "</td>" +
                    '<td class="ta-right">' +
                        '<button class="mstr-iconbtn" title="Edit" data-edit="' + c.id + '"><i class="fa-solid fa-pen"></i></button>' +
                    "</td>" +
                    "</tr>");
            });
        }).fail(function () { msg("Failed to load clients.", false); });
    }

    function openClient(client) {
        var isEdit = !!client;
        $("#clientModalTitle").text(isEdit ? "Edit Client" : "Add Client");
        $("#cId").val(isEdit ? client.id : "");
        $("#cName").val(isEdit ? client.name : "");
        $("#cActiveWrap").css("display", isEdit ? "inline-flex" : "none");
        $("#cActive").prop("checked", isEdit ? !!client.isActive : true);
        ui.openModal("clientModal");
    }
    function initClient() {
        $("#btnAddClient").on("click", function () { openClient(null); });
        $("#cSave").on("click", function () {
            var id = $("#cId").val();
            var name = $.trim($("#cName").val());
            if (!name) { msg("Client name is required.", false); return; }
            var done = function (res) {
                if (res.success) { ui.closeModal("clientModal"); msg("Client saved.", true); loadClients(); }
                else msg(res.message || "Save failed.", false);
            };
            var fail = function () { msg("Save failed.", false); };
            ui.confirm({ title: "Save client", text: "Save this client?", okText: "Save" }).done(function () {
                if (id) {
                    ajax.postJson("Master/UpdateClient", { id: Number(id), name: name, isActive: $("#cActive").is(":checked") }).done(done).fail(fail);
                } else {
                    ajax.postJson("Master/CreateClient", { name: name }).done(done).fail(fail);
                }
            });
        });
    }
    function openEdit(clientId) {
        ajax.getJson("Master/Clients").done(function (clients) {
            var c = (clients || []).filter(function (x) { return x.id === clientId; })[0];
            if (c) openClient(c);
        });
    }

    $(document)
        .on("click", "[data-close]", function () { ui.closeModal($(this).closest(".mstr-modal")); })
        .on("click", "[data-edit]", function () { openEdit(Number($(this).attr("data-edit"))); });
    $(".mstr-modal").on("click", function (e) { if (e.target === this) ui.closeModal(this); });

    $(function () { initClient(); loadClients(); });
})(window.jQuery, window.App);
