using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class CoursesApiTests(CourseApiFixture fixture) : IClassFixture<CourseApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/courses";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the same data: partners 1-2, group 1, statuses 1-2, courses 1-3.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM CourseFAQ; DELETE FROM CourseJobCategories; DELETE FROM CourseInCertification;
            DELETE FROM Course; DELETE FROM JobCategory; DELETE FROM PartnerCourseGroup; DELETE FROM Partner;
            DELETE FROM PublishStatus; DELETE FROM CourseGroup;
            SET IDENTITY_INSERT Partner ON;
            INSERT INTO Partner (pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder)
            VALUES (1, N'微軟', 'MS', N'微軟', N'微軟', 1), (2, N'思科', 'CISCO', N'思科', N'思科', 2);
            SET IDENTITY_INSERT Partner OFF;
            SET IDENTITY_INSERT CourseGroup ON;
            INSERT INTO CourseGroup (pkid, Description) VALUES (1, N'雲端');
            SET IDENTITY_INSERT CourseGroup OFF;
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
            VALUES (1, N'草稿', 1, 0, 0), (2, N'已上架', 0, 1, 0);
            SET IDENTITY_INSERT Course ON;
            INSERT INTO Course (pkid, Title, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
                CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit, CanRepeat)
            VALUES
                (1, N'Azure 基礎 100%', 'AZ900', 'PAZ900', N'azure-900', 10, 1, 1, 2, '2026-01-01', '2026-12-31', 8, 12000, 1.5, 1),
                (2, N'思科網路', 'CCNA', 'PCCNA', N'ccna', 10, 2, NULL, 1, '2026-03-01', '2027-03-01', 40, 30000, 0, 0),
                (3, N'Linux_入門', 'LX1', 'PLX1', N'linux-1', 5, 2, NULL, 2, '2025-06-01', '2025-12-31', 16, 0, 0, 0);
            SET IDENTITY_INSERT Course OFF;
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static Dictionary<string, object?> Body(int pkid = 0) => new()
    {
        ["pkid"] = pkid,
        ["title"] = "甲骨文課程",
        ["officialTitle"] = "Oracle Course",
        ["courseId"] = "ORA1",
        ["prodCourseId"] = "PORA1",
        ["friendlyUrl"] = "oracle-1",
        ["displayOrder"] = 7,
        ["partnerPkid"] = 1,
        ["courseGroupPkid"] = null,
        ["publishStatusPkid"] = 1,
        ["scheduleOn"] = "2026-05-01",
        ["scheduleOff"] = "2026-06-30",
        ["hour"] = 24,
        ["listPrice"] = 15000,
        ["learningCredit"] = 2.5,
        ["canRepeat"] = true,
        ["outline"] = "大綱",
    };

    private async Task<Course> GetCourse(int id) =>
        (await _client.GetFromJsonAsync<Course>($"{Url}/{id}"))!;

    private async Task<IEnumerable<int>> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CourseListItem[]>())!.Select(c => c.Pkid);
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_orders_by_display_order_then_newest_first()
    {
        var courses = (await _client.GetFromJsonAsync<CourseListItem[]>(Url))!;
        Assert.Equal([3, 2, 1], courses.Select(c => c.Pkid));
    }

    [Fact]
    public async Task List_includes_the_labels_of_the_related_rows()
    {
        var courses = (await _client.GetFromJsonAsync<CourseListItem[]>(Url))!.ToDictionary(c => c.Pkid);

        Assert.Equal("微軟", courses[1].Partner.Name);
        Assert.Equal("雲端", courses[1].CourseGroup!.Description);
        Assert.Equal("已上架", courses[1].PublishStatus.Description);
        Assert.Null(courses[2].CourseGroup);
        Assert.Equal("思科", courses[2].Partner.Name);
        Assert.Equal(new DateOnly(2026, 1, 1), courses[1].ScheduleOn);
        Assert.Equal(12000, courses[1].ListPrice);
        Assert.Equal(1.5m, courses[1].LearningCredit);
        Assert.True(courses[1].CanRepeat);
    }

    [Theory]
    [InlineData(" azure ", 1)]
    [InlineData("CCNA", 2)]
    [InlineData("pLX1", 3)]
    [InlineData("azure-900", 1)]
    [InlineData("%", 1)] // LIKE wildcards matched literally
    [InlineData("_", 3)]
    public async Task Query_filters_by_keyword(string keyword, int expected) =>
        Assert.Equal([expected], await Query(new { keyword }));

    [Fact]
    public async Task Query_filters_by_related_rows_and_flag()
    {
        Assert.Equal([3, 2], await Query(new { partnerPkid = 2 }));
        Assert.Equal([1], await Query(new { courseGroupPkid = 1 }));
        Assert.Equal([3, 1], await Query(new { publishStatusPkid = 2 }));
        Assert.Equal([1], await Query(new { canRepeat = true }));
        Assert.Equal([3, 2], await Query(new { canRepeat = false }));
        Assert.Equal([3], await Query(new { partnerPkid = 2, publishStatusPkid = 2 }));
    }

    [Fact]
    public async Task Query_filters_by_inclusive_date_ranges()
    {
        Assert.Equal([2], await Query(new { scheduleOnFrom = "2026-02-01", scheduleOnTo = "2026-03-01" }));
        Assert.Equal([2, 1], await Query(new { scheduleOnFrom = "2026-01-01" }));
        Assert.Equal([3], await Query(new { scheduleOffTo = "2025-12-31" }));
        Assert.Equal([1], await Query(new { scheduleOffFrom = "2026-12-31", scheduleOffTo = "2026-12-31" }));
    }

    [Fact]
    public async Task Query_returns_nothing_when_no_course_matches() =>
        Assert.Empty(await Query(new { keyword = "不存在" }));

    // ---- View ----

    [Fact]
    public async Task GetById_returns_the_course_with_long_texts()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("UPDATE Course SET Outline = N'大綱', OfficialTitle = N'Official' WHERE pkid = 1");

        var course = await GetCourse(1);

        Assert.Equal("Azure 基礎 100%", course.Title);
        Assert.Equal("Official", course.OfficialTitle);
        Assert.Equal("azure-900", course.FriendlyUrl);
        Assert.Equal("大綱", course.Outline);
        Assert.Null(course.Note);
        Assert.Equal(1, course.Partner.Pkid);
        Assert.Equal("雲端", course.CourseGroup!.Description);
    }

    [Theory]
    [InlineData("9999")]
    [InlineData("0")]
    [InlineData("-1")]
    [InlineData("abc")]
    public async Task GetById_returns_404_for_unknown_or_invalid_id(string id) =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);

    // ---- Add ----

    [Fact]
    public async Task Create_persists_course_and_ignores_the_given_pkid()
    {
        var response = await _client.PostAsJsonAsync(Url, Body(pkid: 1));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var course = (await _client.GetFromJsonAsync<Course>(response.Headers.Location))!;
        Assert.True(course.Pkid > 3);
        Assert.Equal("甲骨文課程", course.Title);
        Assert.Equal("大綱", course.Outline);
        Assert.Null(course.CourseGroup);
        Assert.Equal(2.5m, course.LearningCredit);
        Assert.Equal(new DateOnly(2026, 6, 30), course.ScheduleOff);
        Assert.Equal("Azure 基礎 100%", (await GetCourse(1)).Title);
    }

    [Fact]
    public async Task Create_stores_blank_optional_texts_as_null()
    {
        var body = Body();
        body["officialTitle"] = "";
        body["outline"] = "";
        body["courseGroupPkid"] = 1;

        var response = await _client.PostAsJsonAsync(Url, body);

        var course = (await _client.GetFromJsonAsync<Course>(response.Headers.Location))!;
        Assert.Null(course.OfficialTitle);
        Assert.Null(course.Outline);
        Assert.Equal(1, course.CourseGroup!.Pkid);
    }

    public static TheoryData<string, object?> InvalidFields => new()
    {
        { "title", null }, { "title", "" }, { "title", "   " }, { "title", new string('x', 201) },
        { "officialTitle", new string('x', 301) },
        { "courseId", "" }, { "courseId", "微軟" }, { "courseId", new string('x', 51) },
        { "prodCourseId", "" }, { "prodCourseId", "微軟" }, { "prodCourseId", new string('x', 51) },
        { "friendlyUrl", "" }, { "friendlyUrl", new string('x', 101) },
        { "displayOrder", null }, { "partnerPkid", null }, { "publishStatusPkid", null },
        { "scheduleOn", null }, { "scheduleOff", null },
        { "hour", null }, { "hour", -1 }, { "hour", 32768 },
        { "listPrice", null }, { "listPrice", -1 }, { "listPrice", 1000000000 },
        { "learningCredit", null }, { "learningCredit", -0.5 }, { "learningCredit", 100000000 },
        { "canRepeat", null },
        { "material", new string('x', 501) }, { "objective", new string('x', 4001) },
        { "target", new string('x', 501) }, { "prerequisites", new string('x', 4001) },
        { "note", new string('x', 4001) }, { "otherInfo", new string('x', 4001) },
    };

    [Theory]
    [MemberData(nameof(InvalidFields), DisableDiscoveryEnumeration = true)]
    public async Task Create_and_update_return_400_for_invalid_field(string field, object? value)
    {
        var body = Body(pkid: 1);
        body[field] = value;

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, body)).StatusCode);
    }

    [Fact]
    public async Task Create_returns_400_when_a_required_field_is_omitted()
    {
        var body = Body();
        body.Remove("canRepeat");

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    [Fact]
    public async Task Create_accepts_values_at_the_limits()
    {
        var body = Body();
        body["title"] = new string('x', 200);
        body["courseId"] = new string('x', 50);
        body["hour"] = 32767;
        body["listPrice"] = 999999999;
        body["learningCredit"] = 99999999.9;
        body["objective"] = new string('x', 4000);

        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    [Theory]
    [InlineData("partnerPkid", 99)]
    [InlineData("courseGroupPkid", 99)]
    [InlineData("publishStatusPkid", 99)]
    public async Task Create_and_update_return_400_with_a_message_for_an_unknown_related_row(string field, int value)
    {
        var body = Body(pkid: 1);
        body[field] = value;

        var created = await _client.PostAsJsonAsync(Url, body);
        var updated = await _client.PutAsJsonAsync(Url, body);

        Assert.Equal(HttpStatusCode.BadRequest, created.StatusCode);
        Assert.Contains("不存在", (await created.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
        Assert.Equal(HttpStatusCode.BadRequest, updated.StatusCode);
        Assert.Equal("Azure 基礎 100%", (await GetCourse(1)).Title);
    }

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_only_the_given_course()
    {
        var body = Body(pkid: 1);
        body["courseGroupPkid"] = null;

        var response = await _client.PutAsJsonAsync(Url, body);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var course = await GetCourse(1);
        Assert.Equal("甲骨文課程", course.Title);
        Assert.Null(course.CourseGroup);
        Assert.True(course.CanRepeat);
        Assert.Equal("思科網路", (await GetCourse(2)).Title);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body(pkid: 9999))).StatusCode);

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_course()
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
    public async Task Delete_returns_409_and_keeps_the_link_when_a_job_category_is_linked()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            INSERT INTO JobCategory (Description) VALUES (N'工程師');
            INSERT INTO CourseJobCategories (Course_pkid, JobCategory_pkid) VALUES (1, (SELECT MIN(pkid) FROM JobCategory));
            """);

        var response = await _client.DeleteAsync($"{Url}/1");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("無法刪除", (await response.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
        Assert.Equal(1, (await GetCourse(1)).Pkid);
        Assert.Equal(1, await connection.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM CourseJobCategories"));
    }

    [Fact]
    public async Task Delete_returns_409_when_a_faq_belongs_to_the_course()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync(
            "INSERT INTO CourseFAQ (Course_pkid, Answer, DisplayOrder) VALUES (1, N'答', 1)");

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
        Assert.Equal(1, (await GetCourse(1)).Pkid);
    }

    private record ProblemBody(string Detail);
}
