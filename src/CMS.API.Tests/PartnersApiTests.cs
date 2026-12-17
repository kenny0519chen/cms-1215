using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class PartnersApiTests(PartnerApiFixture fixture) : IClassFixture<PartnerApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/partners";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the same data. Nothing references partner 1.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM Course; DELETE FROM Certification; DELETE FROM PartnerCourseGroup;
            DELETE FROM CourseGroup; DELETE FROM PublishStatus; DELETE FROM Partner;
            SET IDENTITY_INSERT Partner ON;
            INSERT INTO Partner
                (pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename) VALUES
                (1, N'微軟', 'MS', N'Microsoft 課程', N'原廠甲', 20, 'ms_logo.png'),
                (2, N'思科', 'CISCO', N'網路 100%', N'原廠乙', 10, NULL),
                (3, N'紅帽', 'RH', N'Linux', N'原廠丙', 20, NULL);
            SET IDENTITY_INSERT Partner OFF;
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static Dictionary<string, object?> Body(int pkid = 0) => new()
    {
        ["pkid"] = pkid,
        ["name"] = "甲骨文",
        ["appKey"] = "ORACLE",
        ["nameOnPartnerMenu"] = "Oracle 課程",
        ["nameOnCourseDetailPage"] = "Oracle 原廠",
        ["displayOrder"] = 0,
        ["imageFilename"] = "oracle.png",
    };

    private async Task<Partner> GetPartner(int id) => (await _client.GetFromJsonAsync<Partner>($"{Url}/{id}"))!;

    private async Task<IEnumerable<int>> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<Partner[]>())!.Select(p => (int)p.Pkid);
    }

    private static void AssertMatchesBody(Partner partner)
    {
        Assert.Equal("甲骨文", partner.Name);
        Assert.Equal("ORACLE", partner.AppKey);
        Assert.Equal("Oracle 課程", partner.NameOnPartnerMenu);
        Assert.Equal("Oracle 原廠", partner.NameOnCourseDetailPage);
        Assert.Equal(0, partner.DisplayOrder);
        Assert.Equal("oracle.png", partner.ImageFilename);
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_orders_by_display_order_then_newest_first()
    {
        var partners = (await _client.GetFromJsonAsync<Partner[]>(Url))!;
        Assert.Equal([2, 3, 1], partners.Select(p => (int)p.Pkid));
    }

    [Fact]
    public async Task Query_without_filters_returns_everything() =>
        Assert.Equal([2, 3, 1], await Query(new { }));

    [Theory]
    [InlineData(" 微軟 ", 1)] // Name
    [InlineData("cisco", 2)] // AppKey
    [InlineData("Linux", 3)] // NameOnPartnerMenu
    [InlineData("原廠乙", 2)] // NameOnCourseDetailPage
    [InlineData("logo", 1)] // ImageFilename
    [InlineData("%", 2)] // LIKE wildcards matched literally
    [InlineData("_", 1)]
    public async Task Query_filters_by_keyword(string keyword, int expected) =>
        Assert.Equal([expected], await Query(new { keyword }));

    [Fact]
    public async Task Query_returns_nothing_when_no_partner_matches() =>
        Assert.Empty(await Query(new { keyword = "不存在" }));

    // ---- View ----

    [Fact]
    public async Task GetById_returns_partner()
    {
        var partner = await GetPartner(1);

        Assert.Equal(1, partner.Pkid);
        Assert.Equal("微軟", partner.Name);
        Assert.Equal("MS", partner.AppKey);
        Assert.Equal("Microsoft 課程", partner.NameOnPartnerMenu);
        Assert.Equal("原廠甲", partner.NameOnCourseDetailPage);
        Assert.Equal(20, partner.DisplayOrder);
        Assert.Equal("ms_logo.png", partner.ImageFilename);
    }

    [Theory]
    [InlineData("9999")]
    [InlineData("32768")]
    [InlineData("0")]
    [InlineData("abc")]
    public async Task GetById_returns_404_for_unknown_or_invalid_id(string id) =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);

    // ---- Add ----

    [Fact]
    public async Task Create_persists_partner_and_ignores_the_given_pkid()
    {
        var response = await _client.PostAsJsonAsync(Url, Body(pkid: 1));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var partner = (await _client.GetFromJsonAsync<Partner>(response.Headers.Location))!;
        Assert.True(partner.Pkid > 3);
        AssertMatchesBody(partner);
        Assert.Equal("微軟", (await GetPartner(1)).Name);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    public async Task Create_and_update_store_a_blank_image_as_null(string? imageFilename)
    {
        var body = Body(pkid: 1);
        body["imageFilename"] = imageFilename;

        var created = await (await _client.PostAsJsonAsync(Url, body)).Content.ReadFromJsonAsync<Partner>();
        Assert.Null(created!.ImageFilename);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(Url, body)).StatusCode);
        Assert.Null((await GetPartner(1)).ImageFilename);
    }

    public static TheoryData<string, object?> InvalidFields
    {
        get
        {
            var data = new TheoryData<string, object?>
            {
                { "displayOrder", null },
                { "appKey", "微軟" },
                { "imageFilename", "圖.png" },
                { "imageFilename", new string('x', 51) },
            };
            foreach (var (field, max) in new[]
                { ("name", 50), ("appKey", 10), ("nameOnPartnerMenu", 200), ("nameOnCourseDetailPage", 50) })
            {
                data.Add(field, null);
                data.Add(field, "   ");
                data.Add(field, new string('x', max + 1));
            }
            return data;
        }
    }

    [Theory]
    [MemberData(nameof(InvalidFields), DisableDiscoveryEnumeration = true)]
    public async Task Create_and_update_return_400_for_invalid_input(string field, object? value)
    {
        var body = Body(pkid: 1);
        body[field] = value;

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, body)).StatusCode);
    }

    [Theory]
    [InlineData("name")]
    [InlineData("displayOrder")]
    public async Task Create_returns_400_when_a_required_field_is_omitted(string field)
    {
        var body = Body();
        body.Remove(field);

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_only_the_given_partner()
    {
        var response = await _client.PutAsJsonAsync(Url, Body(pkid: 1));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        AssertMatchesBody(await GetPartner(1));
        Assert.Equal("思科", (await GetPartner(2)).Name);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body(pkid: 9999))).StatusCode);

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_partner()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
    }

    [Theory]
    [InlineData("INSERT INTO Certification (Partner_pkid, Title) VALUES (1, N'MCSA')")]
    [InlineData("""
        INSERT INTO CourseGroup (Description) VALUES (N'群組');
        INSERT INTO PartnerCourseGroup (Partner_pkid, CourseGroup_pkid, DisplayOrder, Description)
        VALUES (1, SCOPE_IDENTITY(), 1, N'群組');
        """)]
    [InlineData("""
        INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued) VALUES (1, N'草稿', 1, 0, 0);
        INSERT INTO Course (Title, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
            PublishStatus_pkid, ScheduleOn, ScheduleOff)
        VALUES (N'課程', 'C1', 'C1', N'c1', 1, 1, 1, '2026-01-01', '2036-01-01');
        """)]
    public async Task Delete_returns_409_when_partner_is_in_use(string insertChildSql)
    {
        await using (var connection = fixture.CreateConnection())
            await connection.ExecuteAsync(insertChildSql);

        var response = await _client.DeleteAsync($"{Url}/1");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("無法刪除", (await response.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
        Assert.Equal(1, (await GetPartner(1)).Pkid);
    }

    // ---- Lookup ----

    [Fact]
    public async Task Lookup_returns_partners_in_display_order()
    {
        var items = (await _client.GetFromJsonAsync<PartnerLookup[]>("/api/lookups/partners"))!;

        Assert.Equal([2, 3, 1], items.Select(p => (int)p.Pkid));
        Assert.Equal("思科", items[0].Name);
    }

    private record ProblemBody(string Detail);
}
