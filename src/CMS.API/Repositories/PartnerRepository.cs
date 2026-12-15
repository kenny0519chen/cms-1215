using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class PartnerRepository(IDbConnectionFactory connectionFactory) : IPartnerRepository
{
    private const string SelectSql = """
        SELECT pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename
        FROM Partner
        """;

    public Task<IEnumerable<Partner>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new PartnerQuery(), ct);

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
        return await connection.ExecuteScalarAsync<short>(new CommandDefinition("""
            INSERT INTO Partner
                (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
            VALUES
                (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder,
                 NULLIF(@ImageFilename, ''));
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, request, cancellationToken: ct));
    }

    public async Task<bool> UpdateAsync(PartnerRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE Partner
            SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
                NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
                ImageFilename = NULLIF(@ImageFilename, '')
            WHERE pkid = @Pkid
            """, request, cancellationToken: ct)) > 0;
    }

    public async Task<bool> DeleteAsync(short pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM Partner WHERE pkid = @pkid", new { pkid }, cancellationToken: ct)) > 0;
    }
}
