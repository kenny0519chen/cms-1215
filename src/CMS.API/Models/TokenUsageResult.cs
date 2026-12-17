namespace CMS.API.Models;

public class TokenUsageRow
{
    public DateOnly Date { get; set; }
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public string Project { get; set; } = "";
    public string Model { get; set; } = "";
    /// <summary>Input, both cache writes and cache read.</summary>
    public long TokensIn { get; set; }
    public long TokensOut { get; set; }
    /// <summary>Estimated USD at list prices; null when the model has no price for that date.</summary>
    public decimal? Cost { get; set; }
}

public record TokenUsageTotals(long TokensIn, long TokensOut, decimal Cost, bool HasUnpriced);

public record TokenUsageResult(IReadOnlyList<TokenUsageRow> Rows, TokenUsageTotals Totals);

public record TokenUsageUser(string UserId, string UserName);

public record TokenUsageFilters(
    IEnumerable<TokenUsageUser> Users, IEnumerable<string> Projects, IEnumerable<string> Models);
