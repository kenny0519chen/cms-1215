using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppRoleRepository
{
    Task<IEnumerable<AppRole>> GetAllAsync(CancellationToken ct = default);
    Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query, CancellationToken ct = default);
    Task<AppRole?> GetByIdAsync(string roleId, CancellationToken ct = default);
    Task<int> CreateAsync(AppRoleRequest request, CancellationToken ct = default);

    /// <summary>Updates the role matching both Pkid and RoleId. Returns false if there is none.</summary>
    Task<bool> UpdateAsync(AppRoleRequest request, CancellationToken ct = default);

    Task<bool> DeleteAsync(string roleId, CancellationToken ct = default);
}
