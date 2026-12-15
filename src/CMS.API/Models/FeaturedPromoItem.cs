namespace CMS.API.Models;

public class FeaturedPromoItem
{
    /// <summary>Slots per day and training center are numbered from 1 to this.</summary>
    public const int MaxSlot = 3;

    public int Pkid { get; set; }
    public DateOnly ScheduleOn { get; set; }
    public byte Slot { get; set; }
    public string Topic { get; set; } = "";
    public string Description { get; set; } = "";
    public TrainingCenterLookup TrainingCenter { get; set; } = new();
    public PromotionLookup Promotion { get; set; } = new();
}
