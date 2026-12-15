using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/lookups")]
public class LookupsController(ILookupRepository repository) : ControllerBase
{
    [HttpGet("app-users")]
    public Task<IEnumerable<AppUserLookup>> GetAppUsers(CancellationToken ct) => repository.GetAppUsersAsync(ct);

    [HttpGet("app-roles")]
    public Task<IEnumerable<AppRoleLookup>> GetAppRoles(CancellationToken ct) => repository.GetAppRolesAsync(ct);

    [HttpGet("publish-statuses")]
    public Task<IEnumerable<PublishStatusLookup>> GetPublishStatuses(CancellationToken ct) =>
        repository.GetPublishStatusesAsync(ct);

    [HttpGet("partners")]
    public Task<IEnumerable<PartnerLookup>> GetPartners(CancellationToken ct) => repository.GetPartnersAsync(ct);

    [HttpGet("course-groups")]
    public Task<IEnumerable<CourseGroupLookup>> GetCourseGroups(CancellationToken ct) =>
        repository.GetCourseGroupsAsync(ct);
}
