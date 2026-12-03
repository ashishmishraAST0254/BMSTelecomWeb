using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;

namespace TelecomWebCore.Services.Microservice;

/// <summary>
/// Claim type names used to persist the microservice user token on the auth cookie.
/// Kept separate from any existing claims so the current Account flow is unaffected.
/// </summary>
public static class MsClaims
{
    public const string AccessToken = "MsAccessToken";
    public const string RefreshToken = "MsRefreshToken";
    public const string ExpiresUtc = "MsTokenExpiresUtc";
}

/// <summary>
/// Supplies a valid microservice bearer token for the CURRENT signed-in user by reading
/// the token claims stored on the auth cookie, and transparently refreshing (via
/// <see cref="IMicroserviceClient.RefreshTokenAsync"/>) when the access token is near expiry.
///
/// Why cookie claims: after microservice login we store the user's JWT + refresh token +
/// expiry as claims (mirroring how the Menu claim is stored). This accessor reads them so
/// controllers can make authorized downstream calls without re-sending credentials.
/// </summary>
public sealed class MsTokenAccessor
{
    private readonly IHttpContextAccessor _http;
    private readonly IMicroserviceClient _client;

    public MsTokenAccessor(IHttpContextAccessor http, IMicroserviceClient client)
    {
        _http = http;
        _client = client;
    }

    /// <summary>
    /// Returns a usable access token for the current user, refreshing it first when it is
    /// missing/expired and a refresh token is available. Returns empty string if none.
    /// </summary>
    public async Task<string> GetValidAccessTokenAsync(CancellationToken ct)
    {
        var user = _http.HttpContext?.User;
        if (user?.Identity?.IsAuthenticated != true)
            return "";

        var token = user.FindFirst(MsClaims.AccessToken)?.Value ?? "";
        var expiresRaw = user.FindFirst(MsClaims.ExpiresUtc)?.Value;
        var refresh = user.FindFirst(MsClaims.RefreshToken)?.Value ?? "";

        DateTimeOffset expiresUtc = DateTimeOffset.MinValue;
        if (!string.IsNullOrEmpty(expiresRaw))
            DateTimeOffset.TryParse(expiresRaw, null,
                System.Globalization.DateTimeStyles.AdjustToUniversal, out expiresUtc);

        // Still valid (with a 30s safety margin) -> use as-is.
        if (!string.IsNullOrEmpty(token) && DateTimeOffset.UtcNow < expiresUtc.AddSeconds(-30))
            return token;

        // Expired/near expiry -> try to rotate with the refresh token.
        if (!string.IsNullOrEmpty(refresh))
        {
            var rotated = await _client.RefreshTokenAsync(refresh, ct).ConfigureAwait(false);
            if (rotated.Success && !string.IsNullOrEmpty(rotated.AccessToken))
            {
                // Persist the rotated token back onto the cookie for subsequent requests.
                await ReissueCookieAsync(user, rotated, ct).ConfigureAwait(false);
                return rotated.AccessToken;
            }
        }

        // Fall back to whatever we have (may be empty/expired); caller handles failure.
        return token;
    }

    /// <summary>Re-signs the cookie with refreshed token claims, preserving all other claims.</summary>
    private async Task ReissueCookieAsync(ClaimsPrincipal user, MicroserviceTokenResult rotated, CancellationToken ct)
    {
        var ctx = _http.HttpContext;
        if (ctx is null) return;

        var newExpiry = DateTimeOffset.UtcNow.AddSeconds(rotated.ExpiresInSeconds > 0 ? rotated.ExpiresInSeconds : 1800);

        // Copy existing claims except the token ones, then add the refreshed token claims.
        var claims = user.Claims
            .Where(c => c.Type != MsClaims.AccessToken
                     && c.Type != MsClaims.RefreshToken
                     && c.Type != MsClaims.ExpiresUtc)
            .ToList();
        claims.Add(new Claim(MsClaims.AccessToken, rotated.AccessToken));
        claims.Add(new Claim(MsClaims.RefreshToken, rotated.RefreshToken));
        claims.Add(new Claim(MsClaims.ExpiresUtc, newExpiry.ToString("o")));

        var authType = user.Identity?.AuthenticationType
            ?? Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationDefaults.AuthenticationScheme;
        var identity = new ClaimsIdentity(claims, authType);
        var principal = new ClaimsPrincipal(identity);

        await ctx.SignInAsync(
            Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationDefaults.AuthenticationScheme,
            principal).ConfigureAwait(false);
    }
}
