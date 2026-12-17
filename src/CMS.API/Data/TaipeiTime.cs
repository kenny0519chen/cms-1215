namespace CMS.API.Data;

/// <summary>Usage dates are Taipei dates. Taiwan has no daylight saving, so the offset is fixed.</summary>
public static class TaipeiTime
{
    public static DateOnly Today => DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(8)).DateTime);
}
