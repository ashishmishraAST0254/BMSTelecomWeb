using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TelecomWebCore.Models;
using TelecomWebCore.Services.DataService;

namespace TelecomWebCore.Controllers;

/// <summary>
/// Login / logout for the Digital Twins portal. Credentials are validated by the
/// TelecomDataService microservice (against the user store); this controller issues the
/// cookie on success.
/// </summary>
public sealed class AccountController : Controller
{
    private readonly IDataServiceClient _dataService;

    public AccountController(IDataServiceClient dataService) => _dataService = dataService;

    [HttpGet]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Login(string? returnUrl = null, bool expired = false)
    {
        // Prevent the browser from caching the login HTML (avoids stale UI after edits).
        Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
        Response.Headers["Pragma"] = "no-cache";

        if (expired)
        {
            // The session timed out from inactivity (the server or the browser said so). Drop any
            // leftover cookie so the "already signed in" shortcut below can't bounce straight back in.
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            ViewData["Info"] = "Your session expired due to inactivity. Please sign in again.";
        }
        else if (User?.Identity?.IsAuthenticated == true)
        {
            // Already signed in -> go straight to the dashboard.
            return RedirectToDashboard();
        }

        ViewData["ReturnUrl"] = returnUrl;
        ViewData["Success"] = TempData["ForgotSuccess"] as string;
        return View(new LoginViewModel());
    }

    /// <summary>
    /// GET /Account/KeepAlive -> 204. The page script calls this while the user is active so a
    /// long stretch of typing/reading (no page requests) doesn't count as idle. Any authenticated
    /// request renews the session; an expired session gets a 401 (see Program.cs).
    /// </summary>
    [HttpGet]
    public IActionResult KeepAlive() => NoContent();

    [HttpPost]
    [AllowAnonymous]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginViewModel model, string? returnUrl = null, CancellationToken ct = default)
    {
        ViewData["ReturnUrl"] = returnUrl;

        if (!ModelState.IsValid)
            return View(model);

        var result = await _dataService.LoginAsync(model.Username, model.Password, ct);
        if (!result.Success)
        {
            model.Error = "Invalid username or password.";
            model.Password = "";
            return View(model);
        }

        // Fetch the user's role-permitted menu and store it (serialized) as a claim so the
        // layout can render the sidebar without another round-trip on every page.
        var menu = await _dataService.GetMenuAsync(result.UserId, ct);
        var menuJson = JsonSerializer.Serialize(menu);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, result.UserId.ToString()),
            new(ClaimTypes.Name, result.Username),
            new("DisplayName", string.IsNullOrWhiteSpace(result.DisplayName) ? result.Username : result.DisplayName),
            new("Menu", menuJson)
        };
        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        var principal = new ClaimsPrincipal(identity);

        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties
            {
                // No fixed expiry here: the cookie lives for the idle timeout (Program.cs) and is
                // renewed on every request. A hard-coded absolute expiry would override that.
                IsPersistent = model.RememberMe
            });

        if (!string.IsNullOrEmpty(returnUrl) && Url.IsLocalUrl(returnUrl))
            return Redirect(returnUrl);

        return RedirectToDashboard();
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return RedirectToAction(nameof(Login));
    }

    // ---------------- Forgot password (self-service) ----------------

    [HttpGet]
    [AllowAnonymous]
    public IActionResult ForgotPassword()
    {
        if (User?.Identity?.IsAuthenticated == true)
            return RedirectToDashboard();
        return View(new ForgotPasswordViewModel());
    }

    /// <summary>Step 1: verify identity (username + email + contact).</summary>
    [HttpPost]
    [AllowAnonymous]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ForgotPasswordVerify(ForgotPasswordViewModel model, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(model.Username) ||
            string.IsNullOrWhiteSpace(model.Email) ||
            string.IsNullOrWhiteSpace(model.ContactNo))
        {
            model.Error = "Username, email and contact number are required.";
            return View("ForgotPassword", model);
        }

        var result = await _dataService.VerifyIdentityAsync(new VerifyIdentityRequest
        {
            Username = model.Username.Trim(),
            Email = model.Email.Trim(),
            ContactNo = model.ContactNo.Trim()
        }, ct);

        if (!result.Verified)
        {
            model.Error = string.IsNullOrWhiteSpace(result.Message)
                ? "No active account matches those details." : result.Message;
            model.Verified = false;
            return View("ForgotPassword", model);
        }

        model.Verified = true;   // reveal step 2
        return View("ForgotPassword", model);
    }

    /// <summary>Step 2: set the new (validated) password.</summary>
    [HttpPost]
    [AllowAnonymous]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ForgotPasswordReset(ForgotPasswordViewModel model, CancellationToken ct)
    {
        model.Verified = true; // we're on step 2

        if (string.IsNullOrWhiteSpace(model.NewPassword) || string.IsNullOrWhiteSpace(model.ConfirmPassword))
        {
            model.Error = "Please enter and confirm the new password.";
            return View("ForgotPassword", model);
        }
        if (!string.Equals(model.NewPassword, model.ConfirmPassword, StringComparison.Ordinal))
        {
            model.Error = "Passwords do not match.";
            return View("ForgotPassword", model);
        }

        var result = await _dataService.ResetOwnPasswordAsync(new ResetOwnPasswordRequest
        {
            Username = model.Username.Trim(),
            Email = model.Email.Trim(),
            ContactNo = model.ContactNo.Trim(),
            NewPassword = model.NewPassword,
            ConfirmPassword = model.ConfirmPassword
        }, ct);

        if (!result.Success)
        {
            model.Error = string.IsNullOrWhiteSpace(result.Message) ? "Could not reset the password." : result.Message;
            return View("ForgotPassword", model);
        }

        // Success -> go to login with a one-time success note.
        TempData["ForgotSuccess"] = "Password updated successfully. Please log in with your new password.";
        return RedirectToAction(nameof(Login));
    }

    private IActionResult RedirectToDashboard()
        => RedirectToAction("BatteryDigitalTwin", "Dashboard");
}
