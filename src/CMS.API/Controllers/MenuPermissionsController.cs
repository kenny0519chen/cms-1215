using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>Which menu items each AppRole is granted. Display only: a grant gives no access to the page.</summary>
[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/menu-permissions")]
public class MenuPermissionsController(IMenuRepository repository) : ControllerBase
{
    /// <summary>The pkids of the items granted to the role. Items visible to all are not listed unless granted.</summary>
    [HttpGet("{roleId}")]
    [ProducesResponseType<IEnumerable<int>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IEnumerable<int>>> Get(string roleId, CancellationToken ct)
    {
        var grants = await repository.GetGrantsAsync(roleId, ct);
        return grants is null ? NotFound() : Ok(grants);
    }

    /// <summary>Replaces the role's grants as a whole.</summary>
    [HttpPut("{roleId}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Save(string roleId, MenuPermissionRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.SaveGrantsAsync(roleId, request.MenuItemIds!, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: "部分選單項目已不存在，請重新整理。");
        }
    }
}
