using CMS.API.Models;

namespace CMS.API.Repositories;

/// <summary>How an update or delete of a menu item ended.</summary>
public enum MenuItemChange
{
    Done,
    NotFound,

    /// <summary>Refused: the menu editor's own item cannot be deleted or re-routed. Nothing was changed.</summary>
    Protected,
}

public enum MenuMoveDirection
{
    Up,
    Down,
}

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

    /// <summary>
    /// Swaps a group with its neighbour; the first cannot go up nor the last down, which changes nothing.
    /// False when there is no such group.
    /// </summary>
    Task<bool> MoveGroupAsync(int pkid, MenuMoveDirection direction, CancellationToken ct = default);

    /// <summary>The same for an item among those of its group.</summary>
    Task<bool> MoveItemAsync(int pkid, MenuMoveDirection direction, CancellationToken ct = default);

    /// <summary>One item; null when there is none.</summary>
    Task<MenuItem?> GetItemAsync(int pkid, CancellationToken ct = default);

    /// <summary>Adds an item after all the others of its group and returns its pkid.</summary>
    Task<int> CreateItemAsync(MenuItemRequest request, CancellationToken ct = default);

    /// <summary>The position is kept within the group; an item that changes group goes last in the new one.</summary>
    Task<MenuItemChange> UpdateItemAsync(MenuItemRequest request, CancellationToken ct = default);

    /// <summary>Removes the item and its role grants.</summary>
    Task<MenuItemChange> DeleteItemAsync(int pkid, CancellationToken ct = default);

    /// <summary>The pkids of the items granted to the role; null when there is no such role.</summary>
    Task<IEnumerable<int>?> GetGrantsAsync(string roleId, CancellationToken ct = default);

    /// <summary>
    /// Replaces the role's grants; false when there is no such role. An item that does not exist fails on the
    /// foreign key and nothing changes. Grants are n-n links, so no audit row is written.
    /// </summary>
    Task<bool> SaveGrantsAsync(string roleId, IReadOnlyCollection<int> menuItemIds, CancellationToken ct = default);
}
