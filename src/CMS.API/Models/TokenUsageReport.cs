using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>One session's cumulative usage, as the hook sends it. Dates are Taipei dates.</summary>
public class TokenUsageReport
{
    [Required, StringLength(100)]
    public string SessionId { get; set; } = "";

    [Required, StringLength(200)]
    public string Project { get; set; } = "";

    [Required, StringLength(20)]
    public string HookVersion { get; set; } = "";

    [Required, MinLength(1)]
    public List<TokenUsageEntry> Entries { get; set; } = [];
}

/// <summary>Nullable, so that a missing value is rejected instead of being read as zero.</summary>
public class TokenUsageEntry
{
    // Far above any real session, and low enough that sums stay inside bigint.
    private const long Max = 1_000_000_000_000;

    [Required]
    public DateOnly? Date { get; set; }

    [Required, StringLength(100)]
    public string Model { get; set; } = "";

    [Required, Range(0, Max)]
    public long? InputTokens { get; set; }

    [Required, Range(0, Max)]
    public long? CacheWrite5mTokens { get; set; }

    [Required, Range(0, Max)]
    public long? CacheWrite1hTokens { get; set; }

    [Required, Range(0, Max)]
    public long? CacheReadTokens { get; set; }

    [Required, Range(0, Max)]
    public long? OutputTokens { get; set; }
}
