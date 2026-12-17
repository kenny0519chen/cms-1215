using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class CourseGroupRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : ICourseGroupRepository
{
    private const string Table = "CourseGroup";

    private const string SelectSql = "SELECT pkid, Description FROM CourseGroup";

    public Task<IEnumerable<CourseGroup>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new CourseGroupQuery(), ct);

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<IEnumerable<CourseGroup>> QueryAsync(CourseGroupQuery query, CancellationToken ct = default)
    {
        var where = "";
        var parameters = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            where = "WHERE Description LIKE @Keyword";
            parameters.Add("Keyword", SqlLike.Contains(query.Keyword));
        }

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<CourseGroup>(new CommandDefinition(
            $"{SelectSql} {where} ORDER BY pkid DESC", parameters, cancellationToken: ct));
    }

    public async Task<CourseGroup?> GetByIdAsync(short pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<CourseGroup>(new CommandDefinition(
            $"{SelectSql} WHERE pkid = @pkid", new { pkid }, cancellationToken: ct));
    }

    public async Task<short> CreateAsync(CourseGroupRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var pkid = await connection.ExecuteScalarAsync<short>(new CommandDefinition("""
            INSERT INTO CourseGroup (Description) VALUES (@Description);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateAsync(CourseGroupRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid",
            request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<CourseGroupDeleteResult> DeleteAsync(short pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        // The row lock is held until commit, so the checks below and the delete see the same state.
        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, lockRow: true, ct: ct);
        if (row is null) return CourseGroupDeleteResult.NotFound;

        // One statement, so a course added meanwhile cannot be cascaded away.
        var deleted = await connection.ExecuteAsync(new CommandDefinition("""
            DELETE FROM CourseGroup
            WHERE pkid = @pkid AND NOT EXISTS (SELECT 1 FROM Course WHERE CourseGroup_pkid = @pkid)
            """, new { pkid }, transaction, cancellationToken: ct));
        if (deleted == 0) return CourseGroupDeleteResult.InUse;

        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return CourseGroupDeleteResult.Deleted;
    }
}
