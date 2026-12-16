using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>Maintains the items of the sidebar menu. The tree they sit in comes from <see cref="MenuGroupsController"/>.</summary>
[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/menu-items")]
public class MenuItemsController(IMenuRepository repository) : ControllerBase
{
    [HttpGet("{id:int}")]
    [ProducesResponseType<MenuItem>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MenuItem>> GetById(int id, CancellationToken ct)
    {
        var item = await repository.GetItemAsync(id, ct);
        return item is null ? NotFound() : item;
    }

    [HttpPost]
    [ProducesResponseType<MenuItem>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<MenuItem>> Create(MenuItemRequest request, CancellationToken ct)
    {
        try
        {
            var id = await repository.CreateItemAsync(request, ct);
            return CreatedAtAction(nameof(GetById), new { id }, await repository.GetItemAsync(id, ct));
        }
        catch (SqlException ex) when (ex.IsDuplicateKey() || ex.IsConstraintViolation())
        {
            return Rejected(ex);
        }
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(MenuItemRequest request, CancellationToken ct)
    {
        try
        {
            return Result(await repository.UpdateItemAsync(request, ct), "選單管理項目的路由不可變更。");
        }
        catch (SqlException ex) when (ex.IsDuplicateKey() || ex.IsConstraintViolation())
        {
            return Rejected(ex);
        }
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) =>
        Result(await repository.DeleteItemAsync(id, ct), "選單管理項目不可刪除。");

    /// <summary>Swaps the item with the one above in its group; the first one stays where it is.</summary>
    [HttpPost("{id:int}/move-up")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<IActionResult> MoveUp(int id, CancellationToken ct) => Move(id, MenuMoveDirection.Up, ct);

    /// <summary>Swaps the item with the one below in its group; the last one stays where it is.</summary>
    [HttpPost("{id:int}/move-down")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<IActionResult> MoveDown(int id, CancellationToken ct) => Move(id, MenuMoveDirection.Down, ct);

    private async Task<IActionResult> Move(int id, MenuMoveDirection direction, CancellationToken ct) =>
        await repository.MoveItemAsync(id, direction, ct) ? NoContent() : NotFound();

    private IActionResult Result(MenuItemChange change, string refusal) => change switch
    {
        MenuItemChange.Done => NoContent(),
        MenuItemChange.NotFound => NotFound(),
        _ => Conflict409(refusal),
    };

    /// <summary>A save the database turned down: the route is taken, or the group is gone.</summary>
    private ObjectResult Rejected(SqlException ex) =>
        Conflict409(ex.IsDuplicateKey() ? "此路由已被其他選單項目使用。" : "找不到所選的群組，請重新整理。");

    private ObjectResult Conflict409(string detail) =>
        Problem(statusCode: StatusCodes.Status409Conflict, detail: detail);
}
