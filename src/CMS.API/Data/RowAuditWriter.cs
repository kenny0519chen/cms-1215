using System.Diagnostics.CodeAnalysis;
using System.Data.Common;
using System.Globalization;
using System.Reflection;
using Dapper;

namespace CMS.API.Data;

/// <summary>One row to insert into RowAudit (pkid is an identity column and is left out).</summary>
public record RowAuditEntry(
    string TableName, string UserName, string PrimaryKeyValues, string ActionType, string? ActionDesc, DateTime DateTime);

/// <summary>A table row as read from the database: column name and value, in column order.</summary>
public class AuditRow : List<KeyValuePair<string, object?>>;

/// <summary>
/// Writes one RowAudit row per Insert / Update / Delete of any entity. An entity is either a plain object (read by
/// reflection) or an <see cref="AuditRow"/> (read from the table itself, so the names are the real column names).
/// The overloads that take a connection write on it, inside the caller's transaction: if the change is rolled back,
/// so is the audit row. The others open their own connection.
/// </summary>
public class RowAuditWriter(IDbConnectionFactory connectionFactory, IHttpContextAccessor httpContextAccessor)
{
    public const int MaxActionDescLength = 1000;
    public const string SystemUserName = "system";
    private const int MaxUserNameLength = 100;

    public async Task LogInsert(string tableName, object entity, CancellationToken ct = default) =>
        await WriteAsync(BuildInsert(tableName, entity), ct);

    public async Task LogDelete(string tableName, object entity, CancellationToken ct = default) =>
        await WriteAsync(BuildDelete(tableName, entity), ct);

    /// <summary>Writes nothing when no property changed.</summary>
    public async Task LogUpdate(string tableName, object before, object after, CancellationToken ct = default)
    {
        var entry = BuildUpdate(tableName, before, after);
        if (entry is not null) await WriteAsync(entry, ct);
    }

    public Task LogInsert(
        string tableName, object entity, DbConnection connection, DbTransaction? transaction, CancellationToken ct = default) =>
        WriteAsync(BuildInsert(tableName, entity), connection, transaction, ct);

    public Task LogDelete(
        string tableName, object entity, DbConnection connection, DbTransaction? transaction, CancellationToken ct = default) =>
        WriteAsync(BuildDelete(tableName, entity), connection, transaction, ct);

    /// <summary>Writes nothing when no property changed.</summary>
    public async Task LogUpdate(
        string tableName, object before, object after, DbConnection connection, DbTransaction? transaction,
        CancellationToken ct = default)
    {
        var entry = BuildUpdate(tableName, before, after);
        if (entry is not null) await WriteAsync(entry, connection, transaction, ct);
    }

    /// <summary>
    /// Reads the row of a table with the given pkid (null if there is none), with the columns in table order.
    /// <paramref name="tableName"/> and <paramref name="columns"/> are code constants, never user input.
    /// Pass <paramref name="lockRow"/> before an update or delete so the "before" cannot change underneath it.
    /// <paramref name="keyColumn"/> is the column that <paramref name="pkid"/> is matched against; it may carry a COLLATE.
    /// </summary>
    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public static async Task<AuditRow?> LoadRowAsync(
        DbConnection connection, DbTransaction? transaction, string tableName, object pkid,
        string columns = "*", bool lockRow = false, string keyColumn = "pkid", CancellationToken ct = default)
    {
        var rows = await connection.QueryAsync(new CommandDefinition(
            $"SELECT {columns} FROM {tableName}{(lockRow ? " WITH (UPDLOCK, ROWLOCK)" : "")} WHERE {keyColumn} = @pkid",
            new { pkid }, transaction, cancellationToken: ct));
        var row = rows.SingleOrDefault();
        if (row is null) return null;

        var result = new AuditRow();
        foreach (var column in (IDictionary<string, object>)row)
            result.Add(new(column.Key, column.Value));
        return result;
    }

