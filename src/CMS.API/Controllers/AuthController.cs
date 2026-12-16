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

    /// <summary>Changes the password of the signed-in user. The UserId is the JWT's sub claim, never the body.</summary>
    [HttpPost("change-password")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        var userId = User.FindFirst("sub")?.Value;
        if (string.IsNullOrEmpty(userId))
            return Problem(statusCode: StatusCodes.Status401Unauthorized, detail: "請重新登入。");

        // 400, never 401, for bad input or a wrong current password: a 401 makes the frontend sign the user out.
        if (!PasswordPolicy.IsValid(request.NewPassword))
            return Problem(statusCode: StatusCodes.Status400BadRequest, detail: PasswordPolicy.Message);
        if (!string.Equals(request.NewPassword, request.ConfirmPassword, StringComparison.Ordinal))
            return Problem(statusCode: StatusCodes.Status400BadRequest, detail: "新密碼與確認新密碼不一致。\nNew password and confirmation do not match.");

        return await repository.ChangePasswordAsync(userId, request.CurrentPassword, request.NewPassword, ct) switch
        {
            ChangePasswordResult.Changed => NoContent(),
            ChangePasswordResult.WrongCurrentPassword =>
                Problem(statusCode: StatusCodes.Status400BadRequest, detail: "目前密碼不正確。\nCurrent password is incorrect."),
            _ => Problem(statusCode: StatusCodes.Status404NotFound, detail: "找不到此使用者，請重新登入。"),
        };
    }

    /// <summary>Resets the password of the given AppUser to the SysConfig default. Admin only; returns no password or hash.</summary>
    [Authorize(Roles = "Admin")]
    [HttpPost("reset-password")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken ct)
    {
        try
        {
            return await repository.ResetPasswordToDefaultAsync(request.UserId, ct)
                ? NoContent()
                : Problem(statusCode: StatusCodes.Status404NotFound, detail: "找不到此使用者。");
        }
        catch (DefaultPasswordNotConfiguredException)
        {
            return Problem(statusCode: StatusCodes.Status500InternalServerError, detail: "系統未設定預設密碼，無法重設密碼。");
        }
    }
}
