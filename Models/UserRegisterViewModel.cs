using System.ComponentModel.DataAnnotations;

namespace TelecomWebCore.Models;

/// <summary>Form model for the user registration screen.</summary>
public sealed class UserRegisterViewModel
{
    [Required(ErrorMessage = "Username is required.")]
    [Display(Name = "Username")]
    [StringLength(100, MinimumLength = 3)]
    public string Username { get; set; } = "";

    [Required(ErrorMessage = "Display name is required.")]
    [Display(Name = "Display Name")]
    [StringLength(150)]
    public string DisplayName { get; set; } = "";

    // Populated after a successful registration (shown once).
    public bool Registered { get; set; }
    public string GeneratedPassword { get; set; } = "";

    // Error / info message.
    public string? Message { get; set; }
}
