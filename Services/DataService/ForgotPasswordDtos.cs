namespace TelecomWebCore.Services.DataService;

/// <summary>Step-1 identity verification request/result (forgot-password).</summary>
public sealed class VerifyIdentityRequest
{
    public string Username { get; set; } = "";
    public string Email { get; set; } = "";
    public string ContactNo { get; set; } = "";
}

public sealed class VerifyIdentityResult
{
    public bool Verified { get; set; }
    public string Message { get; set; } = "";
    public long UserId { get; set; }
    public string Username { get; set; } = "";
}

/// <summary>Step-2 set-own-password request/result.</summary>
public sealed class ResetOwnPasswordRequest
{
    public string Username { get; set; } = "";
    public string Email { get; set; } = "";
    public string ContactNo { get; set; } = "";
    public string NewPassword { get; set; } = "";
    public string ConfirmPassword { get; set; } = "";
}

public sealed class ResetOwnPasswordResult
{
    public bool Success { get; set; }
    public string Message { get; set; } = "";
}
