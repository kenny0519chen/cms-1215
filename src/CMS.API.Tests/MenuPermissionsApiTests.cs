using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Tests;

public class MenuPermissionsApiTests(MenuApiFixture fixture) : IClassFixture<MenuApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/menu-permissions";

    // Seeded items.
    private const int AppUserItem = 2, PublishStatusItem = 3;

    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts with two roles without grants and an empty audit trail.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM MenuItemRole; DELETE FROM AppRole; DELETE FROM RowAudit;
            INSERT INTO AppRole (RoleId, RoleName) VALUES (N'Editor', N'編輯'), (N'Auditor', N'稽核');
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private Task<HttpResponseMessage> Save(string roleId, params int[] menuItemIds) =>
        _client.PutAsJsonAsync($"{Url}/{roleId}", new { menuItemIds });

    private async Task<int[]> Grants(string roleId) =>
        (await _client.GetFromJsonAsync<int[]>($"{Url}/{roleId}"))!;

    private HttpClient ClientFor(params string[] roles)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken(roles));
        return client;
    }

    private async Task<string[]> MenuRoutes(string role) =>
        (await ClientFor(role).GetFromJsonAsync<MenuGroup[]>("/api/menu"))!
            .SelectMany(g => g.Items).Select(i => i.Route).ToArray();

    [Fact]
    public async Task Saving_replaces_the_roles_grants_as_a_whole()
    {
        await Save("Auditor", AppUserItem);
        Assert.Equal(HttpStatusCode.NoContent, (await Save("Editor", AppUserItem)).StatusCode);

        var response = await Save("Editor", PublishStatusItem, PublishStatusItem);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(new[] { PublishStatusItem }, await Grants("Editor"));
        Assert.Equal(new[] { AppUserItem }, await Grants("Auditor"));
        Assert.Contains("/publish-statuses", await MenuRoutes("Editor"));
        Assert.DoesNotContain("/app-users", await MenuRoutes("Editor"));

        await Save("Editor");
        Assert.Empty(await Grants("Editor"));
    }

    [Fact]
    public async Task A_grant_only_change_writes_no_audit_row()
    {
        await Save("Editor", AppUserItem);
        await Save("Editor");

        await using var connection = fixture.CreateConnection();
        Assert.Equal(0, await connection.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM RowAudit"));
    }

    [Fact]
    public async Task A_role_that_does_not_exist_is_not_found()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/Nobody")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Save("Nobody", AppUserItem)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Save("Nobody")).StatusCode);
    }

    [Fact]
    public async Task An_item_that_is_gone_is_refused_and_the_grants_stay()
    {
        await Save("Editor", AppUserItem);

        var response = await Save("Editor", PublishStatusItem, 999);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(
            "部分選單項目已不存在，請重新整理。",
            (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail);
        Assert.Equal(new[] { AppUserItem }, await Grants("Editor"));
    }

    [Fact]
    public async Task A_save_without_the_item_list_is_rejected_and_the_grants_stay()
    {
        await Save("Editor", AppUserItem);

        var response = await _client.PutAsJsonAsync($"{Url}/Editor", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(new[] { AppUserItem }, await Grants("Editor"));
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("PUT")]
    public async Task Every_operation_is_for_Admins_only(string method)
    {
        HttpRequestMessage Request() => new(new HttpMethod(method), $"{Url}/Editor")
        {
            Content = JsonContent.Create(new { menuItemIds = new[] { AppUserItem } }),
        };

        Assert.Equal(HttpStatusCode.Unauthorized, (await fixture.CreateClient().SendAsync(Request())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await ClientFor("Editor").SendAsync(Request())).StatusCode);
        Assert.Empty(await Grants("Editor"));
    }

    [Fact]
    public async Task Deleting_a_role_without_users_removes_its_grants()
    {
        await Save("Editor", AppUserItem);
        await Save("Auditor", AppUserItem);

        var response = await _client.DeleteAsync("/api/app-roles/Editor");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/Editor")).StatusCode);
        Assert.DoesNotContain("/app-users", await MenuRoutes("Editor"));
        Assert.Equal(new[] { AppUserItem }, await Grants("Auditor"));
    }

    [Fact]
    public async Task A_role_with_users_is_not_deleted_and_keeps_its_grants()
    {
        await Save("Editor", AppUserItem);
        await using (var connection = fixture.CreateConnection())
            await connection.ExecuteAsync("""
                INSERT INTO AppUser (UserId, UserName, PasswordHash) VALUES (N'helen', N'Helen', N'x');
                INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'helen', N'Editor');
                """);
        try
        {
            Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync("/api/app-roles/Editor")).StatusCode);
            Assert.Equal(new[] { AppUserItem }, await Grants("Editor"));
        }
        finally
        {
            await using var connection = fixture.CreateConnection();
            await connection.ExecuteAsync("DELETE FROM AppUserRole; DELETE FROM AppUser;");
        }
    }
}
