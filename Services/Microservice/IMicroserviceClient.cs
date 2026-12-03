namespace TelecomWebCore.Services.Microservice;

/// <summary>
/// SEPARATE client for the appliedenergyapi microservices (via the Ocelot ApiGateway).
/// This exists alongside the existing <c>IDataServiceClient</c> and does not replace it —
/// controllers can opt in to the microservice path without changing current behavior.
///
/// Contracts (through the gateway):
///  - Login:  POST /api/User/GetAuthorization  (body: MsUserAuthorizationRequest)
///  - Access: POST /api/User/GetAccess         (body: MsUserAccessRequest)
///  - Token:  GET  /api/auth/GetToken          (headers: UserId, Password, SecretKey; query: Email)
/// All return the server's BaseResponse envelope; payload shape is SP-driven and returned raw.
/// </summary>
public interface IMicroserviceClient
{
    /// <summary>
    /// Authenticates a user against UserAPI (POST /api/User/GetAuthorization) and returns a
    /// result shaped like TelecomDataService's login result (Success/UserId/Username/DisplayName).
    /// </summary>
    Task<MicroserviceLoginResult> LoginAsync(string username, string password, CancellationToken ct);

    /// <summary>
    /// Fetches the user's role-permitted menu (POST /api/User/GetAccess) as a parent/child
    /// tree, mirroring TelecomDataService's GetMenu. Returns an empty list on failure.
    /// </summary>
    Task<IReadOnlyList<MicroserviceMenuItem>> GetMenuAsync(string userId, CancellationToken ct);

    /// <summary>Raw access payload (POST /api/User/GetAccess) if you need the full envelope.</summary>
    Task<MicroserviceResult> GetAccessAsync(MsUserAccessRequest request, CancellationToken ct);

    /// <summary>
    /// Obtains a JWT from AuthApi (GET /api/auth/GetToken) using the user's credentials.
    /// Optional — only needed if you call downstream services that require a bearer token.
    /// </summary>
    Task<MicroserviceTokenResult> GetTokenAsync(string userId, string password, string? email, CancellationToken ct);

    /// <summary>
    /// Rotates an access token using a refresh token (GET /api/auth/refresh?RefreshToken=).
    /// Returns a new access+refresh pair, or Success=false if the refresh token is invalid.
    /// </summary>
    Task<MicroserviceTokenResult> RefreshTokenAsync(string refreshToken, CancellationToken ct);

    /// <summary>
    /// Sends an authenticated request to a downstream service through the gateway, attaching
    /// the supplied bearer token. Use this for any <c>[Authorize]</c>-protected endpoint.
    /// </summary>
    Task<MicroserviceResult> SendAuthorizedAsync(HttpMethod method, string relativeUrl, object? body,
        string accessToken, CancellationToken ct);
}
