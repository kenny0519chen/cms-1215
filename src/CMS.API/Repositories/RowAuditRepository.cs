using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class RowAuditRepository(IDbConnectionFactory connectionFactory) : IRowAuditRepository
{
    public async Task<IEnumerable<RowAuditItem>> GetByRecordAsync(string tableName, int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        // The writer stores the pkid as text. The pkid column breaks ties between changes in the same instant.
        return await connection.QueryAsync<RowAuditItem>(new CommandDefinition("""
            SELECT [DateTime], UserName, ActionType, ActionDesc
            FROM RowAudit
            WHERE TableName = @tableName AND PrimaryKeyValues = @key
            ORDER BY [DateTime] DESC, pkid DESC
            """, new { tableName, key = pkid.ToString(System.Globalization.CultureInfo.InvariantCulture) },
            cancellationToken: ct));
    }
}
