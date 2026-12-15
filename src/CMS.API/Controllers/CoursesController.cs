using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/courses")]
public class CoursesController(ICourseRepository repository) : ControllerBase
{
    private const string IdRoute = "{id:min(1)}";

    private const string InUseMessage = "此課程仍被認證、職類、常見問題、相關連結或熱門課程使用，無法刪除。";
    private const string MissingParentMessage = "所選的原廠、課程群組或上架狀態不存在。";

    [HttpGet]
    public Task<IEnumerable<CourseListItem>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<CourseListItem>> Query(CourseQuery query, CancellationToken ct) =>
        repository.QueryAsync(query, ct);

    [HttpGet(IdRoute)]
    [ProducesResponseType<Course>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<Course>> GetById(int id, CancellationToken ct)
    {
        var course = await repository.GetByIdAsync(id, ct);
        return course is null ? NotFound() : course;
    }

    [HttpPost]
    [ProducesResponseType<Course>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<Course>> Create(CourseRequest request, CancellationToken ct)
    {
        try
        {
            var id = await repository.CreateAsync(request, ct);
            return CreatedAtAction(nameof(GetById), new { id }, await repository.GetByIdAsync(id, ct));
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, detail: MissingParentMessage);
        }
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(CourseRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, detail: MissingParentMessage);
        }
    }

    [HttpDelete(IdRoute)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        try
        {
            return await repository.DeleteAsync(id, ct) switch
            {
                CourseDeleteResult.Deleted => NoContent(),
                CourseDeleteResult.InUse => Problem(statusCode: StatusCodes.Status409Conflict, detail: InUseMessage),
                _ => NotFound(),
            };
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: InUseMessage);
        }
    }
}
