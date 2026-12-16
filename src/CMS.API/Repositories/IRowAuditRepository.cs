using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IRowAuditRepository
{
    /// <summary>The changes of one record, newest first.</summary>
    Task<IEnumerable<RowAuditItem>> GetByRecordAsync(string tableName, int pkid, CancellationToken ct = default);
}
