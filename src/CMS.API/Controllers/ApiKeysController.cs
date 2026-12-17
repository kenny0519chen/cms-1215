using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>The signed-in user's own keys for the usage hook. An Admin may also revoke anyone's.</summary>
[ApiController]
[Route("api/api-keys")]
public class ApiKeysController(IApiKeyRepository repository) : ControllerBase
{
    private string UserId => User.FindFirst("sub")?.Value ?? "";

    [HttpGet]
    public async Task<ActionResult<IEnumerable<ApiKey>>> Get(CancellationToken ct) =>
        Ok(await repository.GetByUserAsync(UserId, ct));

    [HttpPost]
    [ProducesResponseType<CreatedApiKey>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<CreatedApiKey>> Create(ApiKeyRequest request, CancellationToken ct) =>
        await repository.CreateAsync(UserId, request.Name.Trim(), ct);

    [HttpDelete("{pkid:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Revoke(int pkid, CancellationToken ct) =>
        await repository.RevokeAsync(pkid, UserId, User.IsInRole("Admin"), ct) ? NoContent() : NotFound();
}
