using System.Diagnostics.CodeAnalysis;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>Has no password field: the backend sets the default password on create and never changes it on update.</summary>
public class AppUserRequest
{
    /// <summary>Identifies the user on update; ignored on create.</summary>
    [SuppressMessage("Usage", "S6964", Justification = "Ignored on create. A missing value is 0 on update, which matches no row.")]
    public int Pkid { get; set; }

    /// <summary>Primary key; cannot be changed after creation. "/" is not allowed because the value is used in URLs.</summary>
    [Required, StringLength(200), RegularExpression("[^/]+", ErrorMessage = "UserId must not contain '/'.")]
    public string UserId { get; set; } = "";

    [Required, StringLength(200)]
    public string UserName { get; set; } = "";

    /// <summary>Nullable so that omitting it is rejected instead of silently changing the flag.</summary>
    [Required]
    public bool? IsActive { get; set; }

    /// <summary>Complete list of roles of this user; replaces the existing list on update.</summary>
    public List<string> RoleIds { get; set; } = [];
}
