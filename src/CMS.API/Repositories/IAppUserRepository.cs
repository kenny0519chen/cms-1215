using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppUserRepository
{
    Task<IEnumerable<AppUser>> GetAllAsync(CancellationToken ct = default);
    Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query, CancellationToken ct = default);
    Task<AppUser?> GetByIdAsync(string userId, CancellationToken ct = default);

    /// <summary>Creates the user with the default password from SysConfig.</summary>
    /// <exception cref="Data.DefaultPasswordNotConfiguredException">There is no usable default password.</exception>
    Task<int> CreateAsync(AppUserRequest request, CancellationToken ct = default);

    /// <summary>
    /// Updates the user matching both Pkid and UserId; the password is not touched. Returns false if there is none.
    /// </summary>
    Task<bool> UpdateAsync(AppUserRequest request, CancellationToken ct = default);

    Task<bool> DeleteAsync(string userId, CancellationToken ct = default);
}
