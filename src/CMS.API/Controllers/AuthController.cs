using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(IAuthRepository repository) : ControllerBase
{
    // Opted out per action, not per class: [AllowAnonymous] on the class would also open every action added later.
    [AllowAnonymous]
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

    /// <summary>Changes the UserName of the signed-in user. The UserId is the JWT's sub claim, never the body.</summary>
    [HttpPut("profile")]
    [ProducesResponseType<ProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProfileResponse>> UpdateProfile(UpdateProfileRequest request, CancellationToken ct)
    {
        var userId = User.FindFirst("sub")?.Value;
        if (string.IsNullOrEmpty(userId))
            return Problem(statusCode: StatusCodes.Status401Unauthorized, detail: "請重新登入。");

        var userName = request.UserName.Trim();
        if (userName.Length == 0)
        {
            ModelState.AddModelError(nameof(request.UserName), "UserName is required.");
            return ValidationProblem(ModelState);
        }

        return await repository.UpdateUserNameAsync(userId, userName, ct)
            ? new ProfileResponse { UserId = userId, UserName = userName }
            : Problem(statusCode: StatusCodes.Status404NotFound, detail: "找不到此使用者，請重新登入。");
    }
}
