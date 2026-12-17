using System.Diagnostics.CodeAnalysis;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class PartnerRequest
{
    /// <summary>Identifies the partner on update; ignored on create.</summary>
    [SuppressMessage("Usage", "S6964", Justification = "Ignored on create. A missing value is 0 on update, which matches no row.")]
    public short Pkid { get; set; }

    [Required, StringLength(50)]
    public string Name { get; set; } = "";

    /// <summary>ASCII only: the column is varchar, which would store other characters as "?".</summary>
    [Required, StringLength(10), RegularExpression("[ -~]+", ErrorMessage = "AppKey must be ASCII.")]
    public string AppKey { get; set; } = "";

    [Required, StringLength(200)]
    public string NameOnPartnerMenu { get; set; } = "";

    [Required, StringLength(50)]
    public string NameOnCourseDetailPage { get; set; } = "";

    /// <summary>Nullable so that omitting it is rejected instead of meaning 0.</summary>
    [Required]
    public int? DisplayOrder { get; set; }

    /// <summary>ASCII only, like AppKey. Blank is stored as NULL.</summary>
    [StringLength(50), RegularExpression("[ -~]*", ErrorMessage = "ImageFilename must be ASCII.")]
    public string? ImageFilename { get; set; }
}
