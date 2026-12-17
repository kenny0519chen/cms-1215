using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class MenuRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IMenuRepository
{
    private const string GroupTable = "MenuGroup";

    private const string ItemTable = "MenuItem";

    /// <summary>The route of the menu editor, the only way back to maintaining the menu.</summary>
    private const string MenuEditorRoute = "/menus";

    private const string SelectSql = """
        SELECT g.pkid, g.LabelZh, g.LabelEn, g.Icon,
            i.pkid, i.MenuGroupId, i.LabelZh, i.LabelEn, i.Route, i.Icon, i.IsPublic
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

    public Task<bool> MoveGroupAsync(int pkid, MenuMoveDirection direction, CancellationToken ct = default) =>
        MoveAsync(GroupTable, "1 = 1", pkid, direction, ct);

    public Task<bool> MoveItemAsync(int pkid, MenuMoveDirection direction, CancellationToken ct = default) =>
        MoveAsync(ItemTable, "MenuGroupId = (SELECT MenuGroupId FROM MenuItem WHERE pkid = @pkid)",
            pkid, direction, ct);

    public async Task<MenuItem?> GetItemAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<MenuItem>(new CommandDefinition(
            "SELECT pkid, MenuGroupId, LabelZh, LabelEn, Route, Icon, IsPublic FROM MenuItem WHERE pkid = @pkid",
            new { pkid }, cancellationToken: ct));
    }

    public async Task<int> CreateItemAsync(MenuItemRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        // The lock keeps two new items from taking the same place.
        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO MenuItem (MenuGroupId, LabelZh, LabelEn, Route, Icon, SortOrder, IsPublic)
            SELECT @MenuGroupId, @LabelZh, @LabelEn, @Route, @Icon, ISNULL(MAX(SortOrder), 0) + 1, @IsPublic
            FROM MenuItem WITH (UPDLOCK, HOLDLOCK)
            WHERE MenuGroupId = @MenuGroupId;
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, ItemTable, pkid, ct: ct);
        await audit.LogInsert(ItemTable, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<MenuItemChange> UpdateItemAsync(MenuItemRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(
            connection, transaction, ItemTable, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return MenuItemChange.NotFound;
        if (IsMenuEditor(before) && request.Route != RouteOf(before)) return MenuItemChange.Protected;

        await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE MenuItem
            SET MenuGroupId = @MenuGroupId, LabelZh = @LabelZh, LabelEn = @LabelEn, Route = @Route, Icon = @Icon,
                IsPublic = @IsPublic,
                SortOrder = CASE WHEN MenuGroupId = @MenuGroupId THEN SortOrder ELSE
                    (SELECT ISNULL(MAX(SortOrder), 0) + 1 FROM MenuItem WITH (UPDLOCK, HOLDLOCK)
                     WHERE MenuGroupId = @MenuGroupId) END
            WHERE pkid = @Pkid
            """, request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, ItemTable, request.Pkid, ct: ct);
        await audit.LogUpdate(ItemTable, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return MenuItemChange.Done;
    }

    public async Task<MenuItemChange> DeleteItemAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, ItemTable, pkid, lockRow: true, ct: ct);
        if (row is null) return MenuItemChange.NotFound;
        if (IsMenuEditor(row)) return MenuItemChange.Protected;

        await connection.ExecuteAsync(new CommandDefinition("""
            DELETE FROM MenuItemRole WHERE MenuItemId = @pkid;
            DELETE FROM MenuItem WHERE pkid = @pkid;
            """, new { pkid }, transaction, cancellationToken: ct));
        await audit.LogDelete(ItemTable, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return MenuItemChange.Done;
    }

    public async Task<IEnumerable<int>?> GetGrantsAsync(string roleId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        var exists = await connection.ExecuteScalarAsync<int>(new CommandDefinition(
            "SELECT COUNT(*) FROM AppRole WHERE RoleId = @roleId", new { roleId }, cancellationToken: ct));
        if (exists == 0) return null;

        return await connection.QueryAsync<int>(new CommandDefinition(
            "SELECT MenuItemId FROM MenuItemRole WHERE RoleId = @roleId ORDER BY MenuItemId",
            new { roleId }, cancellationToken: ct));
    }

    public async Task<bool> SaveGrantsAsync(
        string roleId, IReadOnlyCollection<int> menuItemIds, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        // The lock makes two saves for one role take turns, and keeps the role from being deleted meanwhile.
        var storedRoleId = await connection.QuerySingleOrDefaultAsync<string>(new CommandDefinition(
            "SELECT RoleId FROM AppRole WITH (UPDLOCK, HOLDLOCK) WHERE RoleId = @roleId",
            new { roleId }, transaction, cancellationToken: ct));
        if (storedRoleId is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM MenuItemRole WHERE RoleId = @storedRoleId",
            new { storedRoleId }, transaction, cancellationToken: ct));
        await connection.ExecuteAsync(new CommandDefinition(
            "INSERT INTO MenuItemRole (MenuItemId, RoleId) VALUES (@menuItemId, @storedRoleId)",
            menuItemIds.Distinct().Select(menuItemId => new { menuItemId, storedRoleId }),
            transaction, cancellationToken: ct));
        await transaction.CommitAsync(ct);
        return true;
    }

    /// <summary>
    /// Swaps the SortOrder of a row and the one before or after it among its siblings, the rows that match
    /// <paramref name="siblings"/>. The numbers may have gaps. False when there is no such row.
    /// </summary>
    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    private async Task<bool> MoveAsync(
        string table, string siblings, int pkid, MenuMoveDirection direction, CancellationToken ct)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        // The lock keeps the order as read until both rows are written.
        var rows = (await connection.QueryAsync<(int Pkid, int SortOrder)>(new CommandDefinition(
            $"SELECT pkid, SortOrder FROM {table} WITH (UPDLOCK, HOLDLOCK) WHERE {siblings} ORDER BY SortOrder, pkid",
            new { pkid }, transaction, cancellationToken: ct))).ToList();

        var index = rows.FindIndex(r => r.Pkid == pkid);
        if (index < 0) return false;
        var other = direction == MenuMoveDirection.Up ? index - 1 : index + 1;
        // The first row cannot go up, nor the last one down.
        if (other < 0 || other >= rows.Count) return true;

        await SetSortOrderAsync(rows[index].Pkid, rows[other].SortOrder);
        await SetSortOrderAsync(rows[other].Pkid, rows[index].SortOrder);
        await transaction.CommitAsync(ct);
        return true;

        async Task SetSortOrderAsync(int id, int sortOrder)
        {
            var before = await RowAuditWriter.LoadRowAsync(connection, transaction, table, id, lockRow: true, ct: ct);
            await connection.ExecuteAsync(new CommandDefinition(
                $"UPDATE {table} SET SortOrder = @sortOrder WHERE pkid = @id",
                new { id, sortOrder }, transaction, cancellationToken: ct));
            var after = await RowAuditWriter.LoadRowAsync(connection, transaction, table, id, ct: ct);
            await audit.LogUpdate(table, before!, after!, connection, transaction, ct);
        }
    }

    private static string RouteOf(AuditRow item) => (string)item.Single(c => c.Key == "Route").Value!;

    private static bool IsMenuEditor(AuditRow item) =>
        string.Equals(RouteOf(item), MenuEditorRoute, StringComparison.OrdinalIgnoreCase);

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
