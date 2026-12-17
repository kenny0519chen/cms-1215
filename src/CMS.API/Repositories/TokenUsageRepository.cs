using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>
/// Token usage is written by machines, often, so it is the exception to the Row Audit rule: no RowAudit rows.
/// </summary>
public class TokenUsageRepository(IDbConnectionFactory connectionFactory) : ITokenUsageRepository
{
    public async Task<bool> SaveReportAsync(string userId, TokenUsageReport report, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        CommandDefinition Command(string sql, object? parameters = null) =>
            new(sql, parameters, transaction, cancellationToken: ct);

        // One report at a time: each recalculates totals from other sessions' rows. Released at commit.
        await connection.ExecuteAsync(Command("""
            DECLARE @result int;
            EXEC @result = sp_getapplock @Resource = N'TokenUsage', @LockMode = 'Exclusive';
            IF @result < 0 THROW 50000, 'Could not lock TokenUsage.', 1;
            """));

        var session = new { report.SessionId, userId };
        if (await connection.ExecuteScalarAsync<int>(Command(
                "SELECT COUNT(*) FROM TokenUsageSession WHERE SessionId = @SessionId AND UserId <> @userId", session)) > 0)
            return false;

        // Every daily row this session contributed to, before or after, is recalculated.
        var keys = (await connection.QueryAsync<(DateTime Date, string Project, string Model)>(Command(
            "SELECT UsageDate, Project, Model FROM TokenUsageSession WHERE SessionId = @SessionId", session))).ToList();
        keys.AddRange(report.Entries.Select(e => (e.Date!.Value.ToDateTime(TimeOnly.MinValue), report.Project, e.Model)));

        await connection.ExecuteAsync(Command("DELETE FROM TokenUsageSession WHERE SessionId = @SessionId", session));
        await connection.ExecuteAsync(Command("""
            INSERT INTO TokenUsageSession (SessionId, UsageDate, Model, UserId, Project, InputTokens,
                CacheWrite5mTokens, CacheWrite1hTokens, CacheReadTokens, OutputTokens, HookVersion, ReceivedTime)
            VALUES (@SessionId, @Date, @Model, @userId, @Project, @InputTokens,
                @CacheWrite5mTokens, @CacheWrite1hTokens, @CacheReadTokens, @OutputTokens, @HookVersion, GETDATE())
            """,
            report.Entries.Select(e => new
            {
                report.SessionId, userId, report.Project, report.HookVersion, e.Date, e.Model, e.InputTokens,
                e.CacheWrite5mTokens, e.CacheWrite1hTokens, e.CacheReadTokens, e.OutputTokens,
            })));

        await connection.ExecuteAsync(Command("""
            DELETE FROM TokenUsageDaily
            WHERE UserId = @userId AND UsageDate = @Date AND Project = @Project AND Model = @Model;

            INSERT INTO TokenUsageDaily (UserId, UsageDate, Project, Model, InputTokens,
                CacheWrite5mTokens, CacheWrite1hTokens, CacheReadTokens, OutputTokens, UpdatedTime)
            SELECT @userId, @Date, @Project, @Model, SUM(InputTokens),
                SUM(CacheWrite5mTokens), SUM(CacheWrite1hTokens), SUM(CacheReadTokens), SUM(OutputTokens), GETDATE()
            FROM TokenUsageSession
            WHERE UserId = @userId AND UsageDate = @Date AND Project = @Project AND Model = @Model
            HAVING COUNT(*) > 0;
            """,
            keys.Distinct().Select(k => new { userId, k.Date, k.Project, k.Model })));

        await transaction.CommitAsync(ct);
        return true;
    }

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<TokenUsageResult> QueryAsync(
        TokenUsageQuery query, string? onlyUserId, CancellationToken ct = default)
    {
        var conditions = new List<string>();
        var parameters = new DynamicParameters();
        void Where(string condition, string name, object? value)
        {
            if (value is null or "") return;
            conditions.Add(condition);
            parameters.Add(name, value);
        }
        Where("d.UsageDate >= @DateFrom", "DateFrom", query.DateFrom);
        Where("d.UsageDate <= @DateTo", "DateTo", query.DateTo);
        Where("d.UserId = @UserId", "UserId", onlyUserId ?? query.UserId);
        Where("d.Project = @Project", "Project", query.Project);
        Where("d.Model = @Model", "Model", query.Model);
        var where = conditions.Count == 0 ? "" : "WHERE " + string.Join(" AND ", conditions);

        await using var connection = await connectionFactory.OpenAsync(ct);
        // Prices are per million tokens; the one in force on the usage date applies.
        var rows = (await connection.QueryAsync<TokenUsageRow>(new CommandDefinition($"""
            SELECT d.UsageDate AS [Date], d.UserId, ISNULL(u.UserName, d.UserId) AS UserName, d.Project, d.Model,
                d.InputTokens + d.CacheWrite5mTokens + d.CacheWrite1hTokens + d.CacheReadTokens AS TokensIn,
                d.OutputTokens AS TokensOut,
                CAST((d.InputTokens * p.InputPrice + d.CacheWrite5mTokens * p.CacheWrite5mPrice
                    + d.CacheWrite1hTokens * p.CacheWrite1hPrice + d.CacheReadTokens * p.CacheReadPrice
                    + d.OutputTokens * p.OutputPrice) / 1000000 AS decimal(19, 6)) AS Cost
            FROM TokenUsageDaily d
            LEFT JOIN AppUser u ON u.UserId = d.UserId
            OUTER APPLY (
                SELECT TOP 1 * FROM ModelPrice m
                WHERE m.Model = d.Model AND m.EffectiveDate <= d.UsageDate
                ORDER BY m.EffectiveDate DESC) p
            {where}
            ORDER BY d.UsageDate DESC, d.UserId, d.Project, d.Model
            """, parameters, cancellationToken: ct))).ToList();

        return new TokenUsageResult(rows, new TokenUsageTotals(
            rows.Sum(r => r.TokensIn), rows.Sum(r => r.TokensOut), rows.Sum(r => r.Cost ?? 0),
            rows.Any(r => r.Cost is null)));
    }

    public async Task<TokenUsageFilters> GetFiltersAsync(string? onlyUserId, CancellationToken ct = default)
    {
        const string where = "WHERE (@onlyUserId IS NULL OR d.UserId = @onlyUserId)";
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var results = await connection.QueryMultipleAsync(new CommandDefinition($"""
            SELECT DISTINCT d.UserId, ISNULL(u.UserName, d.UserId) AS UserName
            FROM TokenUsageDaily d LEFT JOIN AppUser u ON u.UserId = d.UserId {where} ORDER BY UserName;
            SELECT DISTINCT d.Project FROM TokenUsageDaily d {where} ORDER BY d.Project;
            SELECT DISTINCT d.Model FROM TokenUsageDaily d {where} ORDER BY d.Model;
            """, new { onlyUserId }, cancellationToken: ct));
        return new TokenUsageFilters(
            await results.ReadAsync<TokenUsageUser>(),
            await results.ReadAsync<string>(),
            await results.ReadAsync<string>());
    }
}
