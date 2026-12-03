using System.ComponentModel.DataAnnotations;

namespace TelecomWebCore.Models;

/// <summary>Form model for the login page.</summary>
public sealed class LoginViewModel
{
    [Required(ErrorMessage = "Username is required.")]
    [Display(Name = "Username")]
    public string Username { get; set; } = "";

    [Required(ErrorMessage = "Password is required.")]
    [DataType(DataType.Password)]
    [Display(Name = "Password")]
    public string Password { get; set; } = "";

    [Display(Name = "Remember me")]
    public bool RememberMe { get; set; }

    /// <summary>Error message shown on failed login (null when none).</summary>
    public string? Error { get; set; }
}
