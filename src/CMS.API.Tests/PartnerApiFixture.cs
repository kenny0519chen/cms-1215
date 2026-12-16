namespace CMS.API.Tests;

/// <summary>Loads course.sql, which contains Partner and most tables that reference it.</summary>
public class PartnerApiFixture : ApiFixture
{
    protected override IReadOnlyList<string> Scripts => ["course.sql"];

    // course.sql creates Course with OtherInfo and then adds the same column again, which fails.
    protected override bool SkipBatch(string batch) => batch.Contains("ADD [OtherInfo]");
}
