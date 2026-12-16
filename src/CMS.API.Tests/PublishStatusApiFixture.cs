namespace CMS.API.Tests;

/// <summary>Loads admin.sql, which contains PublishStatus.</summary>
public class PublishStatusApiFixture : ApiFixture
{
    protected override IReadOnlyList<string> Scripts => ["admin.sql"];
}
