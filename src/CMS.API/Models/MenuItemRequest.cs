using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>An item as the menu editor saves it. Its position is not part of it: it follows from the group.</summary>
public class MenuItemRequest
{
    [SuppressMessage("Usage", "S6964", Justification = "Ignored on create. A missing value is 0 on update, which matches no row.")]
    public int Pkid { get; set; }

    [JsonRequired]
    public int MenuGroupId { get; set; }

    [Required, StringLength(50)]
    public string LabelZh { get; set; } = "";

    [Required, StringLength(50)]
    public string LabelEn { get; set; } = "";

    /// <summary>A page of the frontend, e.g. "/courses".</summary>
    [Required, StringLength(200)]
    public string Route { get; set; } = "";

    /// <summary>PrimeIcons classes, e.g. "pi pi-book".</summary>
    [Required, StringLength(50)]
    public string Icon { get; set; } = "";

    [JsonRequired]
    public bool IsPublic { get; set; }
}
