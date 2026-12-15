using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IFeaturedPromoItemRepository
{
    Task<IEnumerable<FeaturedPromoItem>> GetAllAsync(CancellationToken ct = default);
    Task<IEnumerable<FeaturedPromoItem>> QueryAsync(FeaturedPromoItemQuery query, CancellationToken ct = default);
    Task<FeaturedPromoItem?> GetByIdAsync(int pkid, CancellationToken ct = default);
    Task<int> CreateAsync(FeaturedPromoItemRequest request, CancellationToken ct = default);
    Task<bool> UpdateAsync(FeaturedPromoItemRequest request, CancellationToken ct = default);

    /// <summary>Moves an item to another slot of the same day and center, swapping with the item already there.</summary>
    Task<bool> MoveAsync(int pkid, byte slot, CancellationToken ct = default);

    Task<bool> DeleteAsync(int pkid, CancellationToken ct = default);
}
