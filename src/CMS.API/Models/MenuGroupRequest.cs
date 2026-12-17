using System.Diagnostics.CodeAnalysis;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>A group as the menu editor saves it. Its position is not part of it: new groups are placed last.</summary>
public class MenuGroupRequest
{
    [SuppressMessage("Usage", "S6964", Justification = "Ignored on create. A missing value is 0 on update, which matches no row.")]
    public int Pkid { get; set; }

    [Required, StringLength(50)]
    public string LabelZh { get; set; } = "";

    [Required, StringLength(50)]
    public string LabelEn { get; set; } = "";

    /// <summary>PrimeIcons classes, e.g. "pi pi-book".</summary>
    [Required, StringLength(50)]
    public string Icon { get; set; } = "";
}
