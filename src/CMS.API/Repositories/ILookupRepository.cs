using CMS.API.Models;

namespace CMS.API.Repositories;

public interface ILookupRepository
{
    Task<IEnumerable<AppUserLookup>> GetAppUsersAsync(CancellationToken ct = default);
    Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync(CancellationToken ct = default);
    Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync(CancellationToken ct = default);
    Task<IEnumerable<PartnerLookup>> GetPartnersAsync(CancellationToken ct = default);
    Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync(CancellationToken ct = default);
    Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync(CancellationToken ct = default);
    Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? keyword, CancellationToken ct = default);
}
