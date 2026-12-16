using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class MenuRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IMenuRepository
{
    private const string GroupTable = "MenuGroup";

    private const string SelectSql = """
        SELECT g.pkid, g.LabelZh, g.LabelEn, g.Icon, i.pkid, i.LabelZh, i.LabelEn, i.Route, i.Icon
        FROM MenuGroup g
        """;

    private const string OrderSql = "ORDER BY g.SortOrder, g.pkid, i.SortOrder, i.pkid";

    public Task<IEnumerable<MenuGroup>> GetForRolesAsync(
        IReadOnlyCollection<string> roleIds, CancellationToken ct = default) =>
        QueryGroupsAsync($"""
            {SelectSql}
            JOIN MenuItem i ON i.MenuGroupId = g.pkid
            WHERE @isAdmin = 1 OR i.IsPublic = 1
                OR EXISTS (SELECT 1 FROM MenuItemRole r WHERE r.MenuItemId = i.pkid AND r.RoleId IN @roleIds)
            {OrderSql}
            """, new { isAdmin = roleIds.Contains("Admin"), roleIds }, ct);

    public Task<IEnumerable<MenuGroup>> GetTreeAsync(CancellationToken ct = default) =>
        QueryGroupsAsync($"""
            {SelectSql}
            LEFT JOIN MenuItem i ON i.MenuGroupId = g.pkid
            {OrderSql}
            """, null, ct);

    public async Task<MenuGroup?> GetGroupAsync(int pkid, CancellationToken ct = default) =>
        (await QueryGroupsAsync($"""
            {SelectSql}
            LEFT JOIN MenuItem i ON i.MenuGroupId = g.pkid
            WHERE g.pkid = @pkid
            {OrderSql}
            """, new { pkid }, ct)).SingleOrDefault();

    public async Task<int> CreateGroupAsync(MenuGroupRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        // The lock keeps two new groups from taking the same place.
        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder)
            SELECT @LabelZh, @LabelEn, @Icon, ISNULL(MAX(SortOrder), 0) + 1
            FROM MenuGroup WITH (UPDLOCK, HOLDLOCK);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, GroupTable, pkid, ct: ct);
        await audit.LogInsert(GroupTable, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateGroupAsync(MenuGroupRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(
            connection, transaction, GroupTable, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE MenuGroup SET LabelZh = @LabelZh, LabelEn = @LabelEn, Icon = @Icon WHERE pkid = @Pkid",
            request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, GroupTable, request.Pkid, ct: ct);
        await audit.LogUpdate(GroupTable, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeleteGroupAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, GroupTable, pkid, lockRow: true, ct: ct);
        if (row is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM MenuGroup WHERE pkid = @pkid", new { pkid }, transaction, cancellationToken: ct));
        await audit.LogDelete(GroupTable, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    private async Task<IEnumerable<MenuGroup>> QueryGroupsAsync(string sql, object? parameters, CancellationToken ct)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);

        var groups = new List<MenuGroup>();
        await connection.QueryAsync<MenuGroup, MenuItem?, MenuGroup>(
            new CommandDefinition(sql, parameters, cancellationToken: ct),
            (group, item) =>
            {
                // Rows arrive group by group, so only the last group can match.
                if (groups.Count == 0 || groups[^1].Pkid != group.Pkid) groups.Add(group);
                // An empty group comes as one row without an item.
                if (item is not null) groups[^1].Items.Add(item);
                return group;
            },
            splitOn: "pkid");
        return groups;
    }
}
