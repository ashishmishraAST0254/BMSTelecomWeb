using System.Text.Json;

namespace TelecomWebCore.Services.Microservice;

/// <summary>
/// Mirrors the microservices' common envelope: BaseResponse&lt;object&gt; returned by
/// UserAPI (GetAuthorization / GetAccess) and AuthApi (GetToken). Field names follow the
/// server's casing; deserialization is case-insensitive so this is robust either way.
/// </summary>
public sealed class MsBaseResponse
{
    public string? Status { get; set; }
    public int StatusCode { get; set; }
    public string? Message { get; set; }

    /// <summary>
    /// The payload. Shape is stored-procedure driven on the server, so it is kept as raw
    /// JSON for the caller to read or forward to the browser unchanged.
    /// </summary>
    public JsonElement Data { get; set; }
}

/// <summary>Login request body for POST /api/User/GetAuthorization.</summary>
public sealed class MsUserAuthorizationRequest
{
    public string? UserName { get; set; }
    public string? Password { get; set; }
    public string? DeviceId { get; set; }
    public string? DeviceType { get; set; }
    public string? DeviceName { get; set; }
    public string? DeviceModel { get; set; }
    public string? MobileVersion { get; set; }
    public string? AppVersion { get; set; }
    public string? Latitude { get; set; }
    public string? Longitude { get; set; }
    public string? RegId { get; set; }
}

/// <summary>Access/menu request body for POST /api/User/GetAccess.</summary>
public sealed class MsUserAccessRequest
{
    public string? UserId { get; set; }
    public string? DeviceId { get; set; }
}

/// <summary>
/// Result of a microservice call. <see cref="Success"/> reflects transport + envelope
/// status; <see cref="RawJson"/> is the full response body for the caller to map/forward.
/// </summary>
public sealed class MicroserviceResult
{
    public bool Success { get; set; }
    public string? Message { get; set; }
    public string RawJson { get; set; } = "";
    public MsBaseResponse? Response { get; set; }
}

/// <summary>Token result from AuthApi GetToken (optional helper).</summary>
public sealed class MicroserviceTokenResult
{
    public bool Success { get; set; }
    public string AccessToken { get; set; } = "";
    public string RefreshToken { get; set; } = "";
    public int ExpiresInSeconds { get; set; }
}

/// <summary>
/// Friendly login result, shaped to match TelecomDataService's UserLoginResult so a
/// controller can consume either client with the same fields. <see cref="RawJson"/> keeps
/// the full microservice envelope for fields not mapped here.
/// </summary>
public sealed class MicroserviceLoginResult
{
    public bool Success { get; set; }
    public long UserId { get; set; }
    public string Username { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string? Message { get; set; }
    public string RawJson { get; set; } = "";
}

/// <summary>
/// Navigation menu item, shaped to match TelecomDataService's MenuItem (so the existing
/// layout/sidebar model maps cleanly). The microservice's access payload is SP-driven, so
/// callers may need to adjust mapping once the live shape is known.
/// </summary>
public sealed class MicroserviceMenuItem
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public string Path { get; set; } = "#";
    public string? Icon { get; set; }
    public int? ParentId { get; set; }
    public int SortOrder { get; set; }
    public List<MicroserviceMenuItem> Children { get; set; } = new();
}
