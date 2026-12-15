using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class FeaturedPromoItemSlotRequest
{
    [Required, Range(1, FeaturedPromoItem.MaxSlot)] public byte? Slot { get; set; }
}
