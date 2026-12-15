namespace CMS.API.Models;

public class PublishStatusQuery
{
    /// <summary>Partial match on Description.</summary>
    public string? Keyword { get; set; }

    public bool? IsDraft { get; set; }
    public bool? IsPublished { get; set; }
    public bool? IsDiscontinued { get; set; }
}
