using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class MenuRepository(IDbConnectionFactory connectionFactory) : IMenuRepository
{
    public async Task<IEnumerable<MenuGroup>> GetForRolesAsync(
        IReadOnlyCollection<string> roleIds, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);

        var isAdmin = roleIds.Contains("Admin");
        var groups = new List<MenuGroup>();
        await connection.QueryAsync<MenuGroup, MenuItem, MenuGroup>(
            new CommandDefinition("""
                SELECT g.pkid, g.LabelZh, g.LabelEn, g.Icon, i.pkid, i.LabelZh, i.LabelEn, i.Route, i.Icon
                FROM MenuGroup g
                JOIN MenuItem i ON i.MenuGroupId = g.pkid
                WHERE @isAdmin = 1 OR i.IsPublic = 1
                    OR EXISTS (SELECT 1 FROM MenuItemRole r WHERE r.MenuItemId = i.pkid AND r.RoleId IN @roleIds)
                ORDER BY g.SortOrder, g.pkid, i.SortOrder, i.pkid
                """, new { isAdmin, roleIds }, cancellationToken: ct),
            (group, item) =>
            {
                // Rows arrive group by group, so only the last group can match.
                if (groups.Count == 0 || groups[^1].Pkid != group.Pkid) groups.Add(group);
                groups[^1].Items.Add(item);
                return group;
            },
            splitOn: "pkid");
        return groups;
    }
}
