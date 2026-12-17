namespace CMS.API.Models;

public class TokenUsageQuery
{
    public DateOnly? DateFrom { get; set; }
    public DateOnly? DateTo { get; set; }
    /// <summary>Honoured for an Admin only; anyone else always gets their own rows.</summary>
    public string? UserId { get; set; }
    public string? Project { get; set; }
    public string? Model { get; set; }
}
