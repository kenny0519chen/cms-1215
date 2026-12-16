using System.Net;
using System.Net.Http.Json;
using Dapper;

namespace CMS.API.Tests;

public class RowAuditApiTests(PublishStatusApiFixture fixture) : IClassFixture<PublishStatusApiFixture>, IAsyncLifetime
{
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    private record Item(DateTime DateTime, string UserName, string ActionType, string? ActionDesc);

    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM RowAudit;
            INSERT INTO RowAudit (TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime]) VALUES
                ('Course', N'alice', '123', 'Insert', N'資料庫導論', '2026-06-01 09:00'),
                ('Course', N'bob',   '123', 'Update', 'Title,Hour',   '2026-06-04 14:30'),
                ('Course', N'carol', '123', 'Update', 'Hour',         '2026-06-02 10:00'),
                ('Course', N'alice', '1230', 'Insert', N'別筆',        '2026-06-05 08:00'),
                ('Course', N'alice', '12',  'Insert', N'別筆',        '2026-06-05 08:00'),
                ('Partner', N'dave', '123', 'Delete', N'同編號別表',   '2026-06-06 08:00');
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Returns_only_the_rows_of_the_table_and_pkid_newest_first()
    {
        var items = (await _client.GetFromJsonAsync<Item[]>("/api/rowaudit?tableName=Course&pkid=123"))!;

        Assert.Equal(["bob", "carol", "alice"], items.Select(i => i.UserName));
        Assert.Equal(new Item(new DateTime(2026, 6, 4, 14, 30, 0), "bob", "Update", "Title,Hour"), items[0]);
        Assert.Equal("資料庫導論", items[2].ActionDesc);
    }

    [Fact]
    public async Task Rows_in_the_same_instant_come_newest_inserted_first()
    {
        await using (var connection = fixture.CreateConnection())
            await connection.ExecuteAsync("""
                INSERT INTO RowAudit (TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime]) VALUES
                    ('Tie', N'first', '7', 'Insert', N'a', '2026-06-07 08:00'),
                    ('Tie', N'second', '7', 'Update', N'b', '2026-06-07 08:00');
                """);

        var items = (await _client.GetFromJsonAsync<Item[]>("/api/rowaudit?tableName=Tie&pkid=7"))!;

        Assert.Equal(["second", "first"], items.Select(i => i.UserName));
    }

    [Fact]
    public async Task Returns_an_empty_list_for_a_record_without_history()
    {
        var items = (await _client.GetFromJsonAsync<Item[]>("/api/rowaudit?tableName=Course&pkid=999"))!;

        Assert.Empty(items);
    }

    [Theory]
    [InlineData("/api/rowaudit")]
    [InlineData("/api/rowaudit?tableName=Course")]
    [InlineData("/api/rowaudit?pkid=123")]
    [InlineData("/api/rowaudit?tableName=Course&pkid=abc")]
    public async Task Rejects_missing_or_malformed_parameters(string url) =>
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync(url)).StatusCode);

    [Fact]
    public async Task Requires_a_signed_in_user()
    {
        var response = await fixture.CreateClient().GetAsync("/api/rowaudit?tableName=Course&pkid=123");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
