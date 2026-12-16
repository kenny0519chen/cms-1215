using System.ComponentModel.DataAnnotations;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/rowaudit")]
public class RowAuditController(IRowAuditRepository repository) : ControllerBase
{
    /// <summary>The history of one record, newest first. Empty when the record has none.</summary>
    [HttpGet]
    [ProducesResponseType<IEnumerable<RowAuditItem>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public Task<IEnumerable<RowAuditItem>> Get(
        [Required, StringLength(50)] string tableName, [Required] int? pkid, CancellationToken ct) =>
        repository.GetByRecordAsync(tableName, pkid!.Value, ct);
}
