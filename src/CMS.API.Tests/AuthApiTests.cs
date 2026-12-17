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
    private static readonly string[] SelfGrantedRoles = ["Editor"];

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
            new { userId = "retired", userName = "Hijack", roleIds = SelfGrantedRoles, roles = SelfGrantedRoles, isActive = false });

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

    private const string ChangePasswordUrl = "/api/auth/change-password";

    private static string Sha256Hex(string value) =>
        Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private async Task<(string? Hash, DateTime? Updated)> PasswordOf(string userId)
    {
        await using var connection = fixture.CreateConnection();
        var row = await connection.QuerySingleAsync<(string Hash, DateTime? Updated)>(
            "SELECT PasswordHash AS Hash, PasswordUpdatedTime AS Updated FROM AppUser WHERE UserId = @userId", new { userId });
        return row;
    }

    private async Task<HttpResponseMessage> ChangePassword(string current, string next, string confirm) =>
        await (await SignedInClient()).PostAsJsonAsync(ChangePasswordUrl,
            new { currentPassword = current, newPassword = next, confirmPassword = confirm });

    [Fact]
    public async Task ChangePassword_Valid_SetsHashOfNewPasswordAndUpdatedTime()
    {
        var before = DateTime.Now.AddMinutes(-1);

        var response = await ChangePassword("abc", "NewPass1!", "NewPass1!");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var (hash, updated) = await PasswordOf("helen");
        Assert.Equal(Sha256Hex("NewPass1!"), hash, ignoreCase: true);
        Assert.InRange(updated!.Value, before, DateTime.Now.AddMinutes(1));
        Assert.Equal(AbcHash, (await PasswordOf("retired")).Hash); // other users untouched
        Assert.Equal(HttpStatusCode.OK, (await Login("helen", "NewPass1!")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login("helen", "abc")).StatusCode);
    }

    [Fact]
    public async Task ChangePassword_WrongCurrentPassword_Returns400AndChangesNothing()
    {
        var response = await ChangePassword("wrong", "NewPass1!", "NewPass1!");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var (hash, updated) = await PasswordOf("helen");
        Assert.Equal(AbcHash, hash);
        Assert.Null(updated);
    }

    [Theory]
    [InlineData("Ab1!xyz")]      // 7 characters, all four classes
    [InlineData("abcdefgh")]     // 1 class
    [InlineData("abcdEFGH")]     // 2 classes
    [InlineData("abcd1234")]     // 2 classes
    [InlineData("ABCD!@#$")]     // 2 classes
    [InlineData("12345678")]     // 1 class
    public async Task ChangePassword_WeakNewPassword_Returns400WithMessageAndChangesNothing(string weak)
    {
        var response = await ChangePassword("abc", weak, weak);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("密碼長度至少需 8 碼", await response.Content.ReadAsStringAsync());
        var (hash, updated) = await PasswordOf("helen");
        Assert.Equal(AbcHash, hash);
        Assert.Null(updated);
    }

    [Theory]
    [InlineData("abcdEF12")]     // lower + upper + digit
    [InlineData("abcdEF!!")]     // lower + upper + symbol
    [InlineData("abcd12!!")]     // lower + digit + symbol
    [InlineData("ABCD12!!")]     // upper + digit + symbol
    [InlineData("Ab1!Ab1!")]     // all four
    public async Task ChangePassword_ThreeOrFourClasses_Accepted(string good)
    {
        Assert.Equal(HttpStatusCode.NoContent, (await ChangePassword("abc", good, good)).StatusCode);
        Assert.Equal(Sha256Hex(good), (await PasswordOf("helen")).Hash, ignoreCase: true);
    }

    [Fact]
    public async Task ChangePassword_ConfirmMismatch_Returns400AndChangesNothing()
    {
        var response = await ChangePassword("abc", "NewPass1!", "NewPass1?");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var (hash, updated) = await PasswordOf("helen");
        Assert.Equal(AbcHash, hash);
        Assert.Null(updated);
    }

    [Fact]
    public async Task ChangePassword_MissingFields_Returns400()
    {
        var response = await (await SignedInClient()).PostAsJsonAsync(ChangePasswordUrl, new { currentPassword = "abc" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("helen")).Hash);
    }

    [Fact]
    public async Task ChangePassword_UsesJwtUser_IgnoringUserIdInBody()
    {
        var response = await (await SignedInClient()).PostAsJsonAsync(ChangePasswordUrl,
            new { userId = "retired", currentPassword = "abc", newPassword = "NewPass1!", confirmPassword = "NewPass1!" });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("retired")).Hash);
        Assert.Equal(Sha256Hex("NewPass1!"), (await PasswordOf("helen")).Hash, ignoreCase: true);
    }

    [Fact]
    public async Task ChangePassword_WithoutToken_Returns401AndChangesNothing()
    {
        var response = await _client.PostAsJsonAsync(ChangePasswordUrl,
            new { currentPassword = "abc", newPassword = "NewPass1!", confirmPassword = "NewPass1!" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(AbcHash, (await PasswordOf("helen")).Hash);
    }

    [Fact]
    public async Task ChangePassword_Responses_NeverContainPasswordsOrHashes()
    {
        var failure = await (await ChangePassword("wrong", "NewPass1!", "NewPass1!")).Content.ReadAsStringAsync();
        var success = await (await ChangePassword("abc", "NewPass1!", "NewPass1!")).Content.ReadAsStringAsync();

        foreach (var body in new[] { failure, success })
        {
            Assert.DoesNotContain("NewPass1!", body);
            Assert.DoesNotContain(AbcHash, body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("hash", body, StringComparison.OrdinalIgnoreCase);
        }
    }

    private async Task<string> IssueToken()
    {
        var response = await Login("helen", "abc");
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<UserProfile>())!.AccessToken;
    }
}
