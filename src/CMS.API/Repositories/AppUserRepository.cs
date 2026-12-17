using System.Diagnostics.CodeAnalysis;
using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class AppUserRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IAppUserRepository
{
    private const string Table = "AppUser";

    // PasswordHash must never be selected here.
    private const string SelectSql = """
        SELECT u.pkid, u.UserId, u.UserName, u.IsActive, u.PasswordUpdatedTime,
               (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.UserId = u.UserId) AS RoleCount
        FROM AppUser u
        """;

    public Task<IEnumerable<AppUser>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new AppUserQuery(), ct);

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query, CancellationToken ct = default)
    {
        var conditions = new List<string>();
        var parameters = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            conditions.Add("(u.UserId LIKE @Keyword OR u.UserName LIKE @Keyword)");
            parameters.Add("Keyword", SqlLike.Contains(query.Keyword));
        }

        if (query.IsActive is not null)
        {
            conditions.Add("u.IsActive = @IsActive");
            parameters.Add("IsActive", query.IsActive);
        }

        var where = conditions.Count > 0 ? $"WHERE {string.Join(" AND ", conditions)}" : "";

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<AppUser>(new CommandDefinition(
            $"{SelectSql} {where} ORDER BY u.UserId", parameters, cancellationToken: ct));
    }

    public async Task<AppUser?> GetByIdAsync(string userId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);

        var user = await connection.QuerySingleOrDefaultAsync<AppUser>(new CommandDefinition(
            $"{SelectSql} WHERE u.UserId = @userId", new { userId }, cancellationToken: ct));
        if (user is null) return null;

        var roles = await connection.QueryAsync<AppRoleLookup>(new CommandDefinition("""
            SELECT r.RoleId, r.RoleName
            FROM AppUserRole ur
            JOIN AppRole r ON r.RoleId = ur.RoleId
            WHERE ur.UserId = @userId
            ORDER BY r.RoleName, r.RoleId
            """, new { userId }, cancellationToken: ct));
        user.Roles = roles.AsList();
        return user;
    }

    public async Task<int> CreateAsync(AppUserRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var appConfig = await connection.ExecuteScalarAsync<string?>(new CommandDefinition(
            "SELECT configValue FROM SysConfig WHERE configKey = 'appConfig'",
            transaction: transaction, cancellationToken: ct));
        var passwordHash = DefaultPassword.Hash(appConfig);

        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash)
            VALUES (@UserId, @UserName, @IsActive, @passwordHash);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, new { request.UserId, request.UserName, request.IsActive, passwordHash },
            transaction, cancellationToken: ct));
        await InsertRolesAsync(connection, transaction, request, ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateAsync(AppUserRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        var affected = await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE AppUser
            SET UserName = @UserName, IsActive = @IsActive
            WHERE pkid = @Pkid AND UserId = @UserId
            """, request, transaction, cancellationToken: ct));
        if (affected == 0) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM AppUserRole WHERE UserId = @UserId", new { request.UserId }, transaction, cancellationToken: ct));
        await InsertRolesAsync(connection, transaction, request, ct);

        // Only the AppUser columns are compared; a change of the role list alone writes no audit row.
        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeleteAsync(string userId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(
            connection, transaction, Table, userId, lockRow: true, keyColumn: "UserId", ct: ct);
        if (row is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM AppUser WHERE UserId = @userId", new { userId }, transaction, cancellationToken: ct));
        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    private static Task<int> InsertRolesAsync(
        DbConnection connection, DbTransaction transaction, AppUserRequest request, CancellationToken ct)
    {
        var rows = request.RoleIds
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(roleId => new { request.UserId, RoleId = roleId });
        return connection.ExecuteAsync(new CommandDefinition(
            "INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)", rows, transaction, cancellationToken: ct));
    }
}
