namespace CMS.API.Models;

/// <summary>An API key as listed: never the key or its hash.</summary>
public class ApiKey
{
    public int Pkid { get; set; }
    public string Name { get; set; } = "";
    public DateTime CreatedTime { get; set; }
    public DateTime? LastUsedTime { get; set; }
    public DateTime? RevokedTime { get; set; }
}
