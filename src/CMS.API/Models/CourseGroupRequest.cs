using System.Diagnostics.CodeAnalysis;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class CourseGroupRequest
{
    /// <summary>Identifies the course group on update; ignored on create.</summary>
    [SuppressMessage("Usage", "S6964", Justification = "Ignored on create. A missing value is 0 on update, which matches no row.")]
    public short Pkid { get; set; }

    [Required, StringLength(100)]
    public string Description { get; set; } = "";
}
