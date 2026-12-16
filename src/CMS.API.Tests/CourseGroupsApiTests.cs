using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class CourseGroupsApiTests(CourseGroupApiFixture fixture) : IClassFixture<CourseGroupApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/course-groups";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the same data. Nothing references group 1.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM Course; DELETE FROM PartnerCourseGroup; DELETE FROM Partner;
            DELETE FROM PublishStatus; DELETE FROM CourseGroup;
            SET IDENTITY_INSERT CourseGroup ON;
            INSERT INTO CourseGroup (pkid, Description) VALUES
                (1, N'微軟認證 100%'), (2, N'思科網路'), (3, N'Linux_基礎');
            SET IDENTITY_INSERT CourseGroup OFF;
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static Dictionary<string, object?> Body(int pkid = 0) => new()
    {
        ["pkid"] = pkid,
        ["description"] = "甲骨文課程",
    };

    private async Task<CourseGroup> GetGroup(int id) =>
        (await _client.GetFromJsonAsync<CourseGroup>($"{Url}/{id}"))!;

    private async Task<IEnumerable<int>> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CourseGroup[]>())!.Select(g => (int)g.Pkid);
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_orders_newest_first()
    {
        var groups = (await _client.GetFromJsonAsync<CourseGroup[]>(Url))!;
        Assert.Equal([3, 2, 1], groups.Select(g => (int)g.Pkid));
    }

    [Fact]
    public async Task Query_without_filters_returns_everything() =>
        Assert.Equal([3, 2, 1], await Query(new { }));

    [Theory]
    [InlineData(" 思科 ", 2)]
    [InlineData("linux", 3)]
    [InlineData("%", 1)] // LIKE wildcards matched literally
    [InlineData("_", 3)]
    public async Task Query_filters_by_keyword(string keyword, int expected) =>
        Assert.Equal([expected], await Query(new { keyword }));

    [Fact]
    public async Task Query_returns_nothing_when_no_group_matches() =>
        Assert.Empty(await Query(new { keyword = "不存在" }));

    // ---- View ----

    [Fact]
    public async Task GetById_returns_group()
    {
        var group = await GetGroup(2);

        Assert.Equal(2, group.Pkid);
        Assert.Equal("思科網路", group.Description);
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
    public async Task Create_persists_group_and_ignores_the_given_pkid()
    {
        var response = await _client.PostAsJsonAsync(Url, Body(pkid: 1));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var group = (await _client.GetFromJsonAsync<CourseGroup>(response.Headers.Location))!;
        Assert.True(group.Pkid > 3);
        Assert.Equal("甲骨文課程", group.Description);
        Assert.Equal("微軟認證 100%", (await GetGroup(1)).Description);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("TOO_LONG")]
    public async Task Create_and_update_return_400_for_invalid_description(string? description)
    {
        var body = Body(pkid: 1);
        body["description"] = description == "TOO_LONG" ? new string('x', 101) : description;

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, body)).StatusCode);
    }

    [Fact]
    public async Task Create_accepts_a_description_of_the_maximum_length()
    {
        var body = Body();
        body["description"] = new string('x', 100);

        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    [Fact]
    public async Task Create_returns_400_when_description_is_omitted()
    {
        var body = Body();
        body.Remove("description");

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_only_the_given_group()
    {
        var response = await _client.PutAsJsonAsync(Url, Body(pkid: 1));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("甲骨文課程", (await GetGroup(1)).Description);
        Assert.Equal("思科網路", (await GetGroup(2)).Description);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body(pkid: 9999))).StatusCode);

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_group()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
    }

    [Theory]
    [InlineData("9999")]
    [InlineData("0")]
    public async Task Delete_returns_404_for_unknown_or_invalid_id(string id) =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/{id}")).StatusCode);

    [Fact]
    public async Task Delete_returns_409_and_keeps_the_course_when_a_course_uses_the_group()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder)
            VALUES (N'微軟', 'MS', N'微軟', N'微軟', 1);
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued) VALUES (1, N'草稿', 1, 0, 0);
            INSERT INTO Course (Title, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
                CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff)
            VALUES (N'課程', 'C1', 'C1', N'c1', 1, (SELECT MIN(pkid) FROM Partner), 1, 1, '2026-01-01', '2036-01-01');
            """);

        var response = await _client.DeleteAsync($"{Url}/1");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("無法刪除", (await response.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
        Assert.Equal(1, (await GetGroup(1)).Pkid);
        Assert.Equal(1, await connection.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM Course"));
    }

    [Fact]
    public async Task Delete_returns_409_when_a_partner_course_group_uses_the_group()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder)
            VALUES (N'微軟', 'MS', N'微軟', N'微軟', 1);
            INSERT INTO PartnerCourseGroup (Partner_pkid, CourseGroup_pkid, DisplayOrder, Description)
            VALUES ((SELECT MIN(pkid) FROM Partner), 1, 1, N'群組');
            """);

        var response = await _client.DeleteAsync($"{Url}/1");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(1, (await GetGroup(1)).Pkid);
    }

    // ---- Lookup ----

    [Fact]
    public async Task Lookup_returns_groups_ordered_by_description()
    {
        var items = (await _client.GetFromJsonAsync<CourseGroupLookup[]>("/api/lookups/course-groups"))!;

        await using var connection = fixture.CreateConnection();
        var expected = await connection.QueryAsync<int>("SELECT pkid FROM CourseGroup ORDER BY Description, pkid");
        Assert.Equal(expected, items.Select(i => (int)i.Pkid));
        Assert.Contains(items, i => i.Pkid == 2 && i.Description == "思科網路");
    }

    private record ProblemBody(string Detail);
}
