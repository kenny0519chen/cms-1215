using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class FeaturedPromoItemRepository(IDbConnectionFactory connectionFactory) : IFeaturedPromoItemRepository
{
    // Nav columns come last: the multi-map splits at each "pkid".
    private const string Select = """
        SELECT f.pkid, f.ScheduleOn, f.Slot, f.Topic, f.Description, t.pkid, t.Name, p.pkid, p.PromoCode
        FROM FeaturedPromoItem f
        JOIN TrainingCenter t ON t.pkid = f.TrainingCenter_pkid
        JOIN Promotion2 p ON p.pkid = f.Promotion_pkid
        """;

    private const string SplitOn = "pkid";

    private static FeaturedPromoItem Map(FeaturedPromoItem item, TrainingCenterLookup center, PromotionLookup promotion)
    {
        item.TrainingCenter = center;
        item.Promotion = promotion;
        return item;
    }

    public Task<IEnumerable<FeaturedPromoItem>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new FeaturedPromoItemQuery(), ct);

    public async Task<IEnumerable<FeaturedPromoItem>> QueryAsync(
        FeaturedPromoItemQuery query, CancellationToken ct = default)
    {
        var conditions = new List<string>();
        var parameters = new DynamicParameters();

        if (query.TrainingCenterPkid is not null)
        {
            conditions.Add("f.TrainingCenter_pkid = @TrainingCenterPkid");
            parameters.Add("TrainingCenterPkid", query.TrainingCenterPkid);
        }
        if (query.ScheduleOnFrom is not null)
        {
            conditions.Add("f.ScheduleOn >= @ScheduleOnFrom");
            parameters.Add("ScheduleOnFrom", query.ScheduleOnFrom);
        }
        if (query.ScheduleOnTo is not null)
        {
            conditions.Add("f.ScheduleOn <= @ScheduleOnTo");
            parameters.Add("ScheduleOnTo", query.ScheduleOnTo);
        }

        var where = conditions.Count > 0 ? "WHERE " + string.Join(" AND ", conditions) : "";

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<FeaturedPromoItem, TrainingCenterLookup, PromotionLookup, FeaturedPromoItem>(
            new CommandDefinition(
                $"{Select} {where} ORDER BY f.ScheduleOn, t.DisplayOrder, t.pkid, f.Slot",
                parameters, cancellationToken: ct),
            Map, SplitOn);
    }

    public async Task<FeaturedPromoItem?> GetByIdAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        var items = await connection.QueryAsync<FeaturedPromoItem, TrainingCenterLookup, PromotionLookup, FeaturedPromoItem>(
            new CommandDefinition($"{Select} WHERE f.pkid = @pkid", new { pkid }, cancellationToken: ct),
            Map, SplitOn);
        return items.SingleOrDefault();
    }

    public async Task<int> CreateAsync(FeaturedPromoItemRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO FeaturedPromoItem (ScheduleOn, TrainingCenter_pkid, Slot, Promotion_pkid, Topic, Description)
            VALUES (@ScheduleOn, @TrainingCenterPkid, @Slot, @PromotionPkid, @Topic, @Description);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, cancellationToken: ct));
    }

    public async Task<bool> UpdateAsync(FeaturedPromoItemRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE FeaturedPromoItem
            SET ScheduleOn = @ScheduleOn, TrainingCenter_pkid = @TrainingCenterPkid, Slot = @Slot,
                Promotion_pkid = @PromotionPkid, Topic = @Topic, Description = @Description
            WHERE pkid = @Pkid
            """, request, cancellationToken: ct)) > 0;
    }

    public async Task<bool> MoveAsync(int pkid, byte slot, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        // One statement, because the unique index on date, center and slot is only checked once it ends.
        return await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE f
            SET Slot = CASE WHEN f.pkid = moved.pkid THEN @slot ELSE moved.Slot END
            FROM FeaturedPromoItem f
            JOIN FeaturedPromoItem moved
                ON moved.ScheduleOn = f.ScheduleOn AND moved.TrainingCenter_pkid = f.TrainingCenter_pkid
            WHERE moved.pkid = @pkid AND (f.pkid = moved.pkid OR f.Slot = @slot)
            """, new { pkid, slot }, cancellationToken: ct)) > 0;
    }

    public async Task<bool> DeleteAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM FeaturedPromoItem WHERE pkid = @pkid", new { pkid }, cancellationToken: ct)) > 0;
    }
}
