using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IMenuRepository
{
    /// <summary>
    /// The menu as a user with these roles sees it: every item for Admin, otherwise the public items plus those
    /// granted to any of the roles. Groups without a visible item are left out.
    /// </summary>
    Task<IEnumerable<MenuGroup>> GetForRolesAsync(IReadOnlyCollection<string> roleIds, CancellationToken ct = default);
}
