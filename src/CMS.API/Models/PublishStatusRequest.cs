using System.Text.Json.Serialization;
using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class PublishStatusRequest
{
    /// <summary>Primary key, chosen by the user. Nullable so that omitting it is rejected instead of meaning 0.</summary>
    [Required]
    public byte? Pkid { get; set; }

    [Required, StringLength(50)]
    public string Description { get; set; } = "";

    [JsonRequired]
    public bool IsDraft { get; set; }
    [JsonRequired]
    public bool IsPublished { get; set; }
    [JsonRequired]
    public bool IsDiscontinued { get; set; }
}
