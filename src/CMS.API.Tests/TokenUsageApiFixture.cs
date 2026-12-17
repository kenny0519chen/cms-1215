using System.Net.Http.Headers;
using CMS.API.Data;
using Dapper;

namespace CMS.API.Tests;

/// <summary>auth.sql, menu.sql and usage.sql, plus helpers to sign in as a given AppUser.</summary>
public class TokenUsageApiFixture : ApiFixture
{
    protected override IReadOnlyList<string> Scripts => ["auth.sql", "menu.sql", "usage.sql"];

    public async Task AddUserAsync(string userId, bool isActive = true)
    {
        await using var connection = CreateConnection();
        await connection.ExecuteAsync("""
            IF NOT EXISTS (SELECT 1 FROM AppUser WHERE UserId = @userId)
                INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (@userId, @name, @isActive, N'x')
            """, new { userId, name = userId + " name", isActive });
    }

    public HttpClient ClientFor(string userId, params string[] roles)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", JwtTokenFactory.Create(
            $$"""{"symmetricSecurityKey":"{{SigningKey}}"}""", userId, userId + " name", roles));
        return client;
    }
}
