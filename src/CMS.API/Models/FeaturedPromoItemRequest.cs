using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class FeaturedPromoItemRequest
{
    /// <summary>Identifies the item on update; ignored on create.</summary>
    public int Pkid { get; set; }

    // Value types are nullable so that omitting one is rejected instead of meaning 0.
    [Required] public DateOnly? ScheduleOn { get; set; }
    [Required] public short? TrainingCenterPkid { get; set; }
    [Required, Range(1, FeaturedPromoItem.MaxSlot)] public byte? Slot { get; set; }
    [Required] public int? PromotionPkid { get; set; }

    [Required, StringLength(100)]
    public string Topic { get; set; } = "";

    [Required, StringLength(300)]
    public string Description { get; set; } = "";
}
