namespace CMS.API.Models;

public class AppUserQuery
{
    /// <summary>Partial match on UserId or UserName.</summary>
    public string? Keyword { get; set; }

    public bool? IsActive { get; set; }
}
