using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

/// <summary>Partner is the retrofitted repository that stands for all of them: each write leaves one RowAudit row.</summary>
public class RowAuditRepositoryTests(PartnerApiFixture fixture) : IClassFixture<PartnerApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/partners";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    private record Audit(string TableName, string UserName, string PrimaryKeyValues, string ActionType, string? ActionDesc);

    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM RowAudit;
            DELETE FROM Course; DELETE FROM Certification; DELETE FROM PartnerCourseGroup;
            DELETE FROM CourseGroup; DELETE FROM PublishStatus; DELETE FROM Partner;
            SET IDENTITY_INSERT Partner ON;
            INSERT INTO Partner
                (pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
            VALUES (1, N'微軟', 'MS', N'Microsoft 課程', N'原廠甲', 20, 'ms_logo.png');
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
        ["displayOrder"] = 5,
        ["imageFilename"] = "oracle.png",
    };

    private async Task<List<Audit>> AuditRows()
    {
        await using var connection = fixture.CreateConnection();
        return (await connection.QueryAsync<Audit>(
            "SELECT TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc FROM RowAudit ORDER BY pkid")).AsList();
    }

    [Fact]
    public async Task Create_writes_an_Insert_row_with_the_first_string_column()
    {
        var response = await _client.PostAsJsonAsync(Url, Body());
        var created = (await response.Content.ReadFromJsonAsync<Partner>())!;

        var audit = Assert.Single(await AuditRows());
        Assert.Equal(new Audit("Partner", "Tester", created.Pkid.ToString(), "Insert", "甲骨文"), audit);
    }

    [Fact]
    public async Task Update_writes_an_Update_row_listing_exactly_the_changed_columns()
    {
        var body = Body(pkid: 1);
        body["name"] = "微軟"; // unchanged
        body["appKey"] = "MS"; // unchanged
        body["nameOnPartnerMenu"] = "Microsoft 課程"; // unchanged
        body["nameOnCourseDetailPage"] = "原廠甲"; // unchanged
        body["displayOrder"] = 99; // changed
        body["imageFilename"] = null; // changed

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(Url, body)).StatusCode);

        var audit = Assert.Single(await AuditRows());
        Assert.Equal(new Audit("Partner", "Tester", "1", "Update", "DisplayOrder,ImageFilename"), audit);
    }

    [Fact]
    public async Task Update_that_changes_nothing_writes_no_row()
    {
        var body = Body(pkid: 1);
        body["name"] = "微軟";
        body["appKey"] = "MS";
        body["nameOnPartnerMenu"] = "Microsoft 課程";
        body["nameOnCourseDetailPage"] = "原廠甲";
        body["displayOrder"] = 20;
        body["imageFilename"] = "ms_logo.png";

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(Url, body)).StatusCode);

        Assert.Empty(await AuditRows());
    }

    [Fact]
    public async Task Delete_writes_a_Delete_row_with_the_first_string_column()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/1")).StatusCode);

        var audit = Assert.Single(await AuditRows());
        Assert.Equal(new Audit("Partner", "Tester", "1", "Delete", "微軟"), audit);
    }

    [Fact]
    public async Task Update_of_a_missing_row_writes_no_row()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body(pkid: 9999))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/9999")).StatusCode);

        Assert.Empty(await AuditRows());
    }

    [Fact]
    public async Task Delete_that_fails_because_the_partner_is_in_use_writes_no_row()
    {
        await using (var connection = fixture.CreateConnection())
            await connection.ExecuteAsync("INSERT INTO Certification (Partner_pkid, Title) VALUES (1, N'MCSA')");

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"{Url}/1")).StatusCode);

        Assert.Empty(await AuditRows());
    }

    [Fact]
    public async Task Create_that_fails_writes_no_row()
    {
        // AppKey is ASCII-only, so this is rejected before the repository; a duplicate pkid cannot happen on an identity.
        var body = Body();
        body["appKey"] = "非ASCII";

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync(Url, body)).StatusCode);

        Assert.Empty(await AuditRows());
    }

    [Fact]
    public async Task The_change_is_rolled_back_when_its_audit_row_cannot_be_written()
    {
        // Same transaction: if the audit insert fails, the change must not survive.
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("EXEC sp_rename 'dbo.RowAudit', 'RowAudit_off'");
        try
        {
            var body = Body(pkid: 1);
            body["displayOrder"] = 99;
            var response = await _client.PutAsJsonAsync(Url, body);

            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
            Assert.Equal(20, await connection.ExecuteScalarAsync<int>("SELECT DisplayOrder FROM Partner WHERE pkid = 1"));
        }
        finally
        {
            await connection.ExecuteAsync("EXEC sp_rename 'dbo.RowAudit_off', 'RowAudit'");
        }
    }
}
