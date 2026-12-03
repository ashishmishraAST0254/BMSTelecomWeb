// User Master screen: list users and manage create / edit / reset-password / roles.
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js for reuse.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    // ---- country codes (5 defaults; change/extend as needed) ----
    var COUNTRY_CODES = [
        { code: "+91", label: "+91 India" },
        { code: "+1",  label: "+1 USA/Canada" },
        { code: "+44", label: "+44 UK" },
        { code: "+971", label: "+971 UAE" },
        { code: "+61", label: "+61 Australia" }
    ];

    // Pick a sensible default code from the browser's locale/timezone (fallback +91).
    function defaultCode() {
        // Timezone is the most reliable signal of physical location (browser language is
        // frequently left at an English/UK default, so it must NOT win over timezone).
        var tz = "";
        try { tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || "").toLowerCase(); } catch (e) { }

        if (tz.indexOf("kolkata") !== -1 || tz.indexOf("calcutta") !== -1) return "+91";
        if (tz.indexOf("dubai") !== -1) return "+971";
        if (tz.indexOf("australia") !== -1) return "+61";
        if (tz.indexOf("london") !== -1) return "+44";
        if (tz.indexOf("america") !== -1 || tz.indexOf("us/") !== -1) return "+1";

        // Next, try an explicit region from Intl locale (e.g. "en-IN" -> region "IN").
        var region = "";
        try {
            var loc = new Intl.Locale(navigator.language || "");
            region = (loc && loc.region ? loc.region : "").toUpperCase();
        } catch (e) {
            var raw = (navigator.language || "").toUpperCase();
            if (raw.indexOf("-") !== -1) region = raw.split("-").pop();
        }
        var map = { IN: "+91", US: "+1", CA: "+1", GB: "+44", UK: "+44", AE: "+971", AU: "+61" };
        if (map[region]) return map[region];

        // Default for this portal.
        return "+91";
    }

    // Fill a <select> with the codes and select `selected` (or the region default).
    function fillCodes($sel, selected) {
        $sel.empty();
        COUNTRY_CODES.forEach(function (c) {
            $sel.append('<option value="' + c.code + '">' + esc(c.label) + "</option>");
        });
        var pick = selected || defaultCode();
        // If the stored code isn't in the list, add it so edit keeps the value.
        if (selected && !COUNTRY_CODES.some(function (c) { return c.code === selected; })) {
            $sel.append('<option value="' + esc(selected) + '">' + esc(selected) + "</option>");
        }
        $sel.val(pick);
    }

    // ---- list ----
    function loadUsers() {
        ajax.getJson("Master/Users").done(function (users) {
            var $tb = $("#userTable tbody").empty();
            if (!users || !users.length) {
                $tb.html('<tr><td colspan="8" class="mstr-loading">No users found.</td></tr>');
                return;
            }
            users.forEach(function (u) {
                var created = u.createdUtc ? new Date(u.createdUtc).toLocaleDateString() : "";
                var roles = (u.roles || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean)
                    .map(function (x) { return '<span class="mstr-chip">' + esc(x) + "</span>"; }).join(" ") || '<span class="mstr-chip">—</span>';
                var contact = (u.contactNo ? (esc((u.countryCode || "") + " " + u.contactNo).trim()) : "—");
                $tb.append(
                    "<tr>" +
                    "<td>" + u.userId + "</td>" +
                    "<td>" + esc(u.username) + "</td>" +
                    "<td>" + esc(u.displayName) + "</td>" +
                    "<td>" + (u.email ? esc(u.email) : "—") + "</td>" +
                    "<td>" + contact + "</td>" +
                    '<td><div class="mstr-rolechips">' + roles + "</div></td>" +
                    "<td>" + (u.isActive ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Inactive</span>') + "</td>" +
                    '<td class="ta-right">' +
                        '<button class="mstr-iconbtn" title="Edit" data-edit="' + u.userId + '"><i class="fa-solid fa-pen"></i></button>' +
                        '<button class="mstr-iconbtn" title="Assign access" data-access="' + u.userId + '" data-name="' + esc(u.username) + '"><i class="fa-solid fa-user-tag"></i></button>' +
                    "</td>" +
                    "</tr>");
            });
        }).fail(function () { msg("Failed to load users.", false); });
    }

    // ---- create ----
    function initCreate() {
        $("#btnAddUser").on("click", function () {
            $("#cuUsername, #cuDisplay, #cuEmail, #cuContact").val("");
            fillCodes($("#cuCode"), null);   // region default
            $("#cuResult").hide();
            $("#cuSave").prop("disabled", false);
            ui.openModal("createModal");
        });
        $("#cuSave").on("click", function () {
            var username = $.trim($("#cuUsername").val());
            var display = $.trim($("#cuDisplay").val());
            if (!username || !display) { msg("Username and display name are required.", false); return; }
            var payload = {
                username: username,
                displayName: display,
                email: $.trim($("#cuEmail").val()),
                countryCode: $("#cuCode").val(),
                contactNo: $.trim($("#cuContact").val())
            };
            ui.confirm({ title: "Create user", text: "Create user \"" + username + "\"? A password will be generated.", okText: "Create" })
                .done(function () {
                    ajax.postJson("Master/CreateUser", payload).done(function (res) {
                        if (res.success) {
                            $("#cuResult").show().html("User created. Password (shown once): <code>" + esc(res.generatedPassword) + "</code>");
                            $("#cuSave").prop("disabled", true);
                            loadUsers();
                        } else { msg(res.message || "Create failed.", false); }
                    }).fail(function () { msg("Create failed.", false); });
                });
        });
    }

    // ---- edit + reset password ----
    function initEdit() {
        $("#euSave").on("click", function () {
            var id = Number($("#euId").val());
            var display = $.trim($("#euDisplay").val());
            if (!display) { msg("Display name is required.", false); return; }
            var payload = {
                userId: id,
                displayName: display,
                email: $.trim($("#euEmail").val()),
                countryCode: $("#euCode").val(),
                contactNo: $.trim($("#euContact").val()),
                isActive: $("#euActive").is(":checked")
            };
            ui.confirm({ title: "Save changes", text: "Save changes to this user?", okText: "Save" })
                .done(function () {
                    ajax.postJson("Master/UpdateUser", payload)
                        .done(function (res) {
                            if (res.success) { ui.closeModal("editModal"); msg("User updated.", true); loadUsers(); }
                            else msg(res.message || "Update failed.", false);
                        }).fail(function () { msg("Update failed.", false); });
                });
        });
        $("#euReset").on("click", function () {
            var id = Number($("#euId").val());
            ui.confirm({ title: "Reset password", text: "Reset this user's password? A new one will be generated.", okText: "Reset", danger: true })
                .done(function () {
                    ajax.postJson("Master/ResetPassword", { id: id }).done(function (res) {
                        if (res.success) {
                            $("#euResetPw").show().html("New password (shown once): <code>" + esc(res.generatedPassword) + "</code>");
                        } else msg(res.message || "Reset failed.", false);
                    }).fail(function () { msg("Reset failed.", false); });
                });
        });
    }
    function openEdit(userId) {
        ajax.getJson("Master/Users").done(function (users) {
            var u = (users || []).filter(function (x) { return x.userId === userId; })[0];
            if (!u) return;
            $("#euId").val(u.userId);
            $("#euUsername").val(u.username);
            $("#euDisplay").val(u.displayName);
            $("#euEmail").val(u.email || "");
            $("#euContact").val(u.contactNo || "");
            fillCodes($("#euCode"), u.countryCode || null);
            $("#euActive").prop("checked", !!u.isActive);
            $("#euResetPw").hide();
            ui.openModal("editModal");
        });
    }

    // ---- combined access assignment (roles + clients) ----
    function fillChecklist($list, items, assigned, labelFn, descFn) {
        $list.empty();
        if (!items.length) { $list.html('<div class="mstr-rolesub">None available.</div>'); return; }
        items.forEach(function (it) {
            var checked = assigned.indexOf(it.id) !== -1 ? "checked" : "";
            var desc = descFn ? descFn(it) : "";
            $list.append('<label><input type="checkbox" value="' + it.id + '" ' + checked + " /> " +
                esc(labelFn(it)) + (desc ? '<span class="r-desc">' + esc(desc) + "</span>" : "") + "</label>");
        });
    }
    function openAccess(userId, username) {
        $("#amUserName").text("User: " + username);
        $("#amSave").attr("data-user", userId);
        $("#amRoles").html("Loading…");
        $("#amClients").html("Loading…");
        $.when(
            ajax.getJson("Master/RolesLookup"),
            ajax.getJson("Master/UserRoles?userId=" + userId),
            ajax.getJson("Master/ClientsLookup"),
            ajax.getJson("Master/UserClients?userId=" + userId)
        ).done(function (rolesRes, userRolesRes, clientsRes, userClientsRes) {
            fillChecklist($("#amRoles"), rolesRes[0] || [], userRolesRes[0] || [],
                function (r) { return r.name; }, function (r) { return r.description || ""; });
            fillChecklist($("#amClients"), clientsRes[0] || [], userClientsRes[0] || [],
                function (c) { return c.name; }, null);
            ui.openModal("accessModal");
        }).fail(function () { msg("Failed to load access data.", false); });
    }
    function initAccess() {
        $("#amSave").on("click", function () {
            var userId = Number($(this).attr("data-user"));
            var roleIds = $("#amRoles input:checked").map(function () { return Number(this.value); }).get();
            var clientIds = $("#amClients input:checked").map(function () { return Number(this.value); }).get();
            ui.confirm({ title: "Save access", text: "Update the roles and clients assigned to this user?", okText: "Save" })
                .done(function () {
                    ajax.postJson("Master/SaveUserAccess", { userId: userId, roleIds: roleIds, clientIds: clientIds }).done(function (res) {
                        if (res.success) { ui.closeModal("accessModal"); msg("Access updated.", true); loadUsers(); }
                        else msg(res.message || "Failed to update access.", false);
                    }).fail(function () { msg("Failed to update access.", false); });
                });
        });
    }

    // ---- wiring ----
    $(document)
        .on("click", "[data-close]", function () { ui.closeModal($(this).closest(".mstr-modal")); })
        .on("click", "[data-edit]", function () { openEdit(Number($(this).attr("data-edit"))); })
        .on("click", "[data-access]", function () { openAccess(Number($(this).attr("data-access")), $(this).attr("data-name")); });
    $(".mstr-modal").on("click", function (e) { if (e.target === this) ui.closeModal(this); });

    $(function () { initCreate(); initEdit(); initAccess(); loadUsers(); });
})(window.jQuery, window.App);
