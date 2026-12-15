using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class CourseGroupRepository(IDbConnectionFactory connectionFactory) : ICourseGroupRepository
{
    private const string SelectSql = "SELECT pkid, Description FROM CourseGroup";

    public Task<IEnumerable<CourseGroup>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new CourseGroupQuery(), ct);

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
        return await connection.ExecuteScalarAsync<short>(new CommandDefinition("""
            INSERT INTO CourseGroup (Description) VALUES (@Description);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, request, cancellationToken: ct));
    }

    public async Task<bool> UpdateAsync(CourseGroupRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid",
            request, cancellationToken: ct)) > 0;
    }

    public async Task<CourseGroupDeleteResult> DeleteAsync(short pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        // One statement, so a course added meanwhile cannot be cascaded away.
        var deleted = await connection.ExecuteAsync(new CommandDefinition("""
            DELETE FROM CourseGroup
            WHERE pkid = @pkid AND NOT EXISTS (SELECT 1 FROM Course WHERE CourseGroup_pkid = @pkid)
            """, new { pkid }, cancellationToken: ct));
        if (deleted > 0)
            return CourseGroupDeleteResult.Deleted;

        var exists = await connection.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT CASE WHEN EXISTS (SELECT 1 FROM CourseGroup WHERE pkid = @pkid) THEN 1 ELSE 0 END",
            new { pkid }, cancellationToken: ct));
        return exists ? CourseGroupDeleteResult.InUse : CourseGroupDeleteResult.NotFound;
    }
}
