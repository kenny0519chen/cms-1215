using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>Carries only the UserId of the AppUser to reset; no password or hash ever travels in either direction.</summary>
public class ResetPasswordRequest
{
    [Required, StringLength(200)]
    public string UserId { get; set; } = "";
}
