namespace CMS.API.Models;

/// <summary>Result of a successful login. Carries no PasswordHash.</summary>
public class UserProfile
{
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public string AccessToken { get; set; } = "";
}
