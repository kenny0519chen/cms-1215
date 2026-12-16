using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>Everything a role is granted, as the menu authorization page saves it.</summary>
public class MenuPermissionRequest
{
    /// <summary>Required, so that leaving it out cannot clear the role's grants.</summary>
    [Required]
    public List<int>? MenuItemIds { get; set; }
}
