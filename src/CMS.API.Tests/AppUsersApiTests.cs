using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class AppUsersApiTests(ApiFixture fixture) : IClassFixture<ApiFixture>, IAsyncLifetime
{
    private static readonly string[] RepeatedRoleIds = ["Admin", "Editor", "ADMIN"];
    private static readonly string[] UnknownRoleIds = ["ghost"];
    private static readonly string[] EditorRoleIds = ["Editor"];

    private const string Url = "/api/app-users";

    // SHA-256 of "abc", the published test vector.
    private const string AbcHash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the same data.
    public async Task InitializeAsync()
    {
        await Execute($$"""
            DELETE FROM AppUserRole; DELETE FROM AppRole; DELETE FROM AppUser; DELETE FROM SysConfig;
            INSERT INTO SysConfig (configKey, configValue) VALUES
                (N'appConfig', N'{"siteName":"CMS","defaultPassword":"abc","symmetricSecurityKey":"{{ApiFixture.SigningKey}}"}');
            INSERT INTO AppRole (RoleId, RoleName) VALUES (N'Admin', N'Administrator'), (N'Editor', N'編輯');
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime) VALUES
                (N'miles', N'Miles', 1, N'secret-hash', NULL),
                (N'helen', N'海倫', 1, N'secret-hash', '2026-01-02T03:04:05'),
                (N'old_user', N'Retired', 0, N'secret-hash', NULL);
            INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'helen', N'Admin');
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task Execute(string sql, object? parameters = null)
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync(sql, parameters);
    }

    private async Task<(string Hash, DateTime? Updated)> GetPassword(string userId)
    {
        await using var connection = fixture.CreateConnection();
        return await connection.QuerySingleAsync<(string, DateTime?)>(
            "SELECT PasswordHash, PasswordUpdatedTime FROM AppUser WHERE UserId = @userId", new { userId });
    }

    private async Task<AppUser> GetUser(string id) =>
        (await _client.GetFromJsonAsync<AppUser>($"{Url}/{Uri.EscapeDataString(id)}"))!;

    private async Task<string[]> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AppUser[]>())!.Select(u => u.UserId).ToArray();
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_returns_users_ordered_by_UserId_with_role_count()
    {
        var users = (await _client.GetFromJsonAsync<AppUser[]>(Url))!;

        Assert.Equal(["helen", "miles", "old_user"], users.Select(u => u.UserId));
        Assert.Equal([1, 0, 0], users.Select(u => u.RoleCount));
        Assert.Equal([true, true, false], users.Select(u => u.IsActive));
    }

    [Theory]
    [InlineData("MIL", "miles")] // UserId
    [InlineData("Retired", "old_user")] // UserName
    [InlineData(" 海倫 ", "helen")] // Unicode, trimmed
    [InlineData("_", "old_user")] // LIKE wildcard matched literally
    public async Task Query_filters_by_keyword(string keyword, string expected) =>
        Assert.Equal([expected], await Query(new { keyword }));

    [Theory]
    [InlineData("%")]
    [InlineData("no-such-user")]
    [InlineData("secret-hash")] // the hash is not searchable
    public async Task Query_returns_empty_when_keyword_does_not_match(string keyword) =>
        Assert.Empty(await Query(new { keyword }));

    [Fact]
    public async Task Query_filters_by_active_flag()
    {
        Assert.Equal(["helen", "miles"], await Query(new { isActive = true }));
        Assert.Equal(["old_user"], await Query(new { isActive = false }));
        Assert.Equal(3, (await Query(new { })).Length);
    }

    [Fact]
    public async Task Query_combines_filters_with_and() =>
        Assert.Empty(await Query(new { keyword = "miles", isActive = false }));

    // ---- View ----

    [Fact]
    public async Task GetById_returns_user_with_roles()
    {
        var user = await GetUser("helen");

        Assert.True(user.Pkid > 0);
        Assert.Equal("海倫", user.UserName);
        Assert.True(user.IsActive);
        Assert.Equal(new DateTime(2026, 1, 2, 3, 4, 5), user.PasswordUpdatedTime);
        Assert.Equal(1, user.RoleCount);
        var role = Assert.Single(user.Roles);
        Assert.Equal(("Admin", "Administrator"), (role.RoleId, role.RoleName));
    }

    [Fact]
    public async Task GetById_returns_404_for_unknown_user() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/nope")).StatusCode);

    [Fact]
    public async Task Responses_never_contain_the_password_hash()
    {
        var created = await _client.PostAsJsonAsync(Url, new { userId = "new", userName = "New", isActive = true });
        var query = await _client.PostAsJsonAsync($"{Url}/query", new { });
        string[] bodies =
        [
            await _client.GetStringAsync(Url),
            await _client.GetStringAsync($"{Url}/helen"),
            await query.Content.ReadAsStringAsync(),
            await created.Content.ReadAsStringAsync(),
        ];

        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.All(bodies, body =>
        {
            Assert.Contains("userId", body);
            Assert.DoesNotContain("passwordHash", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("secret-hash", body);
            Assert.DoesNotContain(AbcHash, body);
        });
    }

    // ---- Add ----

    [Fact]
    public async Task Create_persists_user_and_roles()
    {
        var response = await _client.PostAsJsonAsync(Url, new
        {
            userId = " 王 Wang ",
            userName = "小王",
            isActive = false,
            roleIds = RepeatedRoleIds,
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var user = (await _client.GetFromJsonAsync<AppUser>(response.Headers.Location))!;
        Assert.Equal("王 Wang", user.UserId);
        Assert.Equal("小王", user.UserName);
        Assert.False(user.IsActive);
        Assert.Equal(["Admin", "Editor"], user.Roles.Select(r => r.RoleId).Order());
    }

    [Fact]
    public async Task Create_stores_the_hashed_default_password_and_ignores_client_input()
    {
        var response = await _client.PostAsJsonAsync(Url, new
        {
            userId = "new",
            userName = "New",
            isActive = true,
            passwordHash = "injected",
            password = "injected",
            passwordUpdatedTime = "2020-01-01T00:00:00",
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal((AbcHash, null), await GetPassword("new"));
    }

    // Configs that cannot also hold the signing key, so no request could be authenticated: checked directly.
    [Theory]
    [InlineData(null)]
    [InlineData("not json")]
    [InlineData("[]")]
    [InlineData("{}")]
    public void Hash_throws_for_a_config_without_a_default_password(string? config) =>
        Assert.Throws<CMS.API.Data.DefaultPasswordNotConfiguredException>(() => CMS.API.Data.DefaultPassword.Hash(config));

    [Theory]
    [InlineData("")]
    [InlineData(",\"defaultPassword\":\"\"")]
    [InlineData(",\"defaultPassword\":null")]
    [InlineData(",\"defaultPassword\":123")]
    public async Task Create_returns_500_without_a_usable_default_password(string extra)
    {
        // The signing key lives in the same row, so the row must stay a valid object for the token to be accepted.
        var config = $$"""{"symmetricSecurityKey":"{{ApiFixture.SigningKey}}"{{extra}}}""";
        await Execute("UPDATE SysConfig SET configValue = @config WHERE configKey = N'appConfig'", new { config });

        var response = await _client.PostAsJsonAsync(Url, new { userId = "new", userName = "New", isActive = true });

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        // Parsed, because the raw JSON escapes Chinese characters.
        var problem = await response.Content.ReadFromJsonAsync<Microsoft.AspNetCore.Mvc.ProblemDetails>();
        Assert.Contains("預設密碼", problem!.Detail);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/new")).StatusCode);
    }

    [Fact]
    public async Task Create_returns_409_for_duplicate_UserId()
    {
        var response = await _client.PostAsJsonAsync(Url, new { userId = "helen", userName = "Again", isActive = true });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("海倫", (await GetUser("helen")).UserName);
    }

    public static TheoryData<string, string, bool?> InvalidUsers => new()
    {
        { "", "Name", true },
        { "   ", "Name", true },
        { "a/b", "Name", true },
        { new string('x', 201), "Name", true },
        { "Id", "", true },
        { "Id", "   ", true },
        { "Id", new string('x', 201), true },
        { "Id", "Name", null },
    };

    [Theory]
    [MemberData(nameof(InvalidUsers))]
    public async Task Create_returns_400_for_invalid_input(string userId, string userName, bool? isActive)
    {
        var response = await _client.PostAsJsonAsync(Url, new { userId, userName, isActive });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_with_unknown_role_returns_400_and_rolls_back()
    {
        var response = await _client.PostAsJsonAsync(Url,
            new { userId = "new", userName = "New", isActive = true, roleIds = UnknownRoleIds });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/new")).StatusCode);
    }

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_fields_and_roles_but_never_the_password()
    {
        var helen = await GetUser("helen");
        var password = await GetPassword("helen");

        var response = await _client.PutAsJsonAsync(Url, new
        {
            pkid = helen.Pkid,
            userId = "helen",
            userName = "Helen",
            isActive = false,
            roleIds = EditorRoleIds,
            passwordHash = "injected",
            passwordUpdatedTime = "2020-01-01T00:00:00",
        });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var updated = await GetUser("helen");
        Assert.Equal(helen.Pkid, updated.Pkid);
        Assert.Equal("Helen", updated.UserName);
        Assert.False(updated.IsActive);
        Assert.Equal("Editor", Assert.Single(updated.Roles).RoleId);
        Assert.Equal(password, await GetPassword("helen"));
        Assert.Equal("Miles", (await GetUser("miles")).UserName);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url,
            new { pkid = 999999, userId = "helen", userName = "X", isActive = true })).StatusCode);

    [Fact]
    public async Task Update_cannot_rename_UserId()
    {
        var helen = await GetUser("helen");
        var response = await _client.PutAsJsonAsync(Url,
            new { pkid = helen.Pkid, userId = "renamed", userName = "X", isActive = true });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("海倫", (await GetUser("helen")).UserName);
    }

    [Fact]
    public async Task Update_without_active_flag_returns_400()
    {
        var helen = await GetUser("helen");
        var response = await _client.PutAsJsonAsync(Url, new { pkid = helen.Pkid, userId = "helen", userName = "X" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Update_with_unknown_role_returns_400_and_rolls_back()
    {
        var helen = await GetUser("helen");
        var response = await _client.PutAsJsonAsync(Url,
            new { pkid = helen.Pkid, userId = "helen", userName = "X", isActive = true, roleIds = UnknownRoleIds });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var unchanged = await GetUser("helen");
        Assert.Equal("海倫", unchanged.UserName);
        Assert.Equal("Admin", Assert.Single(unchanged.Roles).RoleId);
    }

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_user()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/miles")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/miles")).StatusCode);
    }

    [Fact]
    public async Task Delete_returns_409_when_user_has_roles()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/helen")).StatusCode);
        Assert.Single((await GetUser("helen")).Roles);
    }

    // ---- Lookup ----

    [Fact]
    public async Task AppRole_lookup_is_ordered_by_name()
    {
        await Execute("INSERT INTO AppRole (RoleId, RoleName) VALUES (N'Z', N'Aardvark')");

        var roles = (await _client.GetFromJsonAsync<AppRoleLookup[]>("/api/lookups/app-roles"))!;

        Assert.Equal(["Z", "Admin", "Editor"], roles.Select(r => r.RoleId));
        Assert.Equal("Aardvark", roles[0].RoleName);
    }
}
