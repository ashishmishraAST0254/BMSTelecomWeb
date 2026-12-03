namespace TelecomWebCore.Services.DataService;

/// <summary>
/// Settings for calling the TelecomDataService microservice. Bound from the
/// "DataService" section of appsettings.json.
/// </summary>
public sealed class DataServiceOptions
{
    public const string SectionName = "DataService";

    /// <summary>Base URL of the microservice, e.g. http://localhost:5220/.</summary>
    public string BaseUrl { get; set; } = "http://localhost:5220/";

    /// <summary>Client id presented to /api/auth/token.</summary>
    public string ClientId { get; set; } = "";

    /// <summary>Client secret presented to /api/auth/token.</summary>
    public string ClientSecret { get; set; } = "";

    /// <summary>
    /// How long to wait for a TelecomDataService response before giving up (seconds).
    /// Keep it a little longer than the data service's Database:CommandTimeoutSeconds so a slow
    /// query comes back as a clean "timed out" error instead of the request being cut off here.
    /// </summary>
    public int TimeoutSeconds { get; set; } = 120;
}
