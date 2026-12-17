using CMS.API.Models;

namespace CMS.API.Repositories;

public interface ITokenUsageRepository
{
    /// <summary>Replaces the session's usage. False when the session belongs to another user.</summary>
    Task<bool> SaveReportAsync(string userId, TokenUsageReport report, CancellationToken ct = default);

    /// <summary>Daily rows, newest first. <paramref name="onlyUserId"/> limits them to that user.</summary>
    Task<TokenUsageResult> QueryAsync(TokenUsageQuery query, string? onlyUserId, CancellationToken ct = default);

    Task<TokenUsageFilters> GetFiltersAsync(string? onlyUserId, CancellationToken ct = default);
}
