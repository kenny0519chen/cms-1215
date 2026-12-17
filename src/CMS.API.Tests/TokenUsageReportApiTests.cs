using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

public class TokenUsageReportApiTests(TokenUsageApiFixture fixture) : IClassFixture<TokenUsageApiFixture>
{
    private const string Url = "/api/token-usage/report";

    private record Developer(string UserId, HttpClient Jwt, HttpClient Hook, int KeyId);

    private async Task<Developer> DeveloperAsync()
    {
        var userId = $"u{Guid.NewGuid():N}";
        await fixture.AddUserAsync(userId);
        var jwt = fixture.ClientFor(userId);
        var created = await (await jwt.PostAsJsonAsync("/api/api-keys", new { name = "pc" }))
            .Content.ReadFromJsonAsync<JsonElement>();
        var hook = fixture.CreateClient();
        hook.DefaultRequestHeaders.Add("X-Api-Key", created.GetProperty("key").GetString());
        return new(userId, jwt, hook, created.GetProperty("pkid").GetInt32());
    }

    private static object Entry(string date = "2026-03-01", string model = "claude-sonnet-5-5", long input = 1, long output = 5) =>
        new { date, model, inputTokens = input, cacheWrite5mTokens = 2, cacheWrite1hTokens = 3, cacheReadTokens = 4, outputTokens = output };

    private static object Report(string sessionId, params object[] entries) =>
        new { sessionId, project = "acme/app", hookVersion = "1.0.0", entries };

    private static string NewSession() => Guid.NewGuid().ToString();

    private async Task<List<(string Date, string Model, long Input, long Output)>> DailyAsync(string userId)
    {
        await using var connection = fixture.CreateConnection();
        return (await connection.QueryAsync<(string, string, long, long)>("""
            SELECT CONVERT(char(10), UsageDate, 23), Model, InputTokens, OutputTokens
            FROM TokenUsageDaily WHERE UserId = @userId ORDER BY UsageDate, Model
            """, new { userId })).ToList();
    }

    private static async Task SendAsync(Developer developer, object report) =>
        Assert.Equal(HttpStatusCode.NoContent, (await developer.Hook.PostAsJsonAsync(Url, report)).StatusCode);

    [Fact]
    public async Task Report_IsStoredPerDateAndModel()
    {
        var dev = await DeveloperAsync();
        await SendAsync(dev, Report(NewSession(), Entry(), Entry("2026-03-02", input: 7)));

        Assert.Equal(
            [("2026-03-01", "claude-sonnet-5-5", 1L, 5L), ("2026-03-02", "claude-sonnet-5-5", 7L, 5L)],
            await DailyAsync(dev.UserId));
    }

    [Fact]
    public async Task Report_StoresTheHookVersion()
    {
        var dev = await DeveloperAsync();
        var session = NewSession();
        await SendAsync(dev, Report(session, Entry()));

        await using var connection = fixture.CreateConnection();
        Assert.Equal("1.0.0", await connection.QuerySingleAsync<string>(
            "SELECT HookVersion FROM TokenUsageSession WHERE SessionId = @session", new { session }));
    }

    [Fact]
    public async Task Resend_ReplacesTheSession_InsteadOfAdding()
    {
        var dev = await DeveloperAsync();
        var session = NewSession();
        await SendAsync(dev, Report(session, Entry(), Entry("2026-03-02")));
        await SendAsync(dev, Report(session, Entry(input: 10)));

        Assert.Equal([("2026-03-01", "claude-sonnet-5-5", 10L, 5L)], await DailyAsync(dev.UserId));
    }

    [Fact]
    public async Task SessionsOfOneUser_AreAddedTogether()
    {
        var dev = await DeveloperAsync();
        var first = NewSession();
        await SendAsync(dev, Report(first, Entry(input: 1)));
        await SendAsync(dev, Report(NewSession(), Entry(input: 2)));
        await SendAsync(dev, Report(first, Entry(input: 4)));

        Assert.Equal([("2026-03-01", "claude-sonnet-5-5", 6L, 10L)], await DailyAsync(dev.UserId));
    }

