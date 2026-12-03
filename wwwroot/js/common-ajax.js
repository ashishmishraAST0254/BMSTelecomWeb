// Common AJAX helpers (jQuery) shared by all screens for code reuse.
// Usage:
//   App.ajax.getJson("Master/Users").done(function (data) { ... });
//   App.ajax.postJson("Master/CreateUser", { username: "x" }).done(function (res) { ... });
// The antiforgery token (from @Html.AntiForgeryToken()) is attached automatically on
// unsafe verbs via the configured header. RootUrl (from _Layout) prefixes relative URLs.
(function (window, $) {
    "use strict";

    var App = window.App || (window.App = {});

    function root() {
        return (typeof window.RootUrl === "string" && window.RootUrl) ? window.RootUrl : "/";
    }
    function token() {
        return $('input[name="__RequestVerificationToken"]').val() || "";
    }
    // Absolute (http...) or app-root-relative ("/x") URLs are used as-is; otherwise the
    // RootUrl is prefixed so "Master/Users" resolves correctly under any base path.
    function url(u) {
        if (/^https?:\/\//i.test(u) || u.charAt(0) === "/") return u;
        return root() + u;
    }

    var ajax = {
        /** GET JSON. Returns the jqXHR (thenable: .done/.fail or await). */
        getJson: function (relativeUrl) {
            return $.ajax({
                url: url(relativeUrl),
                type: "GET",
                dataType: "json"
            });
        },

        /** POST JSON body with the antiforgery header attached. Returns the jqXHR. */
        postJson: function (relativeUrl, body) {
            return $.ajax({
                url: url(relativeUrl),
                type: "POST",
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                headers: { "RequestVerificationToken": token() },
                data: JSON.stringify(body || {})
            });
        },

        /** Generic send for other verbs (PUT/DELETE) if needed later. */
        sendJson: function (method, relativeUrl, body) {
            return $.ajax({
                url: url(relativeUrl),
                type: method,
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                headers: { "RequestVerificationToken": token() },
                data: body == null ? undefined : JSON.stringify(body)
            });
        }
    };

    // Shared UI helpers backed by SweetAlert2 (loaded in _Layout). All dialogs/toasts go
    // through this facade so a future library swap only touches this file.
    var hasSwal = (typeof window.Swal !== "undefined");

    // Brand palette for the dialog buttons.
    var BRAND = "#1f9d55", DANGER = "#c0392b";

    var ui = {
        /** HTML-encode a string for safe insertion into markup. */
        esc: function (s) {
            return $("<div>").text(s == null ? "" : s).html();
        },

        /** Open/close the page's own form modals (not SweetAlert) by id/element. */
        openModal: function (id) { $("#" + id).addClass("open"); },
        closeModal: function (elOrId) {
            if (typeof elOrId === "string") $("#" + elOrId).removeClass("open");
            else $(elOrId).removeClass("open");
        },

        /**
         * Confirmation dialog. Returns a jQuery promise that resolves on confirm and
         * rejects on cancel. Usage:
         *   App.ui.confirm("Save changes?").done(function () { ...proceed... });
         * Options: { title, text, okText, cancelText, danger, icon }.
         */
        confirm: function (textOrOptions) {
            var o = (typeof textOrOptions === "string") ? { text: textOrOptions } : (textOrOptions || {});
            var dfd = $.Deferred();

            if (!hasSwal) {
                // Fallback to the native confirm if SweetAlert2 isn't loaded.
                if (window.confirm(o.text || "Are you sure?")) dfd.resolve(); else dfd.reject();
                return dfd.promise();
            }

            window.Swal.fire({
                title: o.title || "Please confirm",
                text: o.text || "Are you sure you want to continue?",
                icon: o.icon || (o.danger ? "warning" : "question"),
                showCancelButton: true,
                confirmButtonText: o.okText || "Confirm",
                cancelButtonText: o.cancelText || "Cancel",
                confirmButtonColor: o.danger ? DANGER : BRAND,
                cancelButtonColor: "#8795a0",
                reverseButtons: true,
                focusConfirm: true
            }).then(function (result) {
                if (result && result.isConfirmed) dfd.resolve(); else dfd.reject();
            });
            return dfd.promise();
        },

        /** Simple modal alert. Returns a promise that resolves when dismissed. */
        alert: function (textOrOptions) {
            var o = (typeof textOrOptions === "string") ? { text: textOrOptions } : (textOrOptions || {});
            if (!hasSwal) { window.alert(o.text || ""); return $.Deferred().resolve().promise(); }
            var dfd = $.Deferred();
            window.Swal.fire({
                title: o.title || "",
                text: o.text || "",
                icon: o.icon || "info",
                confirmButtonText: o.okText || "OK",
                confirmButtonColor: BRAND
            }).then(function () { dfd.resolve(); });
            return dfd.promise();
        },

        /** Success toast (top-right, auto-dismiss). */
        success: function (text, title) { return toast("success", title || "Success", text); },
        /** Error toast. */
        error: function (text, title) { return toast("error", title || "Error", text); },
        /** Warning toast. */
        warning: function (text, title) { return toast("warning", title || "Warning", text); },
        /** Info toast. */
        info: function (text, title) { return toast("info", title || "", text); },

        /** Low-level toast: App.ui.toast("success"|"error"|..., text, title). */
        toast: function (icon, text, title) { return toast(icon, title || "", text); },

        /**
         * Backward-compatible shim for the old banner API:
         *   App.ui.message(containerId, text, ok)  ->  success/error toast.
         * (containerId is ignored now; kept so existing callers don't break.)
         */
        message: function (containerId, text, ok) { return toast(ok ? "success" : "error", "", text); }
    };

    // Internal: fire a SweetAlert2 toast (falls back to a tiny log if Swal is absent).
    function toast(icon, title, text) {
        if (!hasSwal) { return $.Deferred().resolve().promise(); }
        return window.Swal.fire({
            toast: true,
            position: "top-end",
            icon: icon,
            title: title || "",
            text: text || "",
            showConfirmButton: false,
            timer: 3000,
            timerProgressBar: true
        });
    }

    App.ajax = ajax;
    App.ui = ui;
})(window, window.jQuery);
