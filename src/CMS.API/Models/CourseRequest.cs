using System.Diagnostics.CodeAnalysis;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class CourseRequest
{
    /// <summary>Identifies the course on update; ignored on create.</summary>
    [SuppressMessage("Usage", "S6964", Justification = "Ignored on create. A missing value is 0 on update, which matches no row.")]
    public int Pkid { get; set; }

    [Required, StringLength(200)]
    public string Title { get; set; } = "";

    [StringLength(300)]
    public string? OfficialTitle { get; set; }

    /// <summary>ASCII only: the column is varchar, which would store other characters as "?".</summary>
    [Required, StringLength(50), RegularExpression("[ -~]+", ErrorMessage = "CourseId must be ASCII.")]
    public string CourseId { get; set; } = "";

    [Required, StringLength(50), RegularExpression("[ -~]+", ErrorMessage = "ProdCourseId must be ASCII.")]
    public string ProdCourseId { get; set; } = "";

    [Required, StringLength(100)]
    public string FriendlyUrl { get; set; } = "";

    // Value types are nullable so that omitting one is rejected instead of meaning 0.
    [Required] public int? DisplayOrder { get; set; }
    [Required] public short? PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    [Required] public byte? PublishStatusPkid { get; set; }
    [Required] public DateOnly? ScheduleOn { get; set; }
    [Required] public DateOnly? ScheduleOff { get; set; }
    [Required, Range(0, short.MaxValue)] public short? Hour { get; set; }
    [Required, Range(0, 999999999)] public decimal? ListPrice { get; set; }
    [Required, Range(0, 99999999.9)] public decimal? LearningCredit { get; set; }
    [Required] public bool? CanRepeat { get; set; }

    [StringLength(500)] public string? Material { get; set; }
    [StringLength(4000)] public string? Objective { get; set; }
    [StringLength(500)] public string? Target { get; set; }
    [StringLength(4000)] public string? Prerequisites { get; set; }
    public string? Outline { get; set; }
    public string? TowardCertOrExam { get; set; }
    [StringLength(4000)] public string? Note { get; set; }
    [StringLength(4000)] public string? OtherInfo { get; set; }
}
