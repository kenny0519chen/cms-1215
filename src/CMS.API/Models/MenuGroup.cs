namespace CMS.API.Models;

/// <summary>A sidebar group and the items in it, in display order.</summary>
public class MenuGroup
{
    public int Pkid { get; set; }
    public string LabelZh { get; set; } = "";
    public string LabelEn { get; set; } = "";
    public string Icon { get; set; } = "";
    public List<MenuItem> Items { get; set; } = [];
}
