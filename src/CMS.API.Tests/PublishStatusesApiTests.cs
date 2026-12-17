using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class PublishStatusesApiTests(PublishStatusApiFixture fixture)
    : IClassFixture<PublishStatusApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/publish-statuses";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // Every test starts from the same data. Status 2 is used by a course.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            -- Stands in for the real Course table, which admin.sql does not contain.
            IF OBJECT_ID('Course') IS NULL
                CREATE TABLE Course (PublishStatus_pkid tinyint NOT NULL
                    CONSTRAINT FK_Course_PublishStatus REFERENCES PublishStatus (pkid));
            DELETE FROM Course; DELETE FROM PublishStatus;
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued) VALUES
                (3, N'停用_Old', 0, 0, 1),
                (1, N'草稿 Draft', 1, 0, 0),
                (2, N'已發布 100%', 0, 1, 0);
            INSERT INTO Course (PublishStatus_pkid) VALUES (2);
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<PublishStatus> GetStatus(int id) =>
        (await _client.GetFromJsonAsync<PublishStatus>($"{Url}/{id}"))!;

    private async Task<IEnumerable<int>> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PublishStatus[]>())!.Select(s => (int)s.Pkid);
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_returns_statuses_ordered_by_pkid()
    {
        var statuses = (await _client.GetFromJsonAsync<PublishStatus[]>(Url))!;
        Assert.Equal([1, 2, 3], statuses.Select(s => (int)s.Pkid));
    }

    [Fact]
    public async Task Query_without_filters_returns_everything() =>
        Assert.Equal([1, 2, 3], await Query(new { }));

    [Theory]
    [InlineData(" draft ", 1)]
    [InlineData("已發布", 2)]
    [InlineData("%", 2)] // LIKE wildcards matched literally
    [InlineData("_", 3)]
    public async Task Query_filters_by_keyword(string keyword, int expected) =>
        Assert.Equal([expected], await Query(new { keyword }));

    [Fact]
    public async Task Query_filters_by_each_flag()
    {
        Assert.Equal([1], await Query(new { isDraft = true }));
        Assert.Equal([2, 3], await Query(new { isDraft = false }));
        Assert.Equal([2], await Query(new { isPublished = true }));
        Assert.Equal([1, 3], await Query(new { isPublished = false }));
        Assert.Equal([3], await Query(new { isDiscontinued = true }));
        Assert.Equal([1, 2], await Query(new { isDiscontinued = false }));
    }

    [Fact]
    public async Task Query_combines_filters_with_and()
    {
        Assert.Equal([3], await Query(new { isDraft = false, isPublished = false }));
        Assert.Empty(await Query(new { keyword = "Draft", isDraft = false }));
    }

    // ---- View ----

    [Fact]
    public async Task GetById_returns_status()
    {
        var status = await GetStatus(1);

        Assert.Equal(1, status.Pkid);
        Assert.Equal("草稿 Draft", status.Description);
        Assert.True(status.IsDraft);
        Assert.False(status.IsPublished);
        Assert.False(status.IsDiscontinued);
    }

    [Theory]
    [InlineData("99")]
    [InlineData("256")]
    [InlineData("-1")]
    [InlineData("abc")]
    public async Task GetById_returns_404_for_unknown_or_invalid_id(string id) =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);

    // ---- Add ----

    [Theory]
    [InlineData(0)]
    [InlineData(255)]
    public async Task Create_persists_status_with_given_pkid(int pkid)
    {
        var response = await _client.PostAsJsonAsync(Url,
            new { pkid, description = "審核中", isDraft = true, isPublished = false, isDiscontinued = true });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var status = (await _client.GetFromJsonAsync<PublishStatus>(response.Headers.Location))!;
        Assert.Equal(pkid, status.Pkid);
        Assert.Equal("審核中", status.Description);
        Assert.True(status.IsDraft);
        Assert.False(status.IsPublished);
        Assert.True(status.IsDiscontinued);
    }

    [Fact]
    public async Task Create_returns_409_for_duplicate_pkid()
    {
        var response = await _client.PostAsJsonAsync(Url, new { pkid = 1, description = "Again", isDraft = false, isPublished = false, isDiscontinued = false });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("已存在", (await response.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
        Assert.Equal("草稿 Draft", (await GetStatus(1)).Description);
    }

    public static TheoryData<int?, string?> InvalidStatuses => new()
    {
        { null, "Name" },
        { -1, "Name" },
        { 256, "Name" },
        { 1, null },
        { 1, "" },
        { 1, "   " },
        { 1, new string('x', 51) },
    };

    [Theory]
    [MemberData(nameof(InvalidStatuses))]
    public async Task Create_and_update_return_400_for_invalid_input(int? pkid, string? description)
    {
        var body = new { pkid, description };

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, body)).StatusCode);
    }

    [Fact]
    public async Task Create_returns_400_when_pkid_is_omitted() =>
        Assert.Equal(HttpStatusCode.BadRequest,
            (await _client.PostAsJsonAsync(Url, new { description = "Name" })).StatusCode);

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_only_the_given_status()
    {
        var response = await _client.PutAsJsonAsync(Url,
            new { pkid = 1, description = "New", isDraft = false, isPublished = true, isDiscontinued = true });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var updated = await GetStatus(1);
        Assert.Equal("New", updated.Description);
        Assert.False(updated.IsDraft);
        Assert.True(updated.IsPublished);
        Assert.True(updated.IsDiscontinued);
        Assert.Equal("停用_Old", (await GetStatus(3)).Description);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound,
            (await _client.PutAsJsonAsync(Url, new { pkid = 99, description = "X", isDraft = false, isPublished = false, isDiscontinued = false })).StatusCode);

    [Fact]
    public async Task Create_and_update_return_400_when_a_flag_is_omitted()
    {
        var body = new { pkid = 1, description = "X", isDraft = true, isPublished = false };

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync(Url, body)).StatusCode);
        Assert.Equal("草稿 Draft", (await GetStatus(1)).Description);
    }

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_status()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/1")).StatusCode);
    }

    [Fact]
    public async Task Delete_returns_409_when_status_is_in_use()
    {
        var response = await _client.DeleteAsync($"{Url}/2");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("無法刪除", (await response.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
        Assert.Equal(2, (await GetStatus(2)).Pkid);
    }

    // ---- Lookup ----

    [Fact]
    public async Task Lookup_returns_statuses_ordered_by_pkid()
    {
        var items = (await _client.GetFromJsonAsync<PublishStatusLookup[]>("/api/lookups/publish-statuses"))!;

        Assert.Equal([1, 2, 3], items.Select(s => (int)s.Pkid));
        Assert.Equal("草稿 Draft", items[0].Description);
    }

    private record ProblemBody(string Detail);
}
