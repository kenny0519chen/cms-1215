using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/featured-promo-items")]
public class FeaturedPromoItemsController(IFeaturedPromoItemRepository repository) : ControllerBase
{
    private const string IdRoute = "{id:min(1)}";

    private const string SlotTakenMessage = "此日期與上課地點的順位已有資料，請重新整理後再試。";
    private const string MissingParentMessage = "所選的上課地點或促銷代碼不存在。";

    [HttpGet]
    public Task<IEnumerable<FeaturedPromoItem>> GetAll(CancellationToken ct) => repository.GetAllAsync(ct);

    [HttpPost("query")]
    public Task<IEnumerable<FeaturedPromoItem>> Query(FeaturedPromoItemQuery query, CancellationToken ct) =>
        repository.QueryAsync(query, ct);

    [HttpGet(IdRoute)]
    [ProducesResponseType<FeaturedPromoItem>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<FeaturedPromoItem>> GetById(int id, CancellationToken ct)
    {
        var item = await repository.GetByIdAsync(id, ct);
        return item is null ? NotFound() : item;
    }

    [HttpPost]
    [ProducesResponseType<FeaturedPromoItem>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<FeaturedPromoItem>> Create(FeaturedPromoItemRequest request, CancellationToken ct)
    {
        try
        {
            var id = await repository.CreateAsync(request, ct);
            return CreatedAtAction(nameof(GetById), new { id }, await repository.GetByIdAsync(id, ct));
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: SlotTakenMessage);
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
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(FeaturedPromoItemRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.UpdateAsync(request, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: SlotTakenMessage);
        }
        catch (SqlException ex) when (ex.IsConstraintViolation())
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, detail: MissingParentMessage);
        }
    }

    /// <summary>Moves the item to another slot of its day, swapping with the item already there.</summary>
    [HttpPut(IdRoute + "/slot")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Move(int id, FeaturedPromoItemSlotRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.MoveAsync(id, request.Slot!.Value, ct) ? NoContent() : NotFound();
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, detail: SlotTakenMessage);
        }
    }

    [HttpDelete(IdRoute)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) =>
        await repository.DeleteAsync(id, ct) ? NoContent() : NotFound();
}
