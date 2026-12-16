using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using CMS.API.Controllers;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;

namespace CMS.API.Tests;

public class ProtectedEndpointsApiTests(ApiFixture fixture) : IClassFixture<ApiFixture>
{
    private const string Url = "/api/app-roles";

    private HttpClient Client(string? token = null)
    {
        var client = fixture.CreateClient();
        if (token is not null) client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static string Sign(string key, DateTime? expires = null, DateTime? notBefore = null) =>
        new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            claims: [new System.Security.Claims.Claim("sub", "tester")],
            notBefore: notBefore ?? DateTime.UtcNow.AddMinutes(-10),
            expires: expires ?? DateTime.UtcNow.AddHours(1),
            signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256)));

    [Fact]
    public async Task ProtectedEndpoint_WithoutToken_Returns401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Client().GetAsync(Url)).StatusCode);

    [Fact]
    public async Task ProtectedEndpoint_WithValidToken_Returns200() =>
        Assert.Equal(HttpStatusCode.OK, (await Client(ApiFixture.CreateToken()).GetAsync("/api/lookups/app-roles")).StatusCode);

    [Theory]
    [InlineData("not-a-jwt")]
    [InlineData("")]
    public async Task ProtectedEndpoint_WithMalformedToken_Returns401(string token) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Client(token.Length == 0 ? "x" : token).GetAsync(Url)).StatusCode);

    [Fact]
    public async Task ProtectedEndpoint_WithTokenSignedByAnotherKey_Returns401() =>
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await Client(Sign("another-key-another-key-1234567890-abc")).GetAsync(Url)).StatusCode);

    [Fact]
    public async Task ProtectedEndpoint_WithExpiredToken_Returns401() =>
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await Client(Sign(ApiFixture.SigningKey, DateTime.UtcNow.AddHours(-2), DateTime.UtcNow.AddHours(-3))).GetAsync(Url)).StatusCode);

    [Theory]
    [InlineData("GET", "/api/courses")]
    [InlineData("GET", "/api/partners")]
    [InlineData("GET", "/api/app-users")]
    [InlineData("GET", "/api/lookups/publish-statuses")]
    [InlineData("GET", "/api/featured-promo-items")]
    public async Task OtherControllers_WithoutToken_Return401(string method, string url) =>
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await Client().SendAsync(new HttpRequestMessage(new HttpMethod(method), url))).StatusCode);

    [Theory]
    [InlineData("/api/app-roles")]
    [InlineData("/api/app-users")]
    [InlineData("/api/publish-statuses")]
    public async Task AdminEndpoints_WithNonAdminToken_Return403(string url) =>
        Assert.Equal(HttpStatusCode.Forbidden, (await Client(ApiFixture.CreateToken("Editor")).GetAsync(url)).StatusCode);

    [Theory]
    [InlineData("/api/app-roles")]
    [InlineData("/api/app-users")]
    public async Task AdminEndpoints_WithAdminToken_Return200(string url) =>
        Assert.Equal(HttpStatusCode.OK, (await Client(ApiFixture.CreateToken("Editor", "Admin")).GetAsync(url)).StatusCode);

    [Fact]
    public async Task AdminEndpoints_WithNoRoleToken_Return403() =>
        Assert.Equal(HttpStatusCode.Forbidden, (await Client(ApiFixture.CreateToken()).GetAsync("/api/app-roles")).StatusCode);

    [Fact]
    public async Task LookupEndpoints_AreOpenToNonAdmins() =>
        Assert.Equal(HttpStatusCode.OK, (await Client(ApiFixture.CreateToken("Editor")).GetAsync("/api/lookups/app-roles")).StatusCode);

    [Fact]
    public async Task Login_WithoutToken_IsAnonymous()
    {
        // 400 (not 401) shows the request got past authorization and reached model validation.
        var response = await Client().PostAsJsonAsync("/api/auth/login", new { userId = "helen" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public void AuthController_IsMarkedAnonymous_AndNoOtherControllerIs()
    {
        var controllers = typeof(AuthController).Assembly.GetTypes()
            .Where(t => typeof(Microsoft.AspNetCore.Mvc.ControllerBase).IsAssignableFrom(t) && !t.IsAbstract);
        foreach (var controller in controllers)
        {
            var anonymous = controller.GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Length > 0
                || controller.GetMethods().Any(m => m.GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Length > 0);
            Assert.Equal(controller == typeof(AuthController), anonymous);
        }
    }
}