    public RowAuditEntry BuildInsert(string tableName, object entity) =>
        Build(tableName, entity, "Insert", FirstStringValue(entity));

    public RowAuditEntry BuildDelete(string tableName, object entity) =>
        Build(tableName, entity, "Delete", FirstStringValue(entity));

    /// <summary>Returns null when before and after have the same value in every property.</summary>
    public RowAuditEntry? BuildUpdate(string tableName, object before, object after)
    {
        var old = Members(before).ToDictionary(m => m.Key, m => m.Value);
        var changed = Members(after)
            .Where(m => !old.TryGetValue(m.Key, out var value) || !ValuesEqual(value, m.Value))
            .Select(m => m.Key)
            .ToList();
        return changed.Count == 0 ? null : Build(tableName, after, "Update", string.Join(",", changed));
    }

    private RowAuditEntry Build(string tableName, object entity, string actionType, string? actionDesc) => new(
        tableName,
        CurrentUserName(),
        PrimaryKey(entity),
        actionType,
        actionDesc is { Length: > MaxActionDescLength } ? actionDesc[..MaxActionDescLength] : actionDesc,
        DateTime.Now);

    private async Task WriteAsync(RowAuditEntry entry, CancellationToken ct)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await WriteAsync(entry, connection, null, ct);
    }

    private static Task<int> WriteAsync(
        RowAuditEntry entry, DbConnection connection, DbTransaction? transaction, CancellationToken ct) =>
        connection.ExecuteAsync(new CommandDefinition("""
            INSERT INTO RowAudit (TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime])
            VALUES (@TableName, @UserName, @PrimaryKeyValues, @ActionType, @ActionDesc, @DateTime)
            """, entry, transaction, cancellationToken: ct));

    /// <summary>The "name" claim (UserName) of the current request's JWT, or "system" when nobody is signed in.</summary>
    private string CurrentUserName()
    {
        var user = httpContextAccessor.HttpContext?.User;
        if (user?.Identity?.IsAuthenticated != true) return SystemUserName;

        var name = user.FindFirst("name")?.Value ?? user.Identity.Name;
        if (string.IsNullOrWhiteSpace(name)) return SystemUserName;
        return name.Length > MaxUserNameLength ? name[..MaxUserNameLength] : name;
    }

    private static string PrimaryKey(object entity)
    {
        var pkid = Members(entity).FirstOrDefault(m => string.Equals(m.Key, "pkid", StringComparison.OrdinalIgnoreCase));
        if (pkid.Key is null)
            throw new InvalidOperationException($"{entity.GetType().Name} has no pkid property.");
        return Convert.ToString(pkid.Value, CultureInfo.InvariantCulture) ?? "";
    }

    /// <summary>The value of the first string property (column) in declaration order, base class properties first.</summary>
    private static string? FirstStringValue(object entity) =>
        Members(entity).FirstOrDefault(m => m.Value is string).Value as string;

    /// <summary>
    /// Name and value of each member, in declaration order: the columns of an <see cref="AuditRow"/>, or the public
    /// readable instance properties of any other object. Type.GetProperties lists a derived class before its base,
    /// so the hierarchy is walked from the base down.
    /// </summary>
    private static IEnumerable<KeyValuePair<string, object?>> Members(object entity)
    {
        if (entity is AuditRow row) return row;

        var hierarchy = new Stack<Type>();
        for (var t = entity.GetType(); t is not null && t != typeof(object); t = t.BaseType)
            hierarchy.Push(t);

        return hierarchy
            .SelectMany(t => t.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            .Where(p => p.CanRead && p.GetIndexParameters().Length == 0)
            .Select(p => new KeyValuePair<string, object?>(p.Name, p.GetValue(entity)))
            .ToList();
    }

    private static bool ValuesEqual(object? a, object? b) =>
        a is byte[] x && b is byte[] y ? x.AsSpan().SequenceEqual(y) : Equals(a, b);
}
