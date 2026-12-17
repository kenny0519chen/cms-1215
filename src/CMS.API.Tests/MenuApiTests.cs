using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class MenuApiTests(MenuApiFixture fixture) : IClassFixture<MenuApiFixture>
{
    private const string Url = "/api/menu";

    private async Task<MenuGroup[]> GetMenu(params string[] roles)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken(roles));
        return (await client.GetFromJsonAsync<MenuGroup[]>(Url))!;
    }

    private static string[] Routes(IEnumerable<MenuGroup> menu) =>
        menu.SelectMany(g => g.Items).Select(i => i.Route).ToArray();

    [Fact]
    public async Task Admin_gets_every_seeded_group_and_item_in_order()
    {
        var menu = await GetMenu("Admin");

        Assert.Equal(["系統管理", "課程管理", "首頁", "報表"], menu.Select(g => g.LabelZh));
        Assert.Equal(["Admin", "Course", "Home", "Report"], menu.Select(g => g.LabelEn));
        Assert.Equal(["pi pi-shield", "pi pi-book", "pi pi-home", "pi pi-chart-bar"], menu.Select(g => g.Icon));
        Assert.Equal(
            ["/app-roles", "/app-users", "/publish-statuses", "/menus", "/menu-permissions",
             "/partners", "/course-groups", "/courses",
             "/featured-promo-items", "/token-usage"],
            Routes(menu));
        var course = menu[1].Items[2];
        Assert.Equal(("課程", "Course", "pi pi-graduation-cap"), (course.LabelZh, course.LabelEn, course.Icon));
    }

    private static readonly string[] PublicRoutes = ["/partners", "/course-groups", "/courses", "/featured-promo-items", "/token-usage"];

    // Grants have no API yet, so they are inserted directly. Safe to repeat.
    private async Task Grant(string roleId, string route)
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            IF NOT EXISTS (SELECT 1 FROM AppRole WHERE RoleId = @roleId)
                INSERT INTO AppRole (RoleId, RoleName) VALUES (@roleId, @roleId);
            INSERT INTO MenuItemRole (MenuItemId, RoleId)
            SELECT pkid, @roleId FROM MenuItem i WHERE Route = @route
                AND NOT EXISTS (SELECT 1 FROM MenuItemRole r WHERE r.MenuItemId = i.pkid AND r.RoleId = @roleId);
            """, new { roleId, route });
    }

    [Fact]
    public async Task A_user_without_roles_gets_only_public_items_and_no_empty_group()
    {
        var menu = await GetMenu();

        Assert.Equal(["課程管理", "首頁", "報表"], menu.Select(g => g.LabelZh));
        Assert.Equal(PublicRoutes, Routes(menu));
    }

    [Fact]
    public async Task Grants_of_all_the_users_roles_are_added_together()
    {
        await Grant("Auditor", "/app-users");
        await Grant("Editor", "/publish-statuses");
        await Grant("Editor", "/app-users");
        await Grant("Editor", "/courses"); // public and granted: listed once
        await Grant("Stranger", "/app-roles");

        var menu = await GetMenu("Auditor", "Editor");

        Assert.Equal(["系統管理", "課程管理", "首頁", "報表"], menu.Select(g => g.LabelZh));
        Assert.Equal(["/app-users", "/publish-statuses", .. PublicRoutes], Routes(menu));
    }

    [Fact]
    public async Task Groups_and_items_follow_SortOrder()
    {
        await using var connection = fixture.CreateConnection();
        // Home moves to the front and Course to the front of its group; both are undone afterwards.
        await connection.ExecuteAsync("""
            UPDATE MenuGroup SET SortOrder = 0 WHERE LabelEn = 'Home';
            UPDATE MenuItem SET SortOrder = 0 WHERE Route = '/courses';
            """);
        try
        {
            Assert.Equal(
                ["/featured-promo-items", "/courses", "/partners", "/course-groups", "/token-usage"],
                Routes(await GetMenu()));
        }
        finally
        {
            await connection.ExecuteAsync("""
                UPDATE MenuGroup SET SortOrder = 3 WHERE LabelEn = 'Home';
                UPDATE MenuItem SET SortOrder = 3 WHERE Route = '/courses';
                """);
        }
    }

    [Fact]
    public async Task The_menu_needs_a_token()
    {
        var response = await fixture.CreateClient().GetAsync(Url);

        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
