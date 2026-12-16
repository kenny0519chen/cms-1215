namespace CMS.API.Models;

/// <summary>The saved identity after a profile update. Carries no token: the one in use stays valid.</summary>
public class ProfileResponse
{
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
}
