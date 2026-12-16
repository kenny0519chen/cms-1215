using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using CMS.API.Models;
using Dapper;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Tests;

public class AuthApiTests(ApiFixture fixture) : IClassFixture<ApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/auth/login";
    private const string Key = "unit-test-signing-key-0123456789abcdef";

    // SHA-256 of "abc", the published test vector.
    private const string AbcHash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    private readonly HttpClient _client = fixture.CreateClient();

    public async Task InitializeAsync() => await Execute($$"""
        DELETE FROM AppUserRole; DELETE FROM AppRole; DELETE FROM AppUser; DELETE FROM SysConfig;
        INSERT INTO SysConfig (configKey, configValue) VALUES
            (N'appConfig', N'{"symmetricSecurityKey":"{{Key}}"}');
        INSERT INTO AppRole (RoleId, RoleName) VALUES (N'Admin', N'Administrator'), (N'Editor', N'編輯');
        INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES
            (N'helen', N'海倫', 1, N'{{AbcHash}}'),
            (N'retired', N'Retired', 0, N'{{AbcHash}}');
        INSERT INTO AppUserRole (UserId, RoleId) VALUES
            (N'helen', N'Admin'), (N'helen', N'Editor'), (N'retired', N'Admin');
        """);

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task Execute(string sql)
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync(sql);
    }

    private Task<HttpResponseMessage> Login(string userId, string password) =>
        _client.PostAsJsonAsync(Url, new LoginRequest { UserId = userId, Password = password });

    [Fact]
    public async Task Login_ValidActiveUser_ReturnsProfileWithToken()
    {
        var response = await Login("helen", "abc");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var profile = (await response.Content.ReadFromJsonAsync<UserProfile>())!;
        Assert.Equal("helen", profile.UserId);
        Assert.Equal("海倫", profile.UserName);
        Assert.False(string.IsNullOrEmpty(profile.AccessToken));
    }

    [Theory]
    [InlineData("helen", "wrong")]      // wrong password
    [InlineData("nobody", "abc")]       // unknown user
    [InlineData("retired", "abc")]      // IsActive = 0
    [InlineData("HELEN", "abc")]        // UserId must match exactly
    public async Task Login_BadCredentials_Returns401WithGenericMessage(string userId, string password)
    {
        var response = await Login(userId, password);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("帳號或密碼錯誤", body);
        Assert.DoesNotContain("abc", body);
    }

    [Fact]
    public async Task Login_FailureMessagesAreIdenticalForEveryReason()
    {
        var bodies = new[] { await Body("helen", "wrong"), await Body("nobody", "abc"), await Body("retired", "abc") };
        Assert.Single(bodies.Distinct());

        async Task<string> Body(string u, string p)
        {
            var response = await Login(u, p);
            return (await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("detail").GetString()!;
        }
    }

    [Fact]
    public async Task Login_MissingFields_Returns400()
    {
        var response = await _client.PostAsJsonAsync(Url, new { userId = "helen" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Login_Token_CarriesUserAndRoleClaims()
    {
        var token = await IssueToken();
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);

        Assert.Equal("helen", jwt.Claims.Single(c => c.Type == "sub").Value);
        Assert.Equal("海倫", jwt.Claims.Single(c => c.Type == "name").Value);
        Assert.Equal(["Admin", "Editor"], jwt.Claims.Where(c => c.Type == "role").Select(c => c.Value).Order());
    }

    [Fact]
    public async Task Login_Token_ExpiresAfter24Hours()
    {
        var before = DateTime.UtcNow;
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(await IssueToken());

        Assert.Equal(TimeSpan.FromHours(24), jwt.ValidTo - jwt.ValidFrom);
        Assert.InRange(jwt.ValidTo, before.AddHours(24).AddSeconds(-5), DateTime.UtcNow.AddHours(24).AddSeconds(5));
    }

    [Fact]
    public async Task Login_Token_IsSignedWithTheSysConfigKey()
    {
        var token = await IssueToken();
        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Key)),
        };
        new JwtSecurityTokenHandler().ValidateToken(token, parameters, out _);

        // A changed key is picked up at runtime: nothing is cached or hard-coded.
        await Execute("""UPDATE SysConfig SET configValue = N'{"symmetricSecurityKey":"another-key-another-key-1234567890"}' WHERE configKey = N'appConfig'""");
        var rotated = await IssueToken();
        Assert.ThrowsAny<SecurityTokenException>(() => new JwtSecurityTokenHandler().ValidateToken(rotated, parameters, out _));
    }

    [Fact]
    public async Task Login_MissingSigningKey_Returns500()
    {
        await Execute("""UPDATE SysConfig SET configValue = N'{"siteName":"CMS"}' WHERE configKey = N'appConfig'""");

        var response = await Login("helen", "abc");

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
    }

    [Fact]
    public async Task Login_TooShortSigningKey_Returns500WithProblemDetail()
    {
        await Execute("""UPDATE SysConfig SET configValue = N'{"symmetricSecurityKey":"short"}' WHERE configKey = N'appConfig'""");

        var response = await Login("helen", "abc");

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Contains("簽章金鑰", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Login_Response_NeverContainsPasswordHash()
    {
        var success = await (await Login("helen", "abc")).Content.ReadAsStringAsync();
        var failure = await (await Login("helen", "wrong")).Content.ReadAsStringAsync();

        foreach (var body in new[] { success, failure })
        {
            Assert.DoesNotContain(AbcHash, body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("passwordHash", body, StringComparison.OrdinalIgnoreCase);
        }
    }

    private const string ProfileUrl = "/api/auth/profile";

    private async Task<HttpClient> SignedInClient()
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", await IssueToken());
        return client;
    }

    private async Task<string?> UserNameOf(string userId)
    {
        await using var connection = fixture.CreateConnection();
        return await connection.QuerySingleOrDefaultAsync<string>(
            "SELECT UserName FROM AppUser WHERE UserId = @userId", new { userId });
    }

    [Fact]
    public async Task UpdateProfile_ChangesUserNameOfTheJwtUser()
    {
        var response = await (await SignedInClient()).PutAsJsonAsync(ProfileUrl, new { userName = "新海倫" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = (await response.Content.ReadFromJsonAsync<ProfileResponse>())!;
        Assert.Equal("helen", saved.UserId);
        Assert.Equal("新海倫", saved.UserName);
        Assert.Equal("新海倫", await UserNameOf("helen"));
        Assert.Equal("Retired", await UserNameOf("retired"));
    }

    [Fact]
    public async Task UpdateProfile_IgnoresUserIdAndRolesInTheBody()
    {
        var response = await (await SignedInClient()).PutAsJsonAsync(ProfileUrl,
            new { userId = "retired", userName = "Hijack", roleIds = new[] { "Editor" }, roles = new[] { "Editor" }, isActive = false });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("helen", (await response.Content.ReadFromJsonAsync<ProfileResponse>())!.UserId);
        Assert.Equal("Hijack", await UserNameOf("helen"));
        Assert.Equal("Retired", await UserNameOf("retired"));

        await using var connection = fixture.CreateConnection();
        Assert.Equal(["Admin", "Editor"],
            (await connection.QueryAsync<string>("SELECT RoleId FROM AppUserRole WHERE UserId = N'helen' ORDER BY RoleId")));
        Assert.Equal(["Admin"],
            (await connection.QueryAsync<string>("SELECT RoleId FROM AppUserRole WHERE UserId = N'retired'")));
        Assert.True(await connection.QuerySingleAsync<bool>("SELECT IsActive FROM AppUser WHERE UserId = N'helen'"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("\t\n")]
    public async Task UpdateProfile_EmptyOrWhitespaceUserName_Returns400AndChangesNothing(string userName)
    {
        var response = await (await SignedInClient()).PutAsJsonAsync(ProfileUrl, new { userName });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("海倫", await UserNameOf("helen"));
    }

    [Fact]
    public async Task UpdateProfile_MissingOrTooLongUserName_Returns400()
    {
        var client = await SignedInClient();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(ProfileUrl, new { })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.PutAsJsonAsync(ProfileUrl, new { userName = new string('x', 201) })).StatusCode);
        Assert.Equal("海倫", await UserNameOf("helen"));
    }

    [Fact]
    public async Task UpdateProfile_TrimsUserName()
    {
        var response = await (await SignedInClient()).PutAsJsonAsync(ProfileUrl, new { userName = "  Helen  " });

        Assert.Equal("Helen", (await response.Content.ReadFromJsonAsync<ProfileResponse>())!.UserName);
        Assert.Equal("Helen", await UserNameOf("helen"));
    }

    [Fact]
    public async Task UpdateProfile_WithoutToken_Returns401AndChangesNothing()
    {
        var response = await _client.PutAsJsonAsync(ProfileUrl, new { userName = "Anon" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("海倫", await UserNameOf("helen"));
    }

    [Fact]
    public async Task UpdateProfile_UserDeletedAfterLogin_Returns404()
    {
        var client = await SignedInClient();
        await Execute("DELETE FROM AppUserRole WHERE UserId = N'helen'; DELETE FROM AppUser WHERE UserId = N'helen'");

        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync(ProfileUrl, new { userName = "Ghost" })).StatusCode);
    }

    private async Task<string> IssueToken()
    {
        var response = await Login("helen", "abc");
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<UserProfile>())!.AccessToken;
    }
}
