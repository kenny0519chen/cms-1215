namespace CMS.API.Models;

/// <summary>A user account. PasswordHash is deliberately left out so that it can never be sent to a client.</summary>
public class AppUser
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public bool IsActive { get; set; }

    /// <summary>Null when the default password has never been changed.</summary>
    public DateTime? PasswordUpdatedTime { get; set; }

    /// <summary>Number of roles this user has.</summary>
    public int RoleCount { get; set; }

    /// <summary>Roles of this user. Populated only when a single user is fetched.</summary>
    public List<AppRoleLookup> Roles { get; set; } = [];
}
