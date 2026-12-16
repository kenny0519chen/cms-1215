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

    private async Task<string> IssueToken()
    {
        var response = await Login("helen", "abc");
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<UserProfile>())!.AccessToken;
    }
}
