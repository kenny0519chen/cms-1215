namespace CMS.API.Models;

public class AppRoleQuery
{
    /// <summary>Partial match on RoleId or RoleName.</summary>
    public string? Keyword { get; set; }

    /// <summary>Exact match.</summary>
    public int? PermissionLevel { get; set; }
}
