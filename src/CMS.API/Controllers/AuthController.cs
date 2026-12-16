using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/auth")]
public class AuthController(IAuthRepository repository) : ControllerBase
{
    [HttpPost("login")]
    [ProducesResponseType<UserProfile>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<UserProfile>> Login(LoginRequest request, CancellationToken ct)
    {
        try
        {
            var profile = await repository.LoginAsync(request, ct);
            // One message for every failure: do not reveal which check failed.
            return profile is null
                ? Problem(statusCode: StatusCodes.Status401Unauthorized, detail: "帳號或密碼錯誤。")
                : profile;
        }
        catch (SigningKeyNotConfiguredException)
        {
            return Problem(statusCode: StatusCodes.Status500InternalServerError, detail: "系統未設定有效的簽章金鑰，無法登入。");
        }
    }
}
