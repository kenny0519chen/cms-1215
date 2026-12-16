using System.Security.Cryptography;
using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class AuthRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IAuthRepository
{
    private const string Table = "AppUser";
    // The column collation is case-insensitive, so the UserId is matched exactly.
    private const string UserIdKey = "UserId COLLATE Latin1_General_BIN2";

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
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(
            connection, transaction, Table, userId, lockRow: true, keyColumn: UserIdKey, ct: ct);
        if (before is null) return false;

        // Touches UserName only; the column collation is case-insensitive, so the UserId is re-checked exactly.
        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE AppUser SET UserName = @UserName WHERE UserId = @UserId COLLATE Latin1_General_BIN2",
            new { UserId = userId, UserName = userName }, transaction, cancellationToken: ct));

        await AuditUpdateAsync(connection, transaction, userId, before, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<ChangePasswordResult> ChangePasswordAsync(
        string userId, string currentPassword, string newPassword, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(
            connection, transaction, Table, userId, lockRow: true, keyColumn: UserIdKey, ct: ct);
        if (before is null) return ChangePasswordResult.UserNotFound;
        var stored = (string)before.First(c => c.Key == "PasswordHash").Value!;

        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(stored.ToLowerInvariant()), Encoding.UTF8.GetBytes(Sha256Hex(currentPassword))))
            return ChangePasswordResult.WrongCurrentPassword;

        // The old hash is part of the WHERE, so a password changed in between is not overwritten.
        var rows = await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE AppUser SET PasswordHash = @newHash, PasswordUpdatedTime = GETDATE()
            WHERE UserId = @userId COLLATE Latin1_General_BIN2 AND PasswordHash = @stored
            """,
            new { userId, newHash = Sha256Hex(newPassword), stored }, transaction, cancellationToken: ct));
        if (rows == 0) return ChangePasswordResult.WrongCurrentPassword;

        await AuditUpdateAsync(connection, transaction, userId, before, ct);
        await transaction.CommitAsync(ct);
        return ChangePasswordResult.Changed;
    }

    public async Task<bool> ResetPasswordToDefaultAsync(string userId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var appConfig = await connection.ExecuteScalarAsync<string?>(new CommandDefinition(
            "SELECT configValue FROM SysConfig WHERE configKey = N'appConfig'",
            transaction: transaction, cancellationToken: ct));
        var passwordHash = DefaultPassword.Hash(appConfig);

        var before = await RowAuditWriter.LoadRowAsync(
            connection, transaction, Table, userId, lockRow: true, keyColumn: UserIdKey, ct: ct);
        if (before is null) return false;

        var rows = await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE AppUser SET PasswordHash = @passwordHash, PasswordUpdatedTime = GETDATE()
            WHERE UserId = @userId COLLATE Latin1_General_BIN2
            """,
            new { userId, passwordHash }, transaction, cancellationToken: ct));
        if (rows == 0) return false;

        await AuditUpdateAsync(connection, transaction, userId, before, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    /// <summary>Audits the change of an AppUser row. Only column names are written, never the password hash.</summary>
    private async Task AuditUpdateAsync(
        System.Data.Common.DbConnection connection, System.Data.Common.DbTransaction transaction,
        string userId, AuditRow before, CancellationToken ct)
    {
        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, userId, keyColumn: UserIdKey, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
    }

    private static string Sha256Hex(string value) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
}
