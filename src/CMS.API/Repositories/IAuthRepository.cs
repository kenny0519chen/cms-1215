using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAuthRepository
{
    /// <summary>
    /// Checks the credentials and builds the profile with a 24-hour access token.
    /// Returns null if the user is unknown, inactive or the password is wrong.
    /// </summary>
    /// <exception cref="Data.SigningKeyNotConfiguredException">There is no usable signing key.</exception>
    Task<UserProfile?> LoginAsync(LoginRequest request, CancellationToken ct = default);

    /// <summary>Sets UserName of the given user only. Returns false if no such user exists.</summary>
    Task<bool> UpdateUserNameAsync(string userId, string userName, CancellationToken ct = default);

    /// <summary>
    /// Sets PasswordHash = SHA256(newPassword) and PasswordUpdatedTime = now, but only if SHA256(currentPassword)
    /// equals the stored hash. Otherwise nothing is changed.
    /// </summary>
    Task<ChangePasswordResult> ChangePasswordAsync(string userId, string currentPassword, string newPassword, CancellationToken ct = default);

    /// <summary>
    /// Sets PasswordHash = SHA256(defaultPassword) and PasswordUpdatedTime = now for the given user, reading the
    /// defaultPassword from SysConfig 'appConfig' at call time. Returns false if no such user exists.
    /// </summary>
    /// <exception cref="Data.DefaultPasswordNotConfiguredException">There is no usable default password.</exception>
    Task<bool> ResetPasswordToDefaultAsync(string userId, CancellationToken ct = default);
}

public enum ChangePasswordResult { Changed, UserNotFound, WrongCurrentPassword }
