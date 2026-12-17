using System.Text.RegularExpressions;
using Dapper;

namespace CMS.API.Tests;

public partial class UsageScriptTests(TokenUsageApiFixture fixture) : IClassFixture<TokenUsageApiFixture>
{
    [GeneratedRegex(@"^\s*GO\s*$", RegexOptions.Multiline)]
    private static partial Regex BatchSeparator();

    [Fact]
    public async Task Script_CanRunAgain_WithoutDuplicatingPricesOrTheMenuItem()
    {
        await using var connection = fixture.CreateConnection();
        await connection.OpenAsync();
        const string counts = "SELECT (SELECT COUNT(*) FROM ModelPrice), (SELECT COUNT(*) FROM MenuItem WHERE Route = '/token-usage')";
        var before = await connection.QuerySingleAsync<(int Prices, int Items)>(counts);

        var script = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "usage.sql"));
        foreach (var batch in BatchSeparator().Split(script))
            if (!string.IsNullOrWhiteSpace(batch) && !batch.Contains("USE [CMS]"))
                await connection.ExecuteAsync(batch);

        Assert.Equal(1, before.Items);
        Assert.Equal(before, await connection.QuerySingleAsync<(int, int)>(counts));
    }
}
