namespace CMS.API.Tests;

/// <summary>Loads auth.sql (AppRole) and then menu.sql, so the seeded menu is what gets tested.</summary>
public class MenuApiFixture : ApiFixture
{
    protected override IReadOnlyList<string> Scripts => ["auth.sql", "menu.sql"];
}
