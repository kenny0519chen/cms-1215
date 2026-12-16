using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/publish-statuses")]
public class PublishStatusesController(IPublishStatusRepository repository) : ControllerBase
{
    // tinyint key: anything outside this range cannot exist, so it is a 404.
    private const string IdRoute = "{id:range(0,255)}";

    [HttpGet]
    public Task<IEnumerable<PublishStatus>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<PublishStatus>> Query(PublishStatusQuery query, CancellationToken ct) =>
        repository.QueryAsync(query, ct);

    [HttpGet(IdRoute)]
    [ProducesResponseType<PublishStatus>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PublishStatus>> GetById(byte id, CancellationToken ct)
    {
        var status = await repository.GetByIdAsync(id, ct);
        return status is null ? NotFound() : status;
    }

    [HttpPost]
    [ProducesResponseType<PublishStatus>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<PublishStatus>> Create(PublishStatusRequest request, CancellationToken ct)
    {
        try
        {
            await repository.CreateAsync(request, ct);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: $"主代碼「{request.Pkid}」已存在。");
        }

        var id = request.Pkid!.Value;
        return CreatedAtAction(nameof(GetById), new { id }, await repository.GetByIdAsync(id, ct));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(PublishStatusRequest request, CancellationToken ct) =>
        await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();

    [HttpDelete(IdRoute)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(byte id, CancellationToken ct)
    {
        try
        {
            return await repository.DeleteAsync(id, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: "此發布狀態仍被課程或活動使用，無法刪除。");
        }
    }
}
