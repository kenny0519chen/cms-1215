using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Data;

/// <summary>The appConfig row of SysConfig does not contain a usable symmetricSecurityKey.</summary>
public class SigningKeyNotConfiguredException()
    : Exception("SysConfig 'appConfig' has no usable symmetricSecurityKey (HS256 needs at least 32 bytes).");

public static class JwtTokenFactory
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    /// <summary>Builds a signed HS256 token carrying sub (UserId), name (UserName) and one role claim per role.</summary>
    /// <exception cref="SigningKeyNotConfiguredException">The key is missing or too short.</exception>
    public static string Create(string appConfigJson, string userId, string userName, IEnumerable<string> roleIds, DateTime? now = null)
    {
        var key = ReadKey(appConfigJson);
        if (key is null || Encoding.UTF8.GetByteCount(key) < 32) throw new SigningKeyNotConfiguredException();

        var issuedAt = now ?? DateTime.UtcNow;
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, userId),
            new(JwtRegisteredClaimNames.Name, userName),
        };
        claims.AddRange(roleIds.Select(role => new Claim("role", role)));

        var token = new JwtSecurityToken(
            claims: claims,
            notBefore: issuedAt,
            expires: issuedAt + Lifetime,
            signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static string? ReadKey(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("symmetricSecurityKey", out var value)
                && value.ValueKind == JsonValueKind.String
                    ? value.GetString()
                    : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
