using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/menu")]
public class MenuController(IMenuRepository repository) : ControllerBase
{
    /// <summary>The sidebar of the signed-in user. Roles come from the token. Display only: it grants no access.</summary>
    [HttpGet]
    public Task<IEnumerable<MenuGroup>> Get(CancellationToken ct) =>
        repository.GetForRolesAsync(User.FindAll("role").Select(claim => claim.Value).ToArray(), ct);
}
