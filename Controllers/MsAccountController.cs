using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TelecomWebCore.Models;
using TelecomWebCore.Services.Microservice;

namespace TelecomWebCore.Controllers;

/// <summary>
/// SEPARATE login path that authenticates against the appliedenergyapi microservices
/// (via the ApiGateway) instead of TelecomDataService. This exists ALONGSIDE the existing
/// <see cref="AccountController"/> — the current /Account/Login flow is unchanged.
///
/// Flow: POST /api/User/GetAuthorization validates the user; GET /api/auth/GetToken returns
/// the user's JWT (+ refresh). We then issue the same auth cookie the app already uses, and
/// additionally store the token/refresh/expiry as claims so protected downstream calls work.
/// </summary>
public sealed class MsAccountController : Controller
{
    private readonly IMicroserviceClient _ms;

    public MsAccountController(IMicroserviceClient ms) => _ms = ms;

    [HttpGet]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public IActionResult Login(string? returnUrl = null)
    {
        Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
        Response.Headers["Pragma"] = "no-cache";

        if (User?.Identity?.IsAuthenticated == true)
            return RedirectToDashboard();

        ViewData["ReturnUrl"] = returnUrl;
        return View(new LoginViewModel());
    }

    [HttpPost]
    [AllowAnonymous]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginViewModel model, string? returnUrl = null, CancellationToken ct = default)
    {
        ViewData["ReturnUrl"] = returnUrl;

        if (!ModelState.IsValid)
            return View(model);

        // 1) Validate the user against the microservice.
        var login = await _ms.LoginAsync(model.Username, model.Password, ct);
        if (!login.Success)
        {
            model.Error = string.IsNullOrWhiteSpace(login.Message) ? "Invalid username or password." : login.Message;
            model.Password = "";
            return View(model);
        }

        // 2) Obtain the user's JWT (+ refresh) for protected downstream calls. Non-fatal if
        //    the token endpoint is unavailable — login/menu still work without it.
        var token = await _ms.GetTokenAsync(model.Username, model.Password, null, ct);

        // 3) Fetch the role-permitted menu (stored as a claim like the existing flow).
        var userIdStr = login.UserId > 0 ? login.UserId.ToString() : model.Username;
        var menu = await _ms.GetMenuAsync(userIdStr, ct);
        var menuJson = JsonSerializer.Serialize(menu);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userIdStr),
            new(ClaimTypes.Name, string.IsNullOrWhiteSpace(login.Username) ? model.Username : login.Username),
            new("DisplayName", string.IsNullOrWhiteSpace(login.DisplayName) ? model.Username : login.DisplayName),
            new("Menu", menuJson)
        };

        if (token.Success && !string.IsNullOrEmpty(token.AccessToken))
        {
            var expiresUtc = DateTimeOffset.UtcNow.AddSeconds(token.ExpiresInSeconds > 0 ? token.ExpiresInSeconds : 1800);
            claims.Add(new Claim(MsClaims.AccessToken, token.AccessToken));
            claims.Add(new Claim(MsClaims.RefreshToken, token.RefreshToken ?? ""));
            claims.Add(new Claim(MsClaims.ExpiresUtc, expiresUtc.ToString("o")));
        }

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

    private IActionResult RedirectToDashboard()
        => RedirectToAction("BatteryDigitalTwin", "Dashboard");
}
