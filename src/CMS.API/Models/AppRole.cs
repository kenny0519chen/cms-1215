namespace CMS.API.Models;

public class AppRole
{
    public int Pkid { get; set; }
    public string RoleId { get; set; } = "";
    public string RoleName { get; set; } = "";
    public int PermissionLevel { get; set; }
    public string? Description { get; set; }

    /// <summary>Number of users in this role.</summary>
    public int UserCount { get; set; }

    /// <summary>Users in this role. Populated only when a single role is fetched.</summary>
    public List<AppUserLookup> Users { get; set; } = [];
}
