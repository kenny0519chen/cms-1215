using System.Data.Common;
using System.Security.Claims;
using CMS.API.Data;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace CMS.API.Tests;

/// <summary>Reflection logic of RowAuditWriter; no database needed.</summary>
public class RowAuditWriterTests
{
    private class Base
    {
        public int Pkid { get; set; }
        public string Code { get; set; } = "";
    }

    private class Derived : Base
    {
        public string? Title { get; set; }
        public int Hours { get; set; }
        public bool IsActive { get; set; }
    }

    private class NoString
    {
        public int Pkid { get; set; }
    }

    private class NoKey
    {
        public string Name { get; set; } = "";
    }

    private class UnusedConnectionFactory : IDbConnectionFactory
    {
        public Task<DbConnection> OpenAsync(CancellationToken ct = default) =>
            throw new InvalidOperationException("The reflection logic must not touch the database.");
    }

    private class FakeAccessor(HttpContext? context) : IHttpContextAccessor
    {
        public HttpContext? HttpContext { get; set; } = context;
    }

    private static RowAuditWriter WriterFor(ClaimsPrincipal? user) => new(
        new UnusedConnectionFactory(),
        new FakeAccessor(user is null ? null : new DefaultHttpContext { User = user }));

    private static ClaimsPrincipal SignedIn(string userName) =>
        new(new ClaimsIdentity([new Claim("name", userName)], "Bearer", "name", "role"));

    private static readonly Derived Sample = new() { Pkid = 7, Code = "C-01", Title = "Intro", Hours = 3 };

    [Fact]
    public void Insert_UsesFirstStringPropertyAsActionDesc()
    {
        var entry = WriterFor(null).BuildInsert("Course", Sample);

        Assert.Equal("Insert", entry.ActionType);
        Assert.Equal("Course", entry.TableName);
        Assert.Equal("C-01", entry.ActionDesc);
    }

    [Fact]
    public void Delete_UsesFirstStringPropertyAsActionDesc()
    {
        var entry = WriterFor(null).BuildDelete("Course", Sample);

        Assert.Equal("Delete", entry.ActionType);
        Assert.Equal("C-01", entry.ActionDesc);
    }

    [Fact]
    public void FirstStringProperty_ComesFromBaseClassBeforeDerivedClass()
    {
        // Title is declared on Derived, Code on Base: Code comes first.
        var entry = WriterFor(null).BuildInsert("Course", new Derived { Code = "base", Title = "derived" });

        Assert.Equal("base", entry.ActionDesc);
    }

    [Fact]
    public void Insert_WithoutStringProperty_HasNullActionDesc() =>
        Assert.Null(WriterFor(null).BuildInsert("T", new NoString { Pkid = 1 }).ActionDesc);

    [Fact]
    public void Update_ListsExactlyTheChangedPropertyNames()
    {
        var after = new Derived { Pkid = 7, Code = "C-01", Title = "Advanced", Hours = 5, IsActive = false };

        var entry = WriterFor(null).BuildUpdate("Course", Sample, after);

        Assert.NotNull(entry);
        Assert.Equal("Update", entry.ActionType);
        Assert.Equal("Title,Hours", entry.ActionDesc);
    }

    [Fact]
    public void Update_TreatsNullToValueAsChanged()
    {
        var after = new Derived { Pkid = 7, Code = "C-01", Title = null, Hours = 3 };

        Assert.Equal("Title", WriterFor(null).BuildUpdate("Course", Sample, after)!.ActionDesc);
    }

    [Fact]
    public void Update_WithNothingChanged_ProducesNoRow()
    {
        var same = new Derived { Pkid = 7, Code = "C-01", Title = "Intro", Hours = 3 };

        Assert.Null(WriterFor(null).BuildUpdate("Course", Sample, same));
    }

    [Fact]
    public async Task LogUpdate_WithNothingChanged_DoesNotOpenAConnection()
    {
        var same = new Derived { Pkid = 7, Code = "C-01", Title = "Intro", Hours = 3 };

        // UnusedConnectionFactory throws if it is used.
        Assert.Null(await Record.ExceptionAsync(() => WriterFor(null).LogUpdate("Course", Sample, same)));
    }

    [Fact]
    public void PrimaryKeyValues_ReadsPkid() =>
        Assert.Equal("7", WriterFor(null).BuildInsert("Course", Sample).PrimaryKeyValues);

    [Fact]
    public void EntityWithoutPkid_Throws() =>
        Assert.Throws<InvalidOperationException>(() => WriterFor(null).BuildInsert("T", new NoKey()));

    [Fact]
    public void UserName_IsReadFromTheNameClaim() =>
        Assert.Equal("Alice", WriterFor(SignedIn("Alice")).BuildInsert("Course", Sample).UserName);

    [Fact]
    public void UserName_IsSystem_WithoutHttpContext() =>
        Assert.Equal("system", WriterFor(null).BuildInsert("Course", Sample).UserName);

    [Fact]
    public void UserName_IsSystem_WhenNotAuthenticated() =>
        Assert.Equal("system", WriterFor(new ClaimsPrincipal(new ClaimsIdentity())).BuildInsert("Course", Sample).UserName);

    [Fact]
    public void ActionDesc_IsTruncatedTo1000Characters()
    {
        var entry = WriterFor(null).BuildInsert("Course", new Derived { Pkid = 1, Code = new string('x', 1500) });

        Assert.Equal(1000, entry.ActionDesc!.Length);
    }

    [Fact]
    public void ActionDesc_At1000Characters_IsKept()
    {
        var entry = WriterFor(null).BuildInsert("Course", new Derived { Pkid = 1, Code = new string('x', 1000) });

        Assert.Equal(1000, entry.ActionDesc!.Length);
    }
}

/// <summary>Writes through to a throwaway database that has the RowAudit table (admin.sql).</summary>
public class RowAuditWriterDatabaseTests(PublishStatusApiFixture fixture) : IClassFixture<PublishStatusApiFixture>
{
    private class Entity
    {
        public int Pkid { get; set; }
        public string Name { get; set; } = "";
    }

    [Fact]
    public async Task LogInsert_InsertsOneRowIntoRowAudit()
    {
        using var scope = fixture.Services.CreateScope();
        var writer = scope.ServiceProvider.GetRequiredService<RowAuditWriter>();

        await writer.LogInsert("Course", new Entity { Pkid = 42, Name = "資料庫導論" });

        await using var connection = fixture.CreateConnection();
        var row = await connection.QuerySingleAsync<(string TableName, string UserName, string PrimaryKeyValues, string ActionType, string ActionDesc, DateTime DateTime)>(
            "SELECT TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime] FROM RowAudit WHERE PrimaryKeyValues = '42'");
        Assert.Equal(("Course", "system", "42", "Insert"), (row.TableName, row.UserName, row.PrimaryKeyValues, row.ActionType));
        Assert.Equal("資料庫導論", row.ActionDesc);
        Assert.True(Math.Abs((DateTime.Now - row.DateTime).TotalMinutes) < 5);
    }
}
