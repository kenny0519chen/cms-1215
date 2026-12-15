using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class LookupRepository(IDbConnectionFactory connectionFactory) : ILookupRepository
{
    public async Task<IEnumerable<AppUserLookup>> GetAppUsersAsync(CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<AppUserLookup>(new CommandDefinition(
            "SELECT UserId, UserName FROM AppUser ORDER BY UserName, UserId", cancellationToken: ct));
    }

    public async Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync(CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<AppRoleLookup>(new CommandDefinition(
            "SELECT RoleId, RoleName FROM AppRole ORDER BY RoleName, RoleId", cancellationToken: ct));
    }

    public async Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync(CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<PublishStatusLookup>(new CommandDefinition(
            "SELECT pkid, Description FROM PublishStatus ORDER BY pkid", cancellationToken: ct));
    }

    public async Task<IEnumerable<PartnerLookup>> GetPartnersAsync(CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<PartnerLookup>(new CommandDefinition(
            "SELECT pkid, Name FROM Partner ORDER BY DisplayOrder, pkid DESC", cancellationToken: ct));
    }

    public async Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync(CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<CourseGroupLookup>(new CommandDefinition(
            "SELECT pkid, Description FROM CourseGroup ORDER BY Description, pkid", cancellationToken: ct));
    }

    public async Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync(CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<TrainingCenterLookup>(new CommandDefinition(
            "SELECT pkid, Name FROM TrainingCenter ORDER BY DisplayOrder, pkid", cancellationToken: ct));
    }

    public async Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? keyword, CancellationToken ct = default)
    {
        var code = (keyword ?? "").Trim();
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<PromotionLookup>(new CommandDefinition("""
            SELECT TOP (20) pkid, PromoCode
            FROM Promotion2
            WHERE PromoCode LIKE @pattern
            ORDER BY CASE WHEN PromoCode = @code THEN 0 ELSE 1 END, pkid DESC
            """, new { code, pattern = SqlLike.Contains(code) }, cancellationToken: ct));
    }
}
