namespace TelecomWebCore.Services.DataService;

/// <summary>Outcome of validating user credentials against TelecomDataService.</summary>
public sealed class DataServiceLoginResult
{
    public bool Success { get; set; }
    public long UserId { get; set; }
    public string Username { get; set; } = "";
    public string DisplayName { get; set; } = "";
}
