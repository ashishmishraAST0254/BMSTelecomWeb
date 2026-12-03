using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.WebUtilities;

namespace TelecomWebCore.Services;

/// <summary>
/// Cookie-authentication settings for the portal, including the idle (inactivity) timeout.
/// Kept out of Program.cs so the exact same configuration can be exercised by tests.
/// </summary>
public static class AuthCookieSetup
{
    public const string CookieName = "TelecomWebCore.Auth";

    public static void Configure(CookieAuthenticationOptions options, SessionTimeoutOptions sessionTimeout)
    {
        options.LoginPath = "/Account/Login";
        options.LogoutPath = "/Account/Logout";
        options.AccessDeniedPath = "/Account/Login";
        options.ExpireTimeSpan = TimeSpan.FromMinutes(sessionTimeout.IdleTimeoutMinutes);
        options.SlidingExpiration = true;
        options.Cookie.Name = CookieName;
        options.Cookie.HttpOnly = true;

        options.Events = new CookieAuthenticationEvents
        {
            // Sliding expiration alone only renews after HALF the period has passed, which would
            // log a user out after as little as ~10 idle minutes. Renewing on EVERY authenticated
            // request makes the rule exact: logged out only after the full idle period.
            OnValidatePrincipal = context =>
            {
                context.ShouldRenew = true;
                return Task.CompletedTask;
            },

            // AJAX/fetch calls get a 401 (the page script then sends the user to the login page)
            // instead of the login page's HTML. Page navigations are redirected as usual; when
            // an auth cookie was present (i.e. the session expired) the login page is told so.
            OnRedirectToLogin = context =>
            {
                if (IsAjaxRequest(context.Request))
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return Task.CompletedTask;
                }

                var redirectUri = context.RedirectUri;
                if (context.Request.Cookies.ContainsKey(CookieName))
                    redirectUri = QueryHelpers.AddQueryString(redirectUri, "expired", "true");

                context.Response.Redirect(redirectUri);
                return Task.CompletedTask;
            }
        };
    }

    /// <summary>True for AJAX (X-Requested-With) and fetch/JSON callers, which can't follow a login redirect.</summary>
    public static bool IsAjaxRequest(HttpRequest request)
    {
        if (string.Equals(request.Headers["X-Requested-With"], "XMLHttpRequest", StringComparison.OrdinalIgnoreCase))
            return true;

        var accept = request.Headers.Accept.ToString();
        return accept.Contains("application/json", StringComparison.OrdinalIgnoreCase)
            && !accept.Contains("text/html", StringComparison.OrdinalIgnoreCase);
    }
}
