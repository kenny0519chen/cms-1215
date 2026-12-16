using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Tests;

public class MenuItemsApiTests(MenuApiFixture fixture) : IClassFixture<MenuApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/menu-items";

    // The seeded groups.
    private const int AdminGroup = 1, CourseGroup = 2;

    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the seeded items and an empty audit trail; tests change only items they add.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM MenuItemRole;
            DELETE FROM MenuItem WHERE pkid > 9;
            DELETE FROM RowAudit;
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static object Body(
        string route, int menuGroupId = CourseGroup, string labelZh = "報表", string labelEn = "Report",
        string icon = "pi pi-box", bool isPublic = false, int pkid = 0) =>
        new { pkid, menuGroupId, labelZh, labelEn, route, icon, isPublic };

    private async Task<MenuItem> Create(string route, int menuGroupId = CourseGroup, bool isPublic = false)
    {
        var response = await _client.PostAsJsonAsync(Url, Body(route, menuGroupId, isPublic: isPublic));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<MenuItem>())!;
    }

    private async Task<string[]> Routes(int menuGroupId) =>
        (await _client.GetFromJsonAsync<MenuGroup>($"/api/menu-groups/{menuGroupId}"))!
            .Items.Select(i => i.Route).ToArray();

    private async Task<RowAuditItem[]> History(int pkid) =>
        (await _client.GetFromJsonAsync<RowAuditItem[]>($"/api/rowaudit?tableName=MenuItem&pkid={pkid}"))!;

    [Fact]
    public async Task A_new_item_is_placed_last_in_its_group_and_audited()
    {
        var first = await Create("/first", isPublic: true);
        await Create("/second");

        Assert.Equal(["/partners", "/course-groups", "/courses", "/first", "/second"], await Routes(CourseGroup));
        var read = (await _client.GetFromJsonAsync<MenuItem>($"{Url}/{first.Pkid}"))!;
        Assert.Equal(
            (CourseGroup, "報表", "Report", "/first", "pi pi-box", true),
            (read.MenuGroupId, read.LabelZh, read.LabelEn, read.Route, read.Icon, read.IsPublic));
        var audit = Assert.Single(await History(first.Pkid));
        Assert.Equal(("Insert", "報表", "Tester"), (audit.ActionType, audit.ActionDesc, audit.UserName));
    }

    [Theory]
    [InlineData("", "A", "/x", "pi pi-box")]
    [InlineData("甲", "  ", "/x", "pi pi-box")]
    [InlineData("甲", "A", "", "pi pi-box")]
    [InlineData("甲", "A", "/x", "")]
    public async Task Both_labels_a_route_and_an_icon_are_required(
        string labelZh, string labelEn, string route, string icon)
    {
        var body = Body(route, labelZh: labelZh, labelEn: labelEn, icon: icon);

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal(3, (await Routes(CourseGroup)).Length);
    }

    [Theory]
    [InlineData("GET", "/1")]
    [InlineData("POST", "")]
    [InlineData("PUT", "")]
    [InlineData("DELETE", "/1")]
    [InlineData("POST", "/2/move-up")]
    [InlineData("POST", "/2/move-down")]
    public async Task Every_operation_is_for_Admins_only(string method, string path)
    {
        HttpRequestMessage Request() => new(new HttpMethod(method), Url + path)
        {
            Content = JsonContent.Create(Body("/x", pkid: 1)),
        };
        var anonymous = fixture.CreateClient();
        var editor = fixture.CreateClient();
        editor.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken("Editor"));

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.SendAsync(Request())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.SendAsync(Request())).StatusCode);
    }

    private static async Task AssertConflict(HttpResponseMessage response, string detail)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(detail, (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail);
    }

    [Fact]
    public async Task A_route_can_be_used_only_once()
    {
        var item = await Create("/first");

        await AssertConflict(await _client.PostAsJsonAsync(Url, Body("/courses")), "此路由已被其他選單項目使用。");
        await AssertConflict(
            await _client.PutAsJsonAsync(Url, Body("/courses", pkid: item.Pkid)), "此路由已被其他選單項目使用。");

        Assert.Equal(["/partners", "/course-groups", "/courses", "/first"], await Routes(CourseGroup));
        Assert.Single(await History(item.Pkid));
    }

    [Fact]
    public async Task An_item_needs_an_existing_group()
    {
        var item = await Create("/first");

        await AssertConflict(
            await _client.PostAsJsonAsync(Url, Body("/second", menuGroupId: 999)), "找不到所選的群組，請重新整理。");
        await AssertConflict(
            await _client.PutAsJsonAsync(Url, Body("/first", menuGroupId: 999, pkid: item.Pkid)),
            "找不到所選的群組，請重新整理。");
    }

    [Fact]
    public async Task Update_within_a_group_keeps_the_position_and_audits_the_changed_columns()
    {
        var item = await Create("/first");
        await Create("/second");

        var response = await _client.PutAsJsonAsync(
            Url, Body("/first", labelEn: "Stats", icon: "pi pi-table", isPublic: true, pkid: item.Pkid));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(["/partners", "/course-groups", "/courses", "/first", "/second"], await Routes(CourseGroup));
        var read = (await _client.GetFromJsonAsync<MenuItem>($"{Url}/{item.Pkid}"))!;
        Assert.Equal(("Stats", "pi pi-table", true), (read.LabelEn, read.Icon, read.IsPublic));
        var latest = (await History(item.Pkid))[0];
        Assert.Equal(("Update", "LabelEn,Icon,IsPublic"), (latest.ActionType, latest.ActionDesc));
    }

    [Fact]
    public async Task An_item_moved_to_another_group_is_placed_last_there()
    {
        var item = await Create("/first", AdminGroup);
        await Create("/second");

        await _client.PutAsJsonAsync(Url, Body("/first", CourseGroup, pkid: item.Pkid));

        Assert.Equal(["/partners", "/course-groups", "/courses", "/second", "/first"], await Routes(CourseGroup));
        Assert.DoesNotContain("/first", await Routes(AdminGroup));
        Assert.Contains("MenuGroupId", (await History(item.Pkid))[0].ActionDesc);
    }

    private async Task Grant(string roleId, int itemId)
    {
        // Grants have no API yet, so they are inserted directly.
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            IF NOT EXISTS (SELECT 1 FROM AppRole WHERE RoleId = @roleId)
                INSERT INTO AppRole (RoleId, RoleName) VALUES (@roleId, @roleId);
            INSERT INTO MenuItemRole (MenuItemId, RoleId) VALUES (@itemId, @roleId);
            """, new { roleId, itemId });
    }

    [Fact]
    public async Task Delete_removes_an_item_with_its_grants_and_audits_it()
    {
        var item = await Create("/first");
        await Grant("Editor", item.Pkid);

        var response = await _client.DeleteAsync($"{Url}/{item.Pkid}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(["/partners", "/course-groups", "/courses"], await Routes(CourseGroup));
        Assert.Equal("Delete", (await History(item.Pkid))[0].ActionType);
    }

    // Seeded item 4 is the menu editor itself.
    private const int MenuEditorItem = 4;

    [Fact]
    public async Task The_menu_editor_item_cannot_be_deleted()
    {
        await Grant("Editor", MenuEditorItem);

        await AssertConflict(
            await _client.DeleteAsync($"{Url}/{MenuEditorItem}"), "選單管理項目不可刪除。");

        Assert.Contains("/menus", await Routes(AdminGroup));
        // Its grant survives too.
        var editor = fixture.CreateClient();
        editor.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken("Editor"));
        var menu = (await editor.GetFromJsonAsync<MenuGroup[]>("/api/menu"))!;
        Assert.Contains("/menus", menu.SelectMany(g => g.Items).Select(i => i.Route));
        Assert.Empty(await History(MenuEditorItem));
    }

    [Fact]
    public async Task The_menu_editor_item_keeps_its_route_but_nothing_else_is_locked()
    {
        await AssertConflict(
            await _client.PutAsJsonAsync(Url, Body("/elsewhere", AdminGroup, pkid: MenuEditorItem)),
            "選單管理項目的路由不可變更。");
        Assert.Empty(await History(MenuEditorItem));

        var response = await _client.PutAsJsonAsync(
            Url, Body("/menus", CourseGroup, "選單", "Menus", "pi pi-cog", pkid: MenuEditorItem));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Contains("/menus", await Routes(CourseGroup));
        // Put it back for the other tests.
        await _client.PutAsJsonAsync(Url, Body("/menus", AdminGroup, "選單管理", "Menu", "pi pi-bars", pkid: MenuEditorItem));
        // Coming back puts it last in the group, so its seeded place is restored too.
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("UPDATE MenuItem SET SortOrder = 4 WHERE pkid = @MenuEditorItem", new { MenuEditorItem });
    }

    private Task<HttpResponseMessage> Move(int pkid, string direction) =>
        _client.PostAsync($"{Url}/{pkid}/move-{direction}", null);

    private async Task<string[]> SidebarRoutes(string label) =>
        (await _client.GetFromJsonAsync<MenuGroup[]>("/api/menu"))!
            .Single(g => g.LabelEn == label).Items.Select(i => i.Route).ToArray();

    [Fact]
    public async Task An_item_swaps_places_with_its_neighbour_and_both_are_audited()
    {
        var first = await Create("/first");
        var gone = await Create("/gone");
        var last = await Create("/last");
        // Deleting leaves a gap in the numbering.
        await _client.DeleteAsync($"{Url}/{gone.Pkid}");

        Assert.Equal(HttpStatusCode.NoContent, (await Move(last.Pkid, "up")).StatusCode);

        Assert.Equal(["/partners", "/course-groups", "/courses", "/last", "/first"], await SidebarRoutes("Course"));
        foreach (var pkid in new[] { first.Pkid, last.Pkid })
        {
            var latest = (await History(pkid))[0];
            Assert.Equal(("Update", "SortOrder", "Tester"), (latest.ActionType, latest.ActionDesc, latest.UserName));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await Move(last.Pkid, "down")).StatusCode);

        Assert.Equal(["/partners", "/course-groups", "/courses", "/first", "/last"], await SidebarRoutes("Course"));
    }

    [Fact]
    public async Task An_item_moves_only_within_its_group()
    {
        var last = await Create("/last");

        // The first and the last of the Course group, which has other groups' items on both sides.
        Assert.Equal(HttpStatusCode.NoContent, (await Move(5, "up")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Move(last.Pkid, "down")).StatusCode);

        Assert.Equal(["/partners", "/course-groups", "/courses", "/last"], await Routes(CourseGroup));
        Assert.Equal(["/app-roles", "/app-users", "/publish-statuses", "/menus", "/menu-permissions"], await Routes(AdminGroup));
        Assert.Empty(await History(5));
        Assert.Single(await History(last.Pkid)); // the insert only
    }

    [Fact]
    public async Task An_item_that_does_not_exist_is_not_found()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/999")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body("/x", pkid: 999))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/999")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Move(999, "up")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Move(999, "down")).StatusCode);
    }
}
