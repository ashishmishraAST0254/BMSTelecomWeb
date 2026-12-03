namespace TelecomWebCore.Models;

/// <summary>Input shapes for the Master admin JSON endpoints (posted from the views via fetch).</summary>
public sealed class CreateUserInput
{
    public string Username { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string? Email { get; set; }
    public string? CountryCode { get; set; }
    public string? ContactNo { get; set; }
}

public sealed class IdInput
{
    public long Id { get; set; }
}

public sealed class SetUserAccessInput
{
    public long UserId { get; set; }
    public List<int> RoleIds { get; set; } = new();
    public List<int> ClientIds { get; set; } = new();
}

public sealed class AssignMenusInput
{
    public int RoleId { get; set; }
    public List<int> MenuIds { get; set; } = new();
}
