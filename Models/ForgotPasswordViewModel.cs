using System.ComponentModel.DataAnnotations;

namespace TelecomWebCore.Models;

/// <summary>
/// Forgot-password form (two steps in one view). Step 1 collects username/email/contact;
/// once verified, Step 2 collects the new password. Verified state is carried in hidden
/// fields and re-checked server-side on submit.
/// </summary>
public sealed class ForgotPasswordViewModel
{
    [Required(ErrorMessage = "Username is required.")]
    public string Username { get; set; } = "";

    [Required(ErrorMessage = "Email is required.")]
    [EmailAddress(ErrorMessage = "Enter a valid email.")]
    public string Email { get; set; } = "";

    [Required(ErrorMessage = "Contact number is required.")]
    public string ContactNo { get; set; } = "";

    // Step 2 fields (only required once verified).
    public string? NewPassword { get; set; }
    public string? ConfirmPassword { get; set; }

    /// <summary>True after step-1 verification succeeds (drives which step the view shows).</summary>
    public bool Verified { get; set; }

    public string? Error { get; set; }
    public string? Success { get; set; }
}
