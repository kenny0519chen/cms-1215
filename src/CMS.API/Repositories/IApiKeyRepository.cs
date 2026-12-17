using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IApiKeyRepository
{
    Task<IEnumerable<ApiKey>> GetByUserAsync(string userId, CancellationToken ct = default);

    Task<CreatedApiKey> CreateAsync(string userId, string name, CancellationToken ct = default);

    /// <summary>False when there is no such key, or it is another user's and <paramref name="anyUser"/> is false.</summary>
    Task<bool> RevokeAsync(int pkid, string userId, bool anyUser, CancellationToken ct = default);

    /// <summary>The UserId of an active AppUser holding this unrevoked key, or null. Records the use.</summary>
    Task<string?> AuthenticateAsync(string key, CancellationToken ct = default);
}
