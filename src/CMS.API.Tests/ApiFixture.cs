using System.Net.Http.Headers;
using System.Text.RegularExpressions;
using CMS.API.Data;
using Dapper;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;

namespace CMS.API.Tests;

/// <summary>
/// Hosts the API in memory against a throwaway database built from a script in database\.
/// The real CMS database is never touched. Set CMS_TEST_SERVER to use a server other than .\SQLEXPRESS.
/// </summary>
public partial class ApiFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _database = $"CMS_Test_{Guid.NewGuid():N}";

    [GeneratedRegex(@"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex BatchSeparator();

    [GeneratedRegex(@"^\s*USE\s", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex UseStatement();

    /// <summary>
    /// Schema scripts to load, in order. Override it to test tables outside auth.sql, listing first any script
    /// whose tables another one needs.
    /// </summary>
    protected virtual IReadOnlyList<string> Scripts => ["auth.sql"];

    /// <summary>Override it to leave out statements of the script that cannot run on a new database.</summary>
    protected virtual bool SkipBatch(string batch) => false;

    private static string ConnectionString(string database) => new SqlConnectionStringBuilder
    {
        DataSource = Environment.GetEnvironmentVariable("CMS_TEST_SERVER") ?? @".\SQLEXPRESS",
        InitialCatalog = database,
        IntegratedSecurity = true,
        TrustServerCertificate = true,
        Encrypt = false,
    }.ConnectionString;

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseSetting("ConnectionStrings:CMS", ConnectionString(_database));

    public SqlConnection CreateConnection() => new(ConnectionString(_database));

    public async Task InitializeAsync()
    {
        await using (var master = new SqlConnection(ConnectionString("master")))
            await master.ExecuteAsync($"CREATE DATABASE [{_database}]");

        var script = "";
        foreach (var name in Scripts)
            script += await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, name)) + "\nGO\n";
        var batches = BatchSeparator().Split(script)
            // Dropping "USE [CMS]" keeps the script inside the throwaway database.
            .Where(batch => !string.IsNullOrWhiteSpace(batch)
                && !UseStatement().IsMatch(batch)
                && !SkipBatch(batch));

        await using var connection = CreateConnection();
        await connection.OpenAsync();
        foreach (var batch in batches)
            await connection.ExecuteAsync(batch);

        // Every repository writes RowAudit rows, but only admin.sql has the table. Same schema as admin.sql.
        await connection.ExecuteAsync("""
            IF OBJECT_ID(N'dbo.RowAudit') IS NULL
                CREATE TABLE [dbo].[RowAudit](
                    [pkid] [int] IDENTITY(1,1) NOT NULL,
                    [TableName] [varchar](50) NOT NULL,
                    [UserName] [nvarchar](100) NOT NULL,
                    [PrimaryKeyValues] [nvarchar](100) NOT NULL,
                    [ActionType] [varchar](20) NOT NULL,
                    [ActionDesc] [varchar](1000) NULL,
                    [DateTime] [datetime] NOT NULL,
                    CONSTRAINT [PK_RowAudit] PRIMARY KEY CLUSTERED ([pkid] ASC));
            """);

        // Every endpoint but login needs a token, so each database gets the key that tokens are signed with.
        await connection.ExecuteAsync($$"""
            IF OBJECT_ID(N'dbo.SysConfig') IS NULL
                CREATE TABLE dbo.SysConfig (configKey nvarchar(200) NOT NULL PRIMARY KEY, configValue nvarchar(4000) NOT NULL);
            DELETE FROM dbo.SysConfig WHERE configKey = N'appConfig';
            INSERT INTO dbo.SysConfig (configKey, configValue)
                VALUES (N'appConfig', N'{"symmetricSecurityKey":"{{SigningKey}}"}');
            """);
    }

    /// <summary>The key seeded into SysConfig by <see cref="InitializeAsync"/>.</summary>
    public const string SigningKey = "fixture-signing-key-0123456789abcdef-xyz";

    /// <summary>A token signed with <see cref="SigningKey"/>, as login would issue it.</summary>
    public static string CreateToken(params string[] roles) => JwtTokenFactory.Create(
        $$"""{"symmetricSecurityKey":"{{SigningKey}}"}""", "tester", "Tester", roles);

    /// <summary>A client that sends a valid Bearer token on every request.</summary>
    public HttpClient CreateAuthenticatedClient()
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", CreateToken("Admin"));
        return client;
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        SqlConnection.ClearAllPools();
        await using var master = new SqlConnection(ConnectionString("master"));
        await master.ExecuteAsync($"""
            IF DB_ID('{_database}') IS NOT NULL
            BEGIN
                ALTER DATABASE [{_database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
                DROP DATABASE [{_database}];
            END
            """);
    }
}
