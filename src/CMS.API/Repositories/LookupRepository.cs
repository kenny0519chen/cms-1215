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
}
