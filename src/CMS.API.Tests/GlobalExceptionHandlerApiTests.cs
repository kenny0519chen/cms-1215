using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Middleware;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CMS.API.Tests;

public class GlobalExceptionHandlerApiTests(ApiFixture fixture) : IClassFixture<ApiFixture>
{
    // Everything an attacker would like to see; none of it may reach the response.
    private const string Secret = "Server=prod-db;Password=hunter2;SELECT * FROM AppRole";

    private sealed class ThrowingAppRoleRepository : IAppRoleRepository
    {
        private static InvalidOperationException Boom() => new InvalidOperationException(Secret);
        public Task<IEnumerable<AppRole>> GetAllAsync(CancellationToken ct = default) => throw Boom();
        public Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query, CancellationToken ct = default) => throw Boom();
        public Task<AppRole?> GetByIdAsync(string roleId, CancellationToken ct = default) => throw Boom();
        public Task<int> CreateAsync(AppRoleRequest request, CancellationToken ct = default) => throw Boom();
        public Task<bool> UpdateAsync(AppRoleRequest request, CancellationToken ct = default) => throw Boom();
        public Task<bool> DeleteAsync(string roleId, CancellationToken ct = default) => throw Boom();
    }

    private HttpClient ThrowingClient(params string[] roles)
    {
        var client = fixture.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.Replace(ServiceDescriptor.Scoped<IAppRoleRepository, ThrowingAppRoleRepository>()))).CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", ApiFixture.CreateToken(roles));
        return client;
    }

    [Fact]
    public async Task UnhandledException_Returns500WithGenericMessageOnly()
    {
        var response = await ThrowingClient("Admin").GetAsync("/api/app-roles");
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);

        using var json = JsonDocument.Parse(body);
        Assert.Equal(500, json.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(GlobalExceptionHandler.SafeMessage, json.RootElement.GetProperty("detail").GetString());

        Assert.DoesNotContain("hunter2", body);
        Assert.DoesNotContain("SELECT", body);
        Assert.DoesNotContain("Server=", body);
        Assert.DoesNotContain("InvalidOperationException", body);
        Assert.DoesNotContain(" at CMS.", body); // stack frames
        Assert.DoesNotContain("stackTrace", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task UnhandledException_OnWrite_AlsoReturnsGeneric500()
    {
        var response = await ThrowingClient("Admin").PostAsJsonAsync("/api/app-roles", new { roleId = "X", roleName = "X" });
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.DoesNotContain("hunter2", body);
    }

    [Fact]
    public async Task Unauthenticated_StillReturns401_NotCaughtAs500()
    {
        var client = ThrowingClient();
        client.DefaultRequestHeaders.Authorization = null;

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/app-roles")).StatusCode);
    }

    [Fact]
    public async Task Forbidden_StillReturns403_NotCaughtAs500() =>
        Assert.Equal(HttpStatusCode.Forbidden, (await ThrowingClient("Editor").GetAsync("/api/app-roles")).StatusCode);

    [Fact]
    public async Task ValidationFailure_StillReturns400WithErrors()
    {
        var client = fixture.CreateClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new { userId = "helen" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(json.RootElement.TryGetProperty("errors", out _));
    }
}
