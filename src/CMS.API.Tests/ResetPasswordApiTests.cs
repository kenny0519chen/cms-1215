using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Dapper;

namespace CMS.API.Tests;

public class ResetPasswordApiTests(ApiFixture fixture) : IClassFixture<ApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/auth/reset-password";
    private const string DefaultPassword = "Def@ult-Pw-2026";
    private const string AbcHash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    public Task InitializeAsync() => Execute($$"""
        DELETE FROM AppUserRole; DELETE FROM AppRole; DELETE FROM AppUser;
        UPDATE SysConfig SET configValue =
            N'{"symmetricSecurityKey":"{{ApiFixture.SigningKey}}","defaultPassword":"{{DefaultPassword}}"}'
            WHERE configKey = N'appConfig';
        INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime) VALUES
            (N'helen', N'海倫', 1, N'{{AbcHash}}', '2020-01-01'),
            (N'bob', N'Bob', 1, N'{{AbcHash}}', '2020-01-01');
        """);

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task Execute(string sql)
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync(sql);
    }

    private static string Sha256Hex(string value) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private HttpClient ClientWith(params string[] roles)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken(roles));
        return client;
    }

    private async Task<(string Hash, DateTime? Updated)> PasswordOf(string userId)
    {
        await using var connection = fixture.CreateConnection();
        return await connection.QuerySingleAsync<(string Hash, DateTime? Updated)>(
            "SELECT PasswordHash AS Hash, PasswordUpdatedTime AS Updated FROM AppUser WHERE UserId = @userId", new { userId });
    }

    [Theory]
    [InlineData("Editor")]
    [InlineData("User", "Editor")]
    public async Task ResetPassword_NonAdmin_Returns403AndChangesNothing(params string[] roles)
    {
        var response = await ClientWith(roles).PostAsJsonAsync(Url, new { userId = "helen" });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal((AbcHash, new DateTime(2020, 1, 1)), await PasswordOf("helen"));
    }

    [Fact]
    public async Task ResetPassword_NoRoleToken_Returns403()
    {
        var response = await ClientWith().PostAsJsonAsync(Url, new { userId = "helen" });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("helen")).Hash);
    }

    [Fact]
    public async Task ResetPassword_WithoutToken_Returns401()
    {
        var response = await fixture.CreateClient().PostAsJsonAsync(Url, new { userId = "helen" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("helen")).Hash);
    }

    [Fact]
    public async Task ResetPassword_Admin_SetsHashOfSysConfigDefaultAndUpdatedTime()
    {
        var before = DateTime.Now.AddMinutes(-1);

        var response = await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "helen" });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var (hash, updated) = await PasswordOf("helen");
        Assert.Equal(Sha256Hex(DefaultPassword), hash, ignoreCase: true);
        Assert.InRange(updated!.Value, before, DateTime.Now.AddMinutes(1));
        Assert.Equal((AbcHash, new DateTime(2020, 1, 1)), await PasswordOf("bob")); // other users untouched
    }

    [Fact]
    public async Task ResetPassword_ReadsDefaultFromSysConfigAtRuntime()
    {
        await Execute("""
            UPDATE SysConfig SET configValue = REPLACE(configValue, N'Def@ult-Pw-2026', N'Changed-Pw-1!')
            WHERE configKey = N'appConfig'
            """);

        await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "helen" });

        Assert.Equal(Sha256Hex("Changed-Pw-1!"), (await PasswordOf("helen")).Hash, ignoreCase: true);
    }

    [Fact]
    public async Task ResetPassword_UnknownUser_Returns404()
    {
        var response = await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "ghost" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task ResetPassword_UserIdMustMatchExactly()
    {
        var response = await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "HELEN" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("helen")).Hash);
    }

    [Fact]
    public async Task ResetPassword_MissingUserId_Returns400()
    {
        var response = await ClientWith("Admin").PostAsJsonAsync(Url, new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ResetPassword_NoDefaultPasswordConfigured_Returns500AndChangesNothing()
    {
        await Execute($$"""UPDATE SysConfig SET configValue = N'{"symmetricSecurityKey":"{{ApiFixture.SigningKey}}"}' WHERE configKey = N'appConfig'""");

        var response = await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "helen" });

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("helen")).Hash);
    }

    [Fact]
    public async Task ResetPassword_Responses_NeverContainPasswordOrHash()
    {
        var success = await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "helen" });
        var failure = await ClientWith("Admin").PostAsJsonAsync(Url, new { userId = "ghost" });
        var forbidden = await ClientWith("Editor").PostAsJsonAsync(Url, new { userId = "helen" });

        foreach (var response in new[] { success, failure, forbidden })
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain(DefaultPassword, body);
            Assert.DoesNotContain(Sha256Hex(DefaultPassword), body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("hash", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("password", body.Replace("reset-password", ""), StringComparison.OrdinalIgnoreCase);
        }
    }
}
