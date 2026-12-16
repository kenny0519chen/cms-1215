using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/app-users")]
public class AppUsersController(IAppUserRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<AppUser>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<AppUser>> Query(AppUserQuery query, CancellationToken ct) => repository.QueryAsync(query, ct);

    [HttpGet("{id}")]
    [ProducesResponseType<AppUser>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AppUser>> GetById(string id, CancellationToken ct)
    {
        var user = await repository.GetByIdAsync(id, ct);
        return user is null ? NotFound() : user;
    }

    [HttpPost]
    [ProducesResponseType<AppUser>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<AppUser>> Create(AppUserRequest request, CancellationToken ct)
    {
        request.UserId = request.UserId.Trim();
        try
        {
            await repository.CreateAsync(request, ct);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: $"使用者代碼「{request.UserId}」已存在。");
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return UnknownRole();
        }
        catch (DefaultPasswordNotConfiguredException)
        {
            return Problem(statusCode: StatusCodes.Status500InternalServerError, detail: "系統未設定預設密碼，無法新增使用者。");
        }

        var user = await repository.GetByIdAsync(request.UserId, ct);
        return CreatedAtAction(nameof(GetById), new { id = request.UserId }, user);
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(AppUserRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return UnknownRole();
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
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: "此使用者仍有角色，請先移除角色再刪除。");
        }
    }

    private ObjectResult UnknownRole() =>
        Problem(statusCode: StatusCodes.Status400BadRequest, detail: "所選的角色不存在。");
}
