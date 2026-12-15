using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/partners")]
public class PartnersController(IPartnerRepository repository) : ControllerBase
{
    // smallint identity key: anything outside this range cannot exist, so it is a 404.
    private const string IdRoute = "{id:range(1,32767)}";

    [HttpGet]
    public Task<IEnumerable<Partner>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<Partner>> Query(PartnerQuery query, CancellationToken ct) =>
        repository.QueryAsync(query, ct);

    [HttpGet(IdRoute)]
    [ProducesResponseType<Partner>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<Partner>> GetById(short id, CancellationToken ct)
    {
        var partner = await repository.GetByIdAsync(id, ct);
        return partner is null ? NotFound() : partner;
    }

    [HttpPost]
    [ProducesResponseType<Partner>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<Partner>> Create(PartnerRequest request, CancellationToken ct)
    {
        var id = await repository.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id }, await repository.GetByIdAsync(id, ct));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(PartnerRequest request, CancellationToken ct) =>
        await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();

    [HttpDelete(IdRoute)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(short id, CancellationToken ct)
    {
        try
        {
            return await repository.DeleteAsync(id, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict,
                detail: "此合作廠商仍被課程、認證、課程群組或活動使用，無法刪除。");
        }
    }
}
