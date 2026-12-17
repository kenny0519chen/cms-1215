using System.Security.Claims;

namespace CMS.API.Data;

public static class ClaimsPrincipalExtensions
{
    /// <summary>The signed-in user's UserId (the "sub" claim), or "" if there is none.</summary>
    public static string UserId(this ClaimsPrincipal user) => user.FindFirst("sub")?.Value ?? "";
}
