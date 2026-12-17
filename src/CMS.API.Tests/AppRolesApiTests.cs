using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

// Deleting a role also clears its menu grants, so the menu tables are needed.
public class AppRolesApiTests(MenuApiFixture fixture) : IClassFixture<MenuApiFixture>, IAsyncLifetime
{
    private static readonly string[] RepeatedUserIds = ["helen", "miles", "HELEN"];
    private static readonly string[] UnknownUserIds = ["ghost"];
    private static readonly string[] MilesUserIds = ["miles"];

    private const string Url = "/api/app-roles";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the same data.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM AppUserRole; DELETE FROM AppRole; DELETE FROM AppUser;
            INSERT INTO AppRole (RoleId, RoleName, PermissionLevel, Description) VALUES
                (N'User', N'一般', 100, NULL),
                (N'Admin', N'Administrator', 1, N'系統管理員'),
                (N'Read_Only', N'Reader', 100, N'50% access');
            INSERT INTO AppUser (UserId, UserName, PasswordHash) VALUES
                (N'helen', N'Helen', N'secret-hash'), (N'miles', N'Miles', N'secret-hash');
            INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'helen', N'Admin');
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<AppRole> GetRole(string id) =>
        (await _client.GetFromJsonAsync<AppRole>($"{Url}/{Uri.EscapeDataString(id)}"))!;

    private async Task<string[]> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AppRole[]>())!.Select(r => r.RoleId).ToArray();
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_returns_roles_ordered_by_RoleId_with_user_count()
    {
        var roles = (await _client.GetFromJsonAsync<AppRole[]>(Url))!;

        Assert.Equal(["Admin", "Read_Only", "User"], roles.Select(r => r.RoleId));
        Assert.Equal([1, 0, 0], roles.Select(r => r.UserCount));
    }

    [Fact]
    public async Task Query_without_filters_returns_everything() =>
        Assert.Equal(["Admin", "Read_Only", "User"], await Query(new { }));

    [Theory]
    [InlineData("adm", "Admin")] // RoleId
    [InlineData("Reader", "Read_Only")] // RoleName
    [InlineData(" 一般 ", "User")] // Unicode, trimmed
    [InlineData("_", "Read_Only")] // LIKE wildcard matched literally
    public async Task Query_filters_by_keyword(string keyword, string expected) =>
        Assert.Equal([expected], await Query(new { keyword }));

    [Theory]
    [InlineData("%")]
    [InlineData("no-such-role")]
    [InlineData("' OR 1=1 --")]
    public async Task Query_returns_empty_when_keyword_does_not_match(string keyword) =>
        Assert.Empty(await Query(new { keyword }));

    [Fact]
    public async Task Query_filters_by_permission_level() =>
        Assert.Equal(["Read_Only", "User"], await Query(new { permissionLevel = 100 }));

    [Fact]
    public async Task Query_combines_filters_with_and()
    {
        Assert.Equal(["User"], await Query(new { keyword = "user", permissionLevel = 100 }));
        Assert.Empty(await Query(new { keyword = "user", permissionLevel = 1 }));
    }

    // ---- View ----

    [Fact]
    public async Task GetById_returns_role_with_users()
    {
        var role = await GetRole("Admin");

        Assert.True(role.Pkid > 0);
        Assert.Equal("Administrator", role.RoleName);
        Assert.Equal(1, role.PermissionLevel);
        Assert.Equal("系統管理員", role.Description);
        Assert.Equal(1, role.UserCount);
        Assert.Equal("Helen", Assert.Single(role.Users).UserName);
    }

    [Fact]
    public async Task GetById_returns_404_for_unknown_role() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/nope")).StatusCode);

    // ---- Add ----

    [Fact]
    public async Task Create_persists_role_and_users()
    {
        var response = await _client.PostAsJsonAsync(Url, new
        {
            roleId = " 編輯 Editor ",
            roleName = "Editor",
            permissionLevel = 50,
            description = "內容編輯",
            userIds = RepeatedUserIds,
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var role = (await _client.GetFromJsonAsync<AppRole>(response.Headers.Location))!;
        Assert.Equal("編輯 Editor", role.RoleId);
        Assert.Equal(50, role.PermissionLevel);
        Assert.Equal("內容編輯", role.Description);
        Assert.Equal(["helen", "miles"], role.Users.Select(u => u.UserId));
    }

    [Fact]
    public async Task Create_defaults_permission_level_to_100()
    {
        await _client.PostAsJsonAsync(Url, new { roleId = "New", roleName = "New" });

        var role = await GetRole("New");
        Assert.Equal(100, role.PermissionLevel);
        Assert.Null(role.Description);
    }

    [Fact]
    public async Task Create_returns_409_for_duplicate_RoleId()
    {
        var response = await _client.PostAsJsonAsync(Url, new { roleId = "Admin", roleName = "Again" });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("Administrator", (await GetRole("Admin")).RoleName);
    }

    public static TheoryData<string, string, string?> InvalidRoles => new()
    {
        { "", "Name", null },
        { "   ", "Name", null },
        { "a/b", "Name", null },
        { new string('x', 201), "Name", null },
        { "Id", "", null },
        { "Id", new string('x', 201), null },
        { "Id", "Name", new string('x', 401) },
    };

    [Theory]
    [MemberData(nameof(InvalidRoles))]
    public async Task Create_returns_400_for_invalid_input(string roleId, string roleName, string? description)
    {
        var response = await _client.PostAsJsonAsync(Url, new { roleId, roleName, description });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_with_unknown_user_returns_400_and_rolls_back()
    {
        var response = await _client.PostAsJsonAsync(Url,
            new { roleId = "Temp", roleName = "Temp", userIds = UnknownUserIds });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/Temp")).StatusCode);
    }

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_fields_and_replaces_users()
    {
        var admin = await GetRole("Admin");

        var response = await _client.PutAsJsonAsync(Url, new
        {
            pkid = admin.Pkid,
            roleId = "Admin",
            roleName = "Boss",
            permissionLevel = 2,
            description = (string?)null,
            userIds = MilesUserIds,
        });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var updated = await GetRole("Admin");
        Assert.Equal(admin.Pkid, updated.Pkid);
        Assert.Equal("Boss", updated.RoleName);
        Assert.Equal(2, updated.PermissionLevel);
        Assert.Null(updated.Description);
        Assert.Equal("miles", Assert.Single(updated.Users).UserId);
        Assert.Equal("一般", (await GetRole("User")).RoleName);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound,
            (await _client.PutAsJsonAsync(Url, new { pkid = 999999, roleId = "Admin", roleName = "X" })).StatusCode);

    [Fact]
    public async Task Update_cannot_rename_RoleId()
    {
        var admin = await GetRole("Admin");
        var response = await _client.PutAsJsonAsync(Url, new { pkid = admin.Pkid, roleId = "Renamed", roleName = "X" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("Administrator", (await GetRole("Admin")).RoleName);
    }

    [Fact]
    public async Task Update_with_unknown_user_returns_400_and_rolls_back()
    {
        var admin = await GetRole("Admin");
        var response = await _client.PutAsJsonAsync(Url,
            new { pkid = admin.Pkid, roleId = "Admin", roleName = "X", userIds = UnknownUserIds });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var unchanged = await GetRole("Admin");
        Assert.Equal("Administrator", unchanged.RoleName);
        Assert.Equal("helen", Assert.Single(unchanged.Users).UserId);
    }

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_role()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/User")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/User")).StatusCode);
    }

    [Fact]
    public async Task Delete_returns_409_when_role_has_users()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/Admin")).StatusCode);
        Assert.Single((await GetRole("Admin")).Users);
    }

    // ---- Lookup / hosting ----

    [Fact]
    public async Task AppUser_lookup_does_not_expose_password_hash()
    {
        var json = await _client.GetStringAsync("/api/lookups/app-users");

        Assert.Contains("helen", json);
        Assert.DoesNotContain("secret-hash", json);
    }

    [Theory]
    [InlineData("http://localhost:4200", true)]
    [InlineData("http://evil.example", false)]
    public async Task Cors_allows_only_localhost(string origin, bool allowed)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, Url);
        request.Headers.Add("Origin", origin);

        var response = await _client.SendAsync(request);
        Assert.Equal(allowed, response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Swagger_document_is_served() =>
        Assert.Contains("/api/app-roles/query", await _client.GetStringAsync("/swagger/v1/swagger.json"));
}
