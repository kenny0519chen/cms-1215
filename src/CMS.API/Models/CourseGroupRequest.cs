using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class CourseGroupRequest
{
    /// <summary>Identifies the course group on update; ignored on create.</summary>
    public short Pkid { get; set; }

    [Required, StringLength(100)]
    public string Description { get; set; } = "";
}
