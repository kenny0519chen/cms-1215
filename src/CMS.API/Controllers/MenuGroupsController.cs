using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>Maintains the groups of the sidebar menu. <see cref="MenuController"/> is what the sidebar reads.</summary>
[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/menu-groups")]
public class MenuGroupsController(IMenuRepository repository) : ControllerBase
{
    /// <summary>The whole menu tree, including empty groups.</summary>
    [HttpGet]
    public Task<IEnumerable<MenuGroup>> GetAll(CancellationToken ct) => repository.GetTreeAsync(ct);

    [HttpGet("{id:int}")]
    [ProducesResponseType<MenuGroup>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MenuGroup>> GetById(int id, CancellationToken ct)
    {
        var group = await repository.GetGroupAsync(id, ct);
        return group is null ? NotFound() : group;
    }

    [HttpPost]
    [ProducesResponseType<MenuGroup>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<MenuGroup>> Create(MenuGroupRequest request, CancellationToken ct)
    {
        var id = await repository.CreateGroupAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id }, await repository.GetGroupAsync(id, ct));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(MenuGroupRequest request, CancellationToken ct) =>
        await repository.UpdateGroupAsync(request, ct) ? NoContent() : NotFound();

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        try
        {
            return await repository.DeleteGroupAsync(id, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: "此群組仍有選單項目，無法刪除。");
        }
    }

    /// <summary>Swaps the group with the one above; the first one stays where it is.</summary>
    [HttpPost("{id:int}/move-up")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<IActionResult> MoveUp(int id, CancellationToken ct) => Move(id, MenuMoveDirection.Up, ct);

    /// <summary>Swaps the group with the one below; the last one stays where it is.</summary>
    [HttpPost("{id:int}/move-down")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<IActionResult> MoveDown(int id, CancellationToken ct) => Move(id, MenuMoveDirection.Down, ct);

    private async Task<IActionResult> Move(int id, MenuMoveDirection direction, CancellationToken ct) =>
        await repository.MoveGroupAsync(id, direction, ct) ? NoContent() : NotFound();
}
