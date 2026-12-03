namespace TelecomWebCore.Services.Microservice;

/// <summary>
/// Settings for calling the appliedenergyapi microservices via the Ocelot ApiGateway.
/// Bound from the "Microservice" section of appsettings.json. This is SEPARATE from
/// <c>DataServiceOptions</c> — the existing TelecomDataService integration is untouched.
/// </summary>
public sealed class MicroserviceOptions
{
    public const string SectionName = "Microservice";

    /// <summary>Base URL of the ApiGateway, e.g. http://localhost:5140/.</summary>
    public string BaseUrl { get; set; } = "http://localhost:5140/";

    /// <summary>
    /// Secret key sent as the "SecretKey" header to AuthApi's GetToken endpoint.
    /// Only required if you use <c>GetTokenAsync</c>; login via GetAuthorization does not need it.
    /// </summary>
    public string SecretKey { get; set; } = "";

    /// <summary>How long to wait for an ApiGateway response before giving up (seconds).</summary>
    public int TimeoutSeconds { get; set; } = 120;
}
