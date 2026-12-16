using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class LoginRequest
{
    [Required, StringLength(200)]
    public string UserId { get; set; } = "";

    [Required, StringLength(200)]
    public string Password { get; set; } = "";
}
