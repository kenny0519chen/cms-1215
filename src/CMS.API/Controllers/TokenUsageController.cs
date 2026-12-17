using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/token-usage")]
public class TokenUsageController(ITokenUsageRepository repository) : ControllerBase
{
    private string UserId => User.FindFirst("sub")?.Value ?? "";

    /// <summary>Upload from the hook. The user is the key's owner, never anything in the body.</summary>
    [Authorize(AuthenticationSchemes = ApiKeyAuthenticationHandler.SchemeName)]
    [HttpPost("report")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Report(TokenUsageReport report, CancellationToken ct)
    {
        var seen = new HashSet<(DateOnly, string)>();
        var today = TaipeiTime.Today;
        for (var i = 0; i < report.Entries.Count; i++)
        {
            if (report.Entries[i] is not { } entry)
            {
                ModelState.AddModelError($"Entries[{i}]", "Entry is missing.");
                continue;
            }
            var date = entry.Date!.Value;
            if (date > today)
                ModelState.AddModelError($"Entries[{i}].Date", "Date is later than today in Taipei.");
            // Ignores case and trailing spaces, as the database's unique index does.
            if (!seen.Add((date, entry.Model.TrimEnd().ToUpperInvariant())))
                ModelState.AddModelError($"Entries[{i}]", "Duplicate date and model.");
        }
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        return await repository.SaveReportAsync(UserId, report, ct)
            ? NoContent()
            : Problem(statusCode: StatusCodes.Status409Conflict, detail: "此 session 屬於另一位使用者。");
    }

    /// <summary>Visibility is decided here: everyone but an Admin is limited to their own rows.</summary>
    private string? OnlyUserId => User.IsInRole("Admin") ? null : UserId;

    [HttpPost("query")]
    public async Task<ActionResult<TokenUsageResult>> Query(TokenUsageQuery query, CancellationToken ct) =>
        await repository.QueryAsync(query, OnlyUserId, ct);

    [HttpGet("filters")]
    public async Task<ActionResult<TokenUsageFilters>> Filters(CancellationToken ct) =>
        await repository.GetFiltersAsync(OnlyUserId, ct);
}
