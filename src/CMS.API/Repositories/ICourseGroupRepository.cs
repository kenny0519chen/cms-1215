using CMS.API.Models;

namespace CMS.API.Repositories;

public enum CourseGroupDeleteResult { Deleted, NotFound, InUse }

public interface ICourseGroupRepository
{
    Task<IEnumerable<CourseGroup>> GetAllAsync(CancellationToken ct = default);
    Task<IEnumerable<CourseGroup>> QueryAsync(CourseGroupQuery query, CancellationToken ct = default);
    Task<CourseGroup?> GetByIdAsync(short pkid, CancellationToken ct = default);
    Task<short> CreateAsync(CourseGroupRequest request, CancellationToken ct = default);
    Task<bool> UpdateAsync(CourseGroupRequest request, CancellationToken ct = default);

    /// <summary>
    /// Refuses to delete a group that a course uses: FK_Course_CourseGroup cascades, so the
    /// database would delete those courses instead of rejecting the delete.
    /// </summary>
    Task<CourseGroupDeleteResult> DeleteAsync(short pkid, CancellationToken ct = default);
}
