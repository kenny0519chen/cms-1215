using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class PartnerRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IPartnerRepository
{
    private const string Table = "Partner";

    private const string SelectSql = """
        SELECT pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename
        FROM Partner
        """;

    public Task<IEnumerable<Partner>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new PartnerQuery(), ct);

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<IEnumerable<Partner>> QueryAsync(PartnerQuery query, CancellationToken ct = default)
    {
        var where = "";
        var parameters = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            where = """
                WHERE Name LIKE @Keyword OR AppKey LIKE @Keyword OR NameOnPartnerMenu LIKE @Keyword
                    OR NameOnCourseDetailPage LIKE @Keyword OR ImageFilename LIKE @Keyword
                """;
            parameters.Add("Keyword", SqlLike.Contains(query.Keyword));
        }

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<Partner>(new CommandDefinition(
            $"{SelectSql} {where} ORDER BY DisplayOrder, pkid DESC", parameters, cancellationToken: ct));
    }

    public async Task<Partner?> GetByIdAsync(short pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<Partner>(new CommandDefinition(
            $"{SelectSql} WHERE pkid = @pkid", new { pkid }, cancellationToken: ct));
    }

    public async Task<short> CreateAsync(PartnerRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var pkid = await connection.ExecuteScalarAsync<short>(new CommandDefinition("""
            INSERT INTO Partner
                (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
            VALUES
                (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder,
                 NULLIF(@ImageFilename, ''));
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateAsync(PartnerRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE Partner
            SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
                NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
                ImageFilename = NULLIF(@ImageFilename, '')
            WHERE pkid = @Pkid
            """, request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeleteAsync(short pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, lockRow: true, ct: ct);
        if (row is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM Partner WHERE pkid = @pkid", new { pkid }, transaction, cancellationToken: ct));
        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
