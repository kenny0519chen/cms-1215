using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

public class TokenUsageQueryApiTests(TokenUsageApiFixture fixture) : IClassFixture<TokenUsageApiFixture>
{
    private const string Url = "/api/token-usage/query";
    private const long M = 1_000_000;

    private async Task<string> UserAsync()
    {
        var userId = $"u{Guid.NewGuid():N}";
        await fixture.AddUserAsync(userId);
        return userId;
    }

    /// <summary>Uploads one session through the API, with 1M tokens of each kind.</summary>
    private async Task UploadAsync(string userId, string date, string model, string project = "acme/app")
    {
        var jwt = fixture.ClientFor(userId);
        var created = await (await jwt.PostAsJsonAsync("/api/api-keys", new { name = "pc" }))
            .Content.ReadFromJsonAsync<JsonElement>();
        var hook = fixture.CreateClient();
        hook.DefaultRequestHeaders.Add("X-Api-Key", created.GetProperty("key").GetString());
        var entry = new
        {
            date, model, inputTokens = M, cacheWrite5mTokens = M, cacheWrite1hTokens = M, cacheReadTokens = M, outputTokens = M,
        };
        var response = await hook.PostAsJsonAsync("/api/token-usage/report",
            new { sessionId = Guid.NewGuid().ToString(), project, hookVersion = "1", entries = new[] { entry } });
        response.EnsureSuccessStatusCode();
    }

    private static async Task<JsonElement> QueryAsync(HttpClient client, object filters)
    {
        var response = await client.PostAsJsonAsync(Url, filters);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task PriceAsync(string model, string date, decimal each)
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            INSERT INTO ModelPrice (Model, EffectiveDate, InputPrice, CacheWrite5mPrice, CacheWrite1hPrice, CacheReadPrice, OutputPrice)
            VALUES (@model, @date, @each, @each, @each, @each, @each)
            """, new { model, date, each });
    }

    private static List<JsonElement> Rows(JsonElement result) => result.GetProperty("rows").EnumerateArray().ToList();

    [Fact]
    public async Task Row_ShowsTokensInAndOut_AndTheSeededPrice()
    {
        var user = await UserAsync();
        await UploadAsync(user, "2026-03-01", "claude-sonnet-5-5");

        var row = Assert.Single(Rows(await QueryAsync(fixture.ClientFor(user), new { })));

        Assert.Equal("2026-03-01", row.GetProperty("date").GetString());
        Assert.Equal(user + " name", row.GetProperty("userName").GetString());
        Assert.Equal("acme/app", row.GetProperty("project").GetString());
        Assert.Equal(4 * M, row.GetProperty("tokensIn").GetInt64());
        Assert.Equal(M, row.GetProperty("tokensOut").GetInt64());
        // 2 input + 2.50 + 4 cache writes + 0.10 cache read + 10 output.
        Assert.Equal(18.6m, row.GetProperty("cost").GetDecimal());
    }

    [Fact]
    public async Task Cost_UsesThePriceInForceOnTheUsageDate()
    {
        var user = await UserAsync();
        var model = $"m-{Guid.NewGuid():N}";
        await UploadAsync(user, "2026-03-01", model);
        await UploadAsync(user, "2026-03-10", model);
        await PriceAsync(model, "2026-01-01", 1);
        await PriceAsync(model, "2026-03-05", 2);

        var rows = Rows(await QueryAsync(fixture.ClientFor(user), new { }));

        Assert.Equal([("2026-03-10", 10m), ("2026-03-01", 5m)],
            rows.Select(r => (r.GetProperty("date").GetString()!, r.GetProperty("cost").GetDecimal())));
    }

    [Fact]
    public async Task UnpricedUsage_HasNoCost_AndTheTotalSaysSo()
    {
        var user = await UserAsync();
        await UploadAsync(user, "2026-03-01", "claude-sonnet-5-5");
        await UploadAsync(user, "2026-03-02", "claude-next-9");

        var result = await QueryAsync(fixture.ClientFor(user), new { });

        Assert.Equal(JsonValueKind.Null, Rows(result)[0].GetProperty("cost").ValueKind);
        var totals = result.GetProperty("totals");
        Assert.Equal(8 * M, totals.GetProperty("tokensIn").GetInt64());
        Assert.Equal(2 * M, totals.GetProperty("tokensOut").GetInt64());
        Assert.Equal(18.6m, totals.GetProperty("cost").GetDecimal());
        Assert.True(totals.GetProperty("hasUnpriced").GetBoolean());
    }

    [Fact]
    public async Task NonAdmin_SeesOnlyTheirOwnRows_WhateverIsAsked()
    {
        var mine = await UserAsync();
        var theirs = await UserAsync();
        await UploadAsync(mine, "2026-03-01", "claude-sonnet-5-5");
        await UploadAsync(theirs, "2026-03-01", "claude-sonnet-5-5");

        var rows = Rows(await QueryAsync(fixture.ClientFor(mine), new { userId = theirs }));

        Assert.Equal(mine, Assert.Single(rows).GetProperty("userId").GetString());
    }

    [Fact]
    public async Task Admin_FiltersByUserDateProjectAndModel()
    {
        var user = await UserAsync();
        await UploadAsync(user, "2026-03-01", "claude-sonnet-5-5");
        await UploadAsync(user, "2026-03-02", "claude-opus-5-5");
        await UploadAsync(user, "2026-03-03", "claude-sonnet-5-5", "acme/other");
        var admin = fixture.ClientFor(await UserAsync(), "Admin");

        async Task<IEnumerable<string>> Dates(object filters) =>
            Rows(await QueryAsync(admin, filters)).Select(r => r.GetProperty("date").GetString()!);

        Assert.Equal(["2026-03-03", "2026-03-02", "2026-03-01"], await Dates(new { userId = user }));
        Assert.Equal(["2026-03-02"], await Dates(new { userId = user, dateFrom = "2026-03-02", dateTo = "2026-03-02" }));
        Assert.Equal(["2026-03-03"], await Dates(new { userId = user, project = "acme/other" }));
        Assert.Equal(["2026-03-02"], await Dates(new { userId = user, model = "claude-opus-5-5" }));
    }

    [Fact]
    public async Task Filters_OfferOnlyWhatTheUserMaySee()
    {
        var mine = await UserAsync();
        var theirs = await UserAsync();
        await UploadAsync(mine, "2026-03-01", "claude-sonnet-5-5", "acme/mine");
        await UploadAsync(theirs, "2026-03-01", "claude-opus-5-5", "acme/theirs");

        var own = await fixture.ClientFor(mine).GetFromJsonAsync<JsonElement>("/api/token-usage/filters");
        var all = await fixture.ClientFor(mine, "Admin").GetFromJsonAsync<JsonElement>("/api/token-usage/filters");

        Assert.Equal(["acme/mine"], own.GetProperty("projects").EnumerateArray().Select(p => p.GetString()));
        Assert.Equal(["claude-sonnet-5-5"], own.GetProperty("models").EnumerateArray().Select(p => p.GetString()));
        Assert.Equal(mine, Assert.Single(own.GetProperty("users").EnumerateArray()).GetProperty("userId").GetString());
        Assert.Contains("acme/theirs", all.GetProperty("projects").EnumerateArray().Select(p => p.GetString()));
    }
}
