using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/course-groups")]
public class CourseGroupsController(ICourseGroupRepository repository) : ControllerBase
{
    // smallint identity key: anything outside this range cannot exist, so it is a 404.
    private const string IdRoute = "{id:range(1,32767)}";

    private const string InUseMessage = "此課程群組仍被課程或廠商課程群組使用，無法刪除。";

    [HttpGet]
    public Task<IEnumerable<CourseGroup>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<CourseGroup>> Query(CourseGroupQuery query, CancellationToken ct) =>
        repository.QueryAsync(query, ct);

    [HttpGet(IdRoute)]
    [ProducesResponseType<CourseGroup>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CourseGroup>> GetById(short id, CancellationToken ct)
    {
        var group = await repository.GetByIdAsync(id, ct);
        return group is null ? NotFound() : group;
    }

    [HttpPost]
    [ProducesResponseType<CourseGroup>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<CourseGroup>> Create(CourseGroupRequest request, CancellationToken ct)
    {
        var id = await repository.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id }, await repository.GetByIdAsync(id, ct));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(CourseGroupRequest request, CancellationToken ct) =>
        await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();

    [HttpDelete(IdRoute)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(short id, CancellationToken ct)
    {
        try
        {
            return await repository.DeleteAsync(id, ct) switch
            {
                CourseGroupDeleteResult.Deleted => NoContent(),
                CourseGroupDeleteResult.InUse => Problem(statusCode: StatusCodes.Status409Conflict, detail: InUseMessage),
                _ => NotFound(),
            };
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: InUseMessage);
        }
    }
}
