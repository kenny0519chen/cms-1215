using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>
/// Plain-text passwords only, sent over HTTPS and never stored or returned. There is no UserId on purpose:
/// it comes from the JWT. Passwords are not trimmed.
/// </summary>
public class ChangePasswordRequest
{
    [Required, StringLength(200)]
    public string CurrentPassword { get; set; } = "";

    [Required, StringLength(200)]
    public string NewPassword { get; set; } = "";

    [Required, StringLength(200)]
    public string ConfirmPassword { get; set; } = "";
}
