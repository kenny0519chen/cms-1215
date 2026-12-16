using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IMenuRepository
{
    /// <summary>
    /// The menu as a user with these roles sees it: every item for Admin, otherwise the public items plus those
    /// granted to any of the roles. Groups without a visible item are left out.
    /// </summary>
    Task<IEnumerable<MenuGroup>> GetForRolesAsync(IReadOnlyCollection<string> roleIds, CancellationToken ct = default);

    /// <summary>Every group with all its items, empty groups included, in display order.</summary>
    Task<IEnumerable<MenuGroup>> GetTreeAsync(CancellationToken ct = default);

    /// <summary>One group of the tree; null when there is none.</summary>
    Task<MenuGroup?> GetGroupAsync(int pkid, CancellationToken ct = default);

    /// <summary>Adds a group after all the others and returns its pkid.</summary>
    Task<int> CreateGroupAsync(MenuGroupRequest request, CancellationToken ct = default);

    /// <summary>False when there is no such group. The position is kept.</summary>
    Task<bool> UpdateGroupAsync(MenuGroupRequest request, CancellationToken ct = default);

    /// <summary>False when there is no such group. A group with items fails on the foreign key.</summary>
    Task<bool> DeleteGroupAsync(int pkid, CancellationToken ct = default);
}
