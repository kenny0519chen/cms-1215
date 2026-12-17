using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class PublishStatusRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IPublishStatusRepository
{
    private const string Table = "PublishStatus";

    private const string SelectSql =
        "SELECT pkid, Description, IsDraft, IsPublished, IsDiscontinued FROM PublishStatus";

    public Task<IEnumerable<PublishStatus>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new PublishStatusQuery(), ct);

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery query, CancellationToken ct = default)
    {
        var conditions = new List<string>();
        var parameters = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            conditions.Add("Description LIKE @Keyword");
            parameters.Add("Keyword", SqlLike.Contains(query.Keyword));
        }

        if (query.IsDraft is not null)
        {
            conditions.Add("IsDraft = @IsDraft");
            parameters.Add("IsDraft", query.IsDraft);
        }

        if (query.IsPublished is not null)
        {
            conditions.Add("IsPublished = @IsPublished");
            parameters.Add("IsPublished", query.IsPublished);
        }

        if (query.IsDiscontinued is not null)
        {
            conditions.Add("IsDiscontinued = @IsDiscontinued");
            parameters.Add("IsDiscontinued", query.IsDiscontinued);
        }

        var where = conditions.Count > 0 ? $"WHERE {string.Join(" AND ", conditions)}" : "";

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<PublishStatus>(new CommandDefinition(
            $"{SelectSql} {where} ORDER BY pkid", parameters, cancellationToken: ct));
    }

    public async Task<PublishStatus?> GetByIdAsync(byte pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<PublishStatus>(new CommandDefinition(
            $"{SelectSql} WHERE pkid = @pkid", new { pkid }, cancellationToken: ct));
    }

    public async Task CreateAsync(PublishStatusRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        // pkid is not an identity column.
        await connection.ExecuteAsync(new CommandDefinition("""
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
            VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued)
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid!, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
    }

    public async Task<bool> UpdateAsync(PublishStatusRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid!, lockRow: true, ct: ct);
        if (before is null) return false;

        await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE PublishStatus
            SET Description = @Description, IsDraft = @IsDraft,
                IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
            WHERE pkid = @Pkid
            """, request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid!, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeleteAsync(byte pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, lockRow: true, ct: ct);
        if (row is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM PublishStatus WHERE pkid = @pkid", new { pkid }, transaction, cancellationToken: ct));
        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
