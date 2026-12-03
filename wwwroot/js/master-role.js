// Role Master screen: list roles and manage create / edit / menu assignment.
// Uses the shared App.ajax (jQuery) + App.ui helpers from common-ajax.js for reuse.
(function ($, App) {
    "use strict";
    var ajax = App.ajax, ui = App.ui;
    var esc = ui.esc;
    function msg(text, ok) { if (ok) ui.success(text); else ui.error(text); }

    // ---- list ----
    function loadRoles() {
        ajax.getJson("Master/Roles").done(function (roles) {
            var $tb = $("#roleTable tbody").empty();
            if (!roles || !roles.length) {
                $tb.html('<tr><td colspan="7" class="mstr-loading">No roles found.</td></tr>');
                return;
            }
            roles.forEach(function (r) {
                $tb.append(
                    "<tr>" +
                    "<td>" + r.id + "</td>" +
                    "<td>" + esc(r.name) + "</td>" +
                    "<td>" + esc(r.description || "") + "</td>" +
                    "<td>" + r.userCount + "</td>" +
                    "<td>" + r.menuCount + "</td>" +
                    "<td>" + (r.isActive ? '<span class="mstr-badge on">Active</span>' : '<span class="mstr-badge off">Inactive</span>') + "</td>" +
                    '<td class="ta-right">' +
                        '<button class="mstr-iconbtn" title="Edit" data-edit="' + r.id + '"><i class="fa-solid fa-pen"></i></button>' +
                        '<button class="mstr-iconbtn" title="Assign menus" data-menus="' + r.id + '" data-name="' + esc(r.name) + '"><i class="fa-solid fa-list-check"></i></button>' +
                    "</td>" +
                    "</tr>");
            });
        }).fail(function () { msg("Failed to load roles.", false); });
    }

    // ---- create / edit role ----
    function openRole(role) {
        var isEdit = !!role;
        $("#roleModalTitle").text(isEdit ? "Edit Role" : "Add Role");
        $("#rId").val(isEdit ? role.id : "");
        $("#rName").val(isEdit ? role.name : "");
        $("#rDesc").val(isEdit ? (role.description || "") : "");
        $("#rActiveWrap").css("display", isEdit ? "inline-flex" : "none");
        $("#rActive").prop("checked", isEdit ? !!role.isActive : true);
        ui.openModal("roleModal");
    }
    function initRole() {
        $("#btnAddRole").on("click", function () { openRole(null); });
        $("#rSave").on("click", function () {
            var id = $("#rId").val();
            var name = $.trim($("#rName").val());
            var desc = $.trim($("#rDesc").val());
            if (!name) { msg("Role name is required.", false); return; }
            var done = function (res) {
                if (res.success) { ui.closeModal("roleModal"); msg("Role saved.", true); loadRoles(); }
                else msg(res.message || "Save failed.", false);
            };
            var fail = function () { msg("Save failed.", false); };
            ui.confirm({ title: "Save role", text: "Save this role?", okText: "Save" }).done(function () {
                if (id) {
                    ajax.postJson("Master/UpdateRole", { id: Number(id), name: name, description: desc, isActive: $("#rActive").is(":checked") }).done(done).fail(fail);
                } else {
                    ajax.postJson("Master/CreateRole", { name: name, description: desc }).done(done).fail(fail);
                }
            });
        });
    }
    function openEdit(roleId) {
        ajax.getJson("Master/Roles").done(function (roles) {
            var r = (roles || []).filter(function (x) { return x.id === roleId; })[0];
            if (r) openRole(r);
        });
    }

    // ---- menu assignment tree ----
    function buildTree(menus, assigned) {
        var byId = {}, roots = [];
        menus.forEach(function (m) { m._children = []; byId[m.id] = m; });
        menus.forEach(function (m) {
            if (m.parentId && byId[m.parentId]) byId[m.parentId]._children.push(m);
            else roots.push(m);
        });
        var assignedSet = {};
        (assigned || []).forEach(function (id) { assignedSet[id] = true; });

        function nodeHtml(m) {
            var hasKids = m._children.length > 0;
            var checked = assignedSet[m.id] ? "checked" : "";
            var caret = hasKids ? '<span class="mstr-tcaret" data-caret>▾</span>' : '<span class="mstr-tcaret leaf">•</span>';
            var html = '<div class="mstr-tnode">' +
                '<div class="mstr-trow">' + caret +
                    '<label><input type="checkbox" class="mm-chk" value="' + m.id + '" ' + checked + " /> " +
                    '<i class="mstr-ticon ' + esc(m.icon || "fa-regular fa-circle") + '"></i> ' + esc(m.title) + "</label>" +
                "</div>";
            if (hasKids) {
                html += '<div class="mstr-tchildren">';
                m._children.forEach(function (c) { html += nodeHtml(c); });
                html += "</div>";
            }
            return html + "</div>";
        }
        return roots.map(nodeHtml).join("");
    }

    function openMenus(roleId, roleName) {
        $("#mmRoleName").text("Role: " + roleName);
        $("#mmSave").attr("data-role", roleId);
        var $tree = $("#mmTree").html("Loading…");
        $.when(ajax.getJson("Master/AllMenus"), ajax.getJson("Master/RoleMenus?roleId=" + roleId))
            .done(function (menusRes, assignedRes) {
                $tree.html(buildTree(menusRes[0] || [], assignedRes[0] || []));
                ui.openModal("menuModal");
            }).fail(function () { msg("Failed to load menus.", false); });
    }
    function initMenus() {
        var $tree = $("#mmTree");
        // Expand/collapse carets.
        $tree.on("click", "[data-caret]", function () {
            var $kids = $(this).closest(".mstr-tnode").children(".mstr-tchildren");
            if ($kids.length) {
                $kids.toggleClass("collapsed");
                $(this).text($kids.hasClass("collapsed") ? "▸" : "▾");
            }
        });
        // Parent/child checkbox cascade.
        $tree.on("change", ".mm-chk", function () {
            var $node = $(this).closest(".mstr-tnode");
            var checked = this.checked;
            $node.children(".mstr-tchildren").find(".mm-chk").prop("checked", checked);
            if (checked) {
                $node.parents(".mstr-tnode").each(function () {
                    $(this).children(".mstr-trow").find(".mm-chk").prop("checked", true);
                });
            }
        });
        $("#mmExpand").on("click", function () {
            $tree.find(".mstr-tchildren").removeClass("collapsed");
            $tree.find("[data-caret]").text("▾");
        });
        $("#mmSelectAll").on("click", function () { $tree.find(".mm-chk").prop("checked", true); });
        $("#mmClear").on("click", function () { $tree.find(".mm-chk").prop("checked", false); });
        $("#mmSave").on("click", function () {
            var roleId = Number($(this).attr("data-role"));
            var ids = $tree.find(".mm-chk:checked").map(function () { return Number(this.value); }).get();
            ui.confirm({ title: "Save menus", text: "Update the menus assigned to this role?", okText: "Save" })
                .done(function () {
                    ajax.postJson("Master/SaveRoleMenus", { roleId: roleId, menuIds: ids }).done(function (res) {
                        if (res.success) { ui.closeModal("menuModal"); msg("Menus updated.", true); loadRoles(); }
                        else msg(res.message || "Failed to update menus.", false);
                    }).fail(function () { msg("Failed to update menus.", false); });
                });
        });
    }

    // ---- wiring ----
    $(document)
        .on("click", "[data-close]", function () { ui.closeModal($(this).closest(".mstr-modal")); })
        .on("click", "[data-edit]", function () { openEdit(Number($(this).attr("data-edit"))); })
        .on("click", "[data-menus]", function () { openMenus(Number($(this).attr("data-menus")), $(this).attr("data-name")); });
    $(".mstr-modal").on("click", function (e) { if (e.target === this) ui.closeModal(this); });

    $(function () { initRole(); initMenus(); loadRoles(); });
})(window.jQuery, window.App);
