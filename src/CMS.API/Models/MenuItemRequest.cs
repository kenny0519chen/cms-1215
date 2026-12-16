using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>An item as the menu editor saves it. Its position is not part of it: it follows from the group.</summary>
public class MenuItemRequest
{
    public int Pkid { get; set; }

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

    public bool IsPublic { get; set; }
}