    [Fact]
    public async Task ConcurrentReports_GiveCorrectTotals()
    {
        var dev = await DeveloperAsync();
        await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => SendAsync(dev, Report(NewSession(), Entry()))));

        Assert.Equal([("2026-03-01", "claude-sonnet-5-5", 8L, 40L)], await DailyAsync(dev.UserId));
    }

    [Fact]
    public async Task AnotherUsersSession_Returns409_AndIsUntouched()
    {
        var owner = await DeveloperAsync();
        var other = await DeveloperAsync();
        var session = NewSession();
        await SendAsync(owner, Report(session, Entry()));

        var response = await other.Hook.PostAsJsonAsync(Url, Report(session, Entry(input: 99)));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal([("2026-03-01", "claude-sonnet-5-5", 1L, 5L)], await DailyAsync(owner.UserId));
        Assert.Empty(await DailyAsync(other.UserId));
    }

    public static TheoryData<string, object[]> InvalidEntries => new()
    {
        { "Entries[1]", [Entry(), Entry("2026-03-02", input: -1)] },
        { "Entries[1]", [Entry(), Entry("2999-01-01")] },
        { "Entries[1]", [Entry(), Entry(model: "CLAUDE-SONNET-5-5")] },
        { "Entries[1]", [Entry(), Entry("2026-03-02", model: "")] },
        { "Entries[1]", [Entry(), Entry("2026-03-02", model: new string('m', 101))] },
        { "Entries[1]", [Entry(), new { date = "2026-03-02", model = "m" }] },
        { "Entries", [] },
        { "Entries[1]", [Entry(), null!] },
        { "Entries[1]", [Entry(), Entry(model: "claude-sonnet-5-5 ")] },
    };

    [Theory]
    [MemberData(nameof(InvalidEntries), DisableDiscoveryEnumeration = true)]
    public async Task InvalidReport_IsRejectedWhole_NamingTheEntry(string errorKey, object[] entries)
    {
        var dev = await DeveloperAsync();

        var response = await dev.Hook.PostAsJsonAsync(Url, Report(NewSession(), entries));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Contains(errors.EnumerateObject(), e => e.Name.Contains(errorKey, StringComparison.OrdinalIgnoreCase));
        Assert.Empty(await DailyAsync(dev.UserId));
    }

    [Fact]
    public async Task UnknownModel_IsAccepted()
    {
        var dev = await DeveloperAsync();
        await SendAsync(dev, Report(NewSession(), Entry(model: "claude-next-9")));
        Assert.Single(await DailyAsync(dev.UserId));
    }

    [Fact]
    public async Task Upload_RecordsWhenTheKeyWasLastUsed()
    {
        var dev = await DeveloperAsync();
        await SendAsync(dev, Report(NewSession(), Entry()));

        var keys = await dev.Jwt.GetFromJsonAsync<List<JsonElement>>("/api/api-keys");
        Assert.NotEqual(JsonValueKind.Null, keys![0].GetProperty("lastUsedTime").ValueKind);
    }

    [Fact]
    public async Task Upload_WithoutAValidKey_Returns401()
    {
        var dev = await DeveloperAsync();
        var report = Report(NewSession(), Entry());

        Assert.Equal(HttpStatusCode.Unauthorized, (await fixture.CreateClient().PostAsJsonAsync(Url, report)).StatusCode);
        // A login token is not a key.
        Assert.Equal(HttpStatusCode.Unauthorized, (await dev.Jwt.PostAsJsonAsync(Url, report)).StatusCode);

        await dev.Jwt.DeleteAsync($"/api/api-keys/{dev.KeyId}");
        Assert.Equal(HttpStatusCode.Unauthorized, (await dev.Hook.PostAsJsonAsync(Url, report)).StatusCode);
    }

    [Fact]
    public async Task Upload_WithTheKeyOfAnInactiveUser_Returns401()
    {
        var dev = await DeveloperAsync();
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("UPDATE AppUser SET IsActive = 0 WHERE UserId = @UserId", new { dev.UserId });

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await dev.Hook.PostAsJsonAsync(Url, Report(NewSession(), Entry()))).StatusCode);
    }

    [Theory]
    [InlineData("/api/api-keys")]
    [InlineData("/api/partners")]
    public async Task AKey_OpensNoOtherEndpoint(string url)
    {
        var dev = await DeveloperAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await dev.Hook.GetAsync(url)).StatusCode);
    }
}
