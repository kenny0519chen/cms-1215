using System.Diagnostics.CodeAnalysis;
using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class AppRoleRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IAppRoleRepository
{
    private const string Table = "AppRole";

    private const string SelectSql = """
        SELECT r.pkid, r.RoleId, r.RoleName, r.PermissionLevel, r.Description,
               (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.RoleId = r.RoleId) AS UserCount
        FROM AppRole r
        """;

    public Task<IEnumerable<AppRole>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new AppRoleQuery(), ct);

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query, CancellationToken ct = default)
    {
        var conditions = new List<string>();
        var parameters = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            conditions.Add("(r.RoleId LIKE @Keyword OR r.RoleName LIKE @Keyword)");
            parameters.Add("Keyword", SqlLike.Contains(query.Keyword));
        }

        if (query.PermissionLevel is not null)
        {
            conditions.Add("r.PermissionLevel = @PermissionLevel");
            parameters.Add("PermissionLevel", query.PermissionLevel);
        }

        var where = conditions.Count > 0 ? $"WHERE {string.Join(" AND ", conditions)}" : "";

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<AppRole>(new CommandDefinition(
            $"{SelectSql} {where} ORDER BY r.RoleId", parameters, cancellationToken: ct));
    }

    public async Task<AppRole?> GetByIdAsync(string roleId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);

        var role = await connection.QuerySingleOrDefaultAsync<AppRole>(new CommandDefinition(
            $"{SelectSql} WHERE r.RoleId = @roleId", new { roleId }, cancellationToken: ct));
        if (role is null) return null;

        var users = await connection.QueryAsync<AppUserLookup>(new CommandDefinition("""
            SELECT u.UserId, u.UserName
            FROM AppUserRole ur
            JOIN AppUser u ON u.UserId = ur.UserId
            WHERE ur.RoleId = @roleId
            ORDER BY u.UserName, u.UserId
            """, new { roleId }, cancellationToken: ct));
        role.Users = users.AsList();
        return role;
    }

    public async Task<int> CreateAsync(AppRoleRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO AppRole (RoleId, RoleName, PermissionLevel, Description)
            VALUES (@RoleId, @RoleName, @PermissionLevel, @Description);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction, cancellationToken: ct));
        await InsertUsersAsync(connection, transaction, request, ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateAsync(AppRoleRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        var affected = await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE AppRole
            SET RoleName = @RoleName, PermissionLevel = @PermissionLevel, Description = @Description
            WHERE pkid = @Pkid AND RoleId = @RoleId
            """, request, transaction, cancellationToken: ct));
        if (affected == 0) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM AppUserRole WHERE RoleId = @RoleId", new { request.RoleId }, transaction, cancellationToken: ct));
        await InsertUsersAsync(connection, transaction, request, ct);

        // Only the AppRole columns are compared; a change of the user list alone writes no audit row.
        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeleteAsync(string roleId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(
            connection, transaction, Table, roleId, lockRow: true, keyColumn: "RoleId", ct: ct);
        if (row is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            """
            DELETE FROM MenuItemRole WHERE RoleId = @roleId;
            DELETE FROM AppRole WHERE RoleId = @roleId;
            """, new { roleId }, transaction, cancellationToken: ct));
        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    private static Task<int> InsertUsersAsync(
        DbConnection connection, DbTransaction transaction, AppRoleRequest request, CancellationToken ct)
    {
        var rows = request.UserIds
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(userId => new { UserId = userId, request.RoleId });
        return connection.ExecuteAsync(new CommandDefinition(
            "INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)", rows, transaction, cancellationToken: ct));
    }
}
