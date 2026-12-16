using System.Security.Cryptography;
using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class AuthRepository(IDbConnectionFactory connectionFactory) : IAuthRepository
{
    private sealed record Credentials(string UserId, string UserName, bool IsActive, string PasswordHash);

    public async Task<UserProfile?> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);

        // The column collation is case-insensitive, so the exact match is re-checked below.
        var user = await connection.QueryFirstOrDefaultAsync<Credentials>(new CommandDefinition(
            "SELECT UserId, UserName, IsActive, PasswordHash FROM AppUser WHERE UserId = @UserId",
            new { request.UserId }, cancellationToken: ct));

        var supplied = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(request.Password)));
        var matches = user is not null
            && string.Equals(user.UserId, request.UserId, StringComparison.Ordinal)
            && user.IsActive
            && CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(user.PasswordHash.ToLowerInvariant()), Encoding.UTF8.GetBytes(supplied));
        if (!matches) return null;

        var roleIds = await connection.QueryAsync<string>(new CommandDefinition(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @UserId ORDER BY RoleId",
            new { user!.UserId }, cancellationToken: ct));
        var appConfig = await connection.QuerySingleOrDefaultAsync<string>(new CommandDefinition(
            "SELECT configValue FROM SysConfig WHERE configKey = N'appConfig'", cancellationToken: ct));
        if (appConfig is null) throw new SigningKeyNotConfiguredException();

        return new UserProfile
        {
            UserId = user.UserId,
            UserName = user.UserName,
            AccessToken = JwtTokenFactory.Create(appConfig, user.UserId, user.UserName, roleIds),
        };
    }

    public async Task<bool> UpdateUserNameAsync(string userId, string userName, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        // Touches UserName only; the column collation is case-insensitive, so the UserId is re-checked exactly.
        var rows = await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE AppUser SET UserName = @UserName WHERE UserId = @UserId COLLATE Latin1_General_BIN2",
            new { UserId = userId, UserName = userName }, cancellationToken: ct));
        return rows > 0;
    }
}
