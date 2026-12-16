namespace CMS.API.Models;

/// <summary>A sidebar link.</summary>
public class MenuItem
{
    public int Pkid { get; set; }
    public string LabelZh { get; set; } = "";
    public string LabelEn { get; set; } = "";
    public string Route { get; set; } = "";
    public string Icon { get; set; } = "";
}
