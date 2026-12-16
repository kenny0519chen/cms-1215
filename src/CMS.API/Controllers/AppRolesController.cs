using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/app-roles")]
public class AppRolesController(IAppRoleRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<AppRole>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<AppRole>> Query(AppRoleQuery query, CancellationToken ct) => repository.QueryAsync(query, ct);

    [HttpGet("{id}")]
    [ProducesResponseType<AppRole>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AppRole>> GetById(string id, CancellationToken ct)
    {
        var role = await repository.GetByIdAsync(id, ct);
        return role is null ? NotFound() : role;
    }

    [HttpPost]
    [ProducesResponseType<AppRole>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AppRole>> Create(AppRoleRequest request, CancellationToken ct)
    {
        request.RoleId = request.RoleId.Trim();
        try
        {
            await repository.CreateAsync(request, ct);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: $"角色代碼「{request.RoleId}」已存在。");
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return UnknownUser();
        }

        var role = await repository.GetByIdAsync(request.RoleId, ct);
        return CreatedAtAction(nameof(GetById), new { id = request.RoleId }, role);
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(AppRoleRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return UnknownUser();
        }
    }

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(string id, CancellationToken ct)
    {
        try
        {
            return await repository.DeleteAsync(id, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: "此角色仍有使用者，請先移除使用者再刪除。");
        }
    }

    private ObjectResult UnknownUser() =>
        Problem(statusCode: StatusCodes.Status400BadRequest, detail: "所選的使用者不存在。");
}
