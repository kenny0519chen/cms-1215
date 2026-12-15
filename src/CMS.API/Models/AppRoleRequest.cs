using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class AppRoleRequest
{
    /// <summary>Identifies the role on update; ignored on create.</summary>
    public int Pkid { get; set; }

    /// <summary>Primary key; cannot be changed after creation. "/" is not allowed because the value is used in URLs.</summary>
    [Required, StringLength(200), RegularExpression("[^/]+", ErrorMessage = "RoleId must not contain '/'.")]
    public string RoleId { get; set; } = "";

    [Required, StringLength(200)]
    public string RoleName { get; set; } = "";

    public int PermissionLevel { get; set; } = 100;

    [StringLength(400)]
    public string? Description { get; set; }

    /// <summary>Complete list of users in this role; replaces the existing list on update.</summary>
    public List<string> UserIds { get; set; } = [];
}
