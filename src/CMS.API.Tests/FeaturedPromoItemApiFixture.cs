namespace CMS.API.Tests;

/// <summary>Loads promotion.sql, which contains FeaturedPromoItem and the tables it references.</summary>
public class FeaturedPromoItemApiFixture : ApiFixture
{
    protected override IReadOnlyList<string> Scripts => ["promotion.sql"];

    // promotion.sql references CourseGroup without creating it.
    protected override bool SkipBatch(string batch) => batch.Contains("FK_PartnerCourseGroup_CourseGroup");
}
