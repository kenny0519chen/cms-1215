namespace CMS.API.Models;

/// <summary>One change of a record, as shown in its history.</summary>
public class RowAuditItem
{
    public DateTime DateTime { get; set; }
    public string UserName { get; set; } = "";
    public string ActionType { get; set; } = "";
    public string? ActionDesc { get; set; }
}
