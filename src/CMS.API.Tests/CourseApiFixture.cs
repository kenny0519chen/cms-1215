namespace CMS.API.Tests;

/// <summary>Loads course.sql, which contains Course and the tables it references or is referenced by.</summary>
public class CourseApiFixture : ApiFixture
{
    protected override IReadOnlyList<string> Scripts => ["course.sql"];

    // course.sql creates Course with OtherInfo and then adds the same column again, which fails.
    protected override bool SkipBatch(string batch) => batch.Contains("ADD [OtherInfo]");
}
