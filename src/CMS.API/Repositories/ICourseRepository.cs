using CMS.API.Models;

namespace CMS.API.Repositories;

public enum CourseDeleteResult { Deleted, NotFound, InUse }

public interface ICourseRepository
{
    Task<IEnumerable<CourseListItem>> GetAllAsync(CancellationToken ct = default);
    Task<IEnumerable<CourseListItem>> QueryAsync(CourseQuery query, CancellationToken ct = default);
    Task<Course?> GetByIdAsync(int pkid, CancellationToken ct = default);
    Task<int> CreateAsync(CourseRequest request, CancellationToken ct = default);
    Task<bool> UpdateAsync(CourseRequest request, CancellationToken ct = default);
    Task<CourseDeleteResult> DeleteAsync(int pkid, CancellationToken ct = default);
}
