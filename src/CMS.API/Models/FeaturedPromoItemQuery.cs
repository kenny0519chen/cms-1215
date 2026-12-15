namespace CMS.API.Models;

public class FeaturedPromoItemQuery
{
    public short? TrainingCenterPkid { get; set; }

    // Inclusive range; the page sends one week, Monday to Sunday.
    public DateOnly? ScheduleOnFrom { get; set; }
    public DateOnly? ScheduleOnTo { get; set; }
}
