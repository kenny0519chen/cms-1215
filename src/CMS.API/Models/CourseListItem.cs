namespace CMS.API.Models;

public class CoursePartnerRef
{
    public short Pkid { get; set; }
    public string Name { get; set; } = "";
}

public class CourseGroupRef
{
    public short Pkid { get; set; }
    public string Description { get; set; } = "";
}

public class CoursePublishStatusRef
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = "";
}

/// <summary>A course as shown in the list: no long texts.</summary>
public class CourseListItem
{
    public int Pkid { get; set; }
    public int DisplayOrder { get; set; }
    public string CourseId { get; set; } = "";
    public string ProdCourseId { get; set; } = "";
    public string Title { get; set; } = "";
    public CoursePartnerRef Partner { get; set; } = new();
    public CourseGroupRef? CourseGroup { get; set; }
    public CoursePublishStatusRef PublishStatus { get; set; } = new();
    public DateOnly ScheduleOn { get; set; }
    public DateOnly ScheduleOff { get; set; }
    public short Hour { get; set; }
    public decimal ListPrice { get; set; }
    public decimal LearningCredit { get; set; }
    public bool CanRepeat { get; set; }
}
