namespace TelecomWebCore.Services.DataService;

/// <summary>Outcome of registering a user via TelecomDataService.</summary>
public sealed class DataServiceRegisterResult
{
    public bool Success { get; set; }
    public string Message { get; set; } = "";
    public long UserId { get; set; }
    public string Username { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string GeneratedPassword { get; set; } = "";
}
