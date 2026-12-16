using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>
/// The only thing a user may change about themselves. It has no UserId or roles on purpose: the UserId
/// comes from the JWT, and any extra field in the body is ignored by model binding.
/// </summary>
public class UpdateProfileRequest
{
    /// <summary>Required (whitespace-only counts as empty); saved trimmed.</summary>
    [Required, StringLength(200)]
    public string UserName { get; set; } = "";
}
