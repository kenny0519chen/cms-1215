using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class ApiKeyRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : IApiKeyRepository
{
    private const string Table = "ApiKey";

    public async Task<IEnumerable<ApiKey>> GetByUserAsync(string userId, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<ApiKey>(new CommandDefinition("""
            SELECT pkid, KeyName AS Name, CreatedTime, LastUsedTime, RevokedTime
            FROM ApiKey WHERE UserId = @userId ORDER BY pkid DESC
            """, new { userId }, cancellationToken: ct));
    }

    public async Task<CreatedApiKey> CreateAsync(string userId, string name, CancellationToken ct = default)
    {
        var key = ApiKeyHasher.NewKey();
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO ApiKey (UserId, KeyName, KeyHash, CreatedTime) VALUES (@userId, @name, @hash, GETDATE());
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, new { userId, name, hash = ApiKeyHasher.Hash(key) }, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return new CreatedApiKey(pkid, name, key);
    }

    public async Task<bool> RevokeAsync(int pkid, string userId, bool anyUser, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, lockRow: true, ct: ct);
        if (before is null) return false;
        var owner = (string)before.Single(c => c.Key == "UserId").Value!;
        if (!anyUser && !string.Equals(owner, userId, StringComparison.OrdinalIgnoreCase)) return false;

        // Revoking again keeps the first time, and an unchanged row writes no audit row.
        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE ApiKey SET RevokedTime = GETDATE() WHERE pkid = @pkid AND RevokedTime IS NULL",
            new { pkid }, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<string?> AuthenticateAsync(string key, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<string>(new CommandDefinition("""
            UPDATE k SET LastUsedTime = GETDATE()
            OUTPUT u.UserId
            FROM ApiKey k JOIN AppUser u ON u.UserId = k.UserId
            WHERE k.KeyHash = @hash AND k.RevokedTime IS NULL AND u.IsActive = 1
            """, new { hash = ApiKeyHasher.Hash(key) }, cancellationToken: ct));
    }
}
