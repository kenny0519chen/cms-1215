using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class FeaturedPromoItemRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IFeaturedPromoItemRepository
{
    private const string Table = "FeaturedPromoItem";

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

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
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
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO FeaturedPromoItem (ScheduleOn, TrainingCenter_pkid, Slot, Promotion_pkid, Topic, Description)
            VALUES (@ScheduleOn, @TrainingCenterPkid, @Slot, @PromotionPkid, @Topic, @Description);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateAsync(FeaturedPromoItemRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE FeaturedPromoItem
            SET ScheduleOn = @ScheduleOn, TrainingCenter_pkid = @TrainingCenterPkid, Slot = @Slot,
                Promotion_pkid = @PromotionPkid, Topic = @Topic, Description = @Description
            WHERE pkid = @Pkid
            """, request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> MoveAsync(int pkid, byte slot, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        // The moved item and the item that has the target slot trade slots, so both rows are audited.
        var affected = (await connection.QueryAsync<int>(new CommandDefinition("""
            SELECT f.pkid
            FROM FeaturedPromoItem f WITH (UPDLOCK, ROWLOCK)
            JOIN FeaturedPromoItem moved
                ON moved.ScheduleOn = f.ScheduleOn AND moved.TrainingCenter_pkid = f.TrainingCenter_pkid
            WHERE moved.pkid = @pkid AND (f.pkid = moved.pkid OR f.Slot = @slot)
            ORDER BY f.pkid
            """, new { pkid, slot }, transaction, cancellationToken: ct))).AsList();
        if (affected.Count == 0) return false;

        var before = new List<AuditRow>();
        foreach (var id in affected)
            before.Add((await RowAuditWriter.LoadRowAsync(connection, transaction, Table, id, ct: ct))!);

        // One statement, because the unique index on date, center and slot is only checked once it ends.
        await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE f
            SET Slot = CASE WHEN f.pkid = moved.pkid THEN @slot ELSE moved.Slot END
            FROM FeaturedPromoItem f
            JOIN FeaturedPromoItem moved
                ON moved.ScheduleOn = f.ScheduleOn AND moved.TrainingCenter_pkid = f.TrainingCenter_pkid
            WHERE moved.pkid = @pkid AND (f.pkid = moved.pkid OR f.Slot = @slot)
            """, new { pkid, slot }, transaction, cancellationToken: ct));

        for (var i = 0; i < affected.Count; i++)
        {
            var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, affected[i], ct: ct);
            await audit.LogUpdate(Table, before[i], after!, connection, transaction, ct);
        }
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> DeleteAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, lockRow: true, ct: ct);
        if (row is null) return false;

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM FeaturedPromoItem WHERE pkid = @pkid", new { pkid }, transaction, cancellationToken: ct));
        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
