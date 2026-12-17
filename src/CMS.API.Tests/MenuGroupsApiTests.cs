using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using Microsoft.AspNetCore.Mvc;
using Dapper;

namespace CMS.API.Tests;

public class MenuGroupsApiTests(MenuApiFixture fixture) : IClassFixture<MenuApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/menu-groups";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the seeded groups and an empty audit trail.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("DELETE FROM MenuGroup WHERE pkid > 4; DELETE FROM RowAudit;");
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<MenuGroup[]> GetTree() => (await _client.GetFromJsonAsync<MenuGroup[]>(Url))!;

    [Fact]
    public async Task The_tree_holds_every_group_in_order_including_empty_ones()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync(
            "INSERT INTO MenuGroup (LabelZh, LabelEn, Icon, SortOrder) VALUES (N'空群組', N'Empty', 'pi pi-box', 0)");

        var tree = await GetTree();

        Assert.Equal(["Empty", "Admin", "Course", "Home", "Report"], tree.Select(g => g.LabelEn));
        Assert.Empty(tree[0].Items);
        Assert.Equal(["/app-roles", "/app-users", "/publish-statuses", "/menus", "/menu-permissions"], tree[1].Items.Select(i => i.Route));
    }

    [Theory]
    [InlineData("GET", "")]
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
            Content = JsonContent.Create(new { pkid = 1, labelZh = "甲", labelEn = "A", icon = "pi pi-box" }),
        };
        var anonymous = fixture.CreateClient();
        var editor = fixture.CreateClient();
        editor.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken("Editor"));

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.SendAsync(Request())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.SendAsync(Request())).StatusCode);
    }

    private static object Body(string labelZh, string labelEn, string icon = "pi pi-box", int pkid = 0) =>
        new { pkid, labelZh, labelEn, icon };

    private async Task<MenuGroup> Create(string labelZh, string labelEn)
    {
        var response = await _client.PostAsJsonAsync(Url, Body(labelZh, labelEn));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<MenuGroup>())!;
    }

    private async Task<RowAuditItem[]> History(int pkid) =>
        (await _client.GetFromJsonAsync<RowAuditItem[]>($"/api/rowaudit?tableName=MenuGroup&pkid={pkid}"))!;

    [Fact]
    public async Task A_new_group_is_placed_last_and_audited()
    {
        var first = await Create("Reports", "Reports");
        var second = await Create("工具", "Tools");

        Assert.Equal(["Admin", "Course", "Home", "Report", "Reports", "Tools"], (await GetTree()).Select(g => g.LabelEn));
        var read = (await _client.GetFromJsonAsync<MenuGroup>($"{Url}/{second.Pkid}"))!;
        Assert.Equal(("工具", "Tools", "pi pi-box"), (read.LabelZh, read.LabelEn, read.Icon));
        var audit = Assert.Single(await History(first.Pkid));
        Assert.Equal(("Insert", "Reports", "Tester"), (audit.ActionType, audit.ActionDesc, audit.UserName));
    }

    [Theory]
    [InlineData("", "A", "pi pi-box")]
    [InlineData("甲", "  ", "pi pi-box")]
    [InlineData("甲", "A", "")]
    [InlineData("一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一", "A", "pi pi-box")]
    public async Task Both_labels_and_an_icon_are_required(string labelZh, string labelEn, string icon)
    {
        var created = await _client.PostAsJsonAsync(Url, Body(labelZh, labelEn, icon));
        var updated = await _client.PutAsJsonAsync(Url, Body(labelZh, labelEn, icon, pkid: 1));

        Assert.Equal(HttpStatusCode.BadRequest, created.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, updated.StatusCode);
        Assert.Equal(4, (await GetTree()).Length);
    }

    [Fact]
    public async Task Update_changes_labels_and_icon_but_not_the_position_and_audits_the_changed_columns()
    {
        var group = await Create("Reports", "Reports");
        await Create("Tools", "Tools");

        var response = await _client.PutAsJsonAsync(Url, Body("Reports", "Stats", "pi pi-table", group.Pkid));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var tree = await GetTree();
        Assert.Equal(["Admin", "Course", "Home", "Report", "Stats", "Tools"], tree.Select(g => g.LabelEn));
        Assert.Equal("pi pi-table", tree[4].Icon);
        var latest = (await History(group.Pkid))[0];
        Assert.Equal(("Update", "LabelEn,Icon"), (latest.ActionType, latest.ActionDesc));
    }

    [Fact]
    public async Task Delete_removes_an_empty_group_and_audits_it()
    {
        var group = await Create("Reports", "Reports");

        var response = await _client.DeleteAsync($"{Url}/{group.Pkid}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(["Admin", "Course", "Home", "Report"], (await GetTree()).Select(g => g.LabelEn));
        Assert.Equal("Delete", (await History(group.Pkid))[0].ActionType);
    }

    [Fact]
    public async Task A_group_with_items_cannot_be_deleted()
    {
        var response = await _client.DeleteAsync($"{Url}/1");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("此群組仍有選單項目，無法刪除。", problem!.Detail);
        Assert.Equal(5, (await GetTree()).Single(g => g.Pkid == 1).Items.Count);
        Assert.Empty(await History(1));
    }

    private Task<HttpResponseMessage> Move(int pkid, string direction) =>
        _client.PostAsync($"{Url}/{pkid}/move-{direction}", null);

    private async Task<string[]> GroupNames() => (await GetTree()).Select(g => g.LabelEn).ToArray();

    [Fact]
    public async Task A_group_swaps_places_with_its_neighbour_and_both_are_audited()
    {
        var first = await Create("甲", "First");
        var gone = await Create("乙", "Gone");
        var last = await Create("丙", "Last");
        // Deleting leaves a gap in the numbering.
        await _client.DeleteAsync($"{Url}/{gone.Pkid}");

        Assert.Equal(HttpStatusCode.NoContent, (await Move(last.Pkid, "up")).StatusCode);

        Assert.Equal(["Admin", "Course", "Home", "Report", "Last", "First"], await GroupNames());
        foreach (var pkid in new[] { first.Pkid, last.Pkid })
        {
            var latest = (await History(pkid))[0];
            Assert.Equal(("Update", "SortOrder", "Tester"), (latest.ActionType, latest.ActionDesc, latest.UserName));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await Move(last.Pkid, "down")).StatusCode);

        Assert.Equal(["Admin", "Course", "Home", "Report", "First", "Last"], await GroupNames());
    }

    [Fact]
    public async Task The_first_group_cannot_move_up_nor_the_last_one_down()
    {
        var last = await Create("甲", "Last");

        Assert.Equal(HttpStatusCode.NoContent, (await Move(1, "up")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Move(last.Pkid, "down")).StatusCode);

        Assert.Equal(["Admin", "Course", "Home", "Report", "Last"], await GroupNames());
        Assert.Empty(await History(1));
        Assert.Single(await History(last.Pkid)); // the insert only
    }

    [Fact]
    public async Task A_group_that_does_not_exist_is_not_found()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/999")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body("甲", "A", pkid: 999))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/999")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Move(999, "up")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Move(999, "down")).StatusCode);
    }
}
