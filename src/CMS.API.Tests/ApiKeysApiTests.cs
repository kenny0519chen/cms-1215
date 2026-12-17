using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

public class ApiKeysApiTests(TokenUsageApiFixture fixture) : IClassFixture<TokenUsageApiFixture>
{
    private const string Url = "/api/api-keys";

    private async Task<HttpClient> UserAsync(params string[] roles)
    {
        var userId = $"u{Guid.NewGuid():N}";
        await fixture.AddUserAsync(userId);
        return fixture.ClientFor(userId, roles);
    }

    private static async Task<JsonElement> CreateKeyAsync(HttpClient client, string name = "laptop")
    {
        var response = await client.PostAsJsonAsync(Url, new { name });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<List<JsonElement>> ListAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<JsonElement>>(Url))!;

    [Fact]
    public async Task Create_ReturnsThePlainKeyOnce_AndListNeverDoes()
    {
        var client = await UserAsync();
        var created = await CreateKeyAsync(client);

        var key = created.GetProperty("key").GetString()!;
        Assert.True(key.Length >= 40);
        var listed = Assert.Single(await ListAsync(client));
        Assert.Equal("laptop", listed.GetProperty("name").GetString());
        Assert.InRange(listed.GetProperty("createdTime").GetDateTime(), DateTime.Now.AddMinutes(-5), DateTime.Now.AddMinutes(5));
        Assert.DoesNotContain(key, listed.GetRawText());
        Assert.Equal(JsonValueKind.Null, listed.GetProperty("revokedTime").ValueKind);
    }

    [Fact]
    public async Task AUser_CanHoldSeveralKeys_AndRevokingOneLeavesTheOthers()
    {
        var client = await UserAsync();
        var laptop = (await CreateKeyAsync(client, "laptop")).GetProperty("pkid").GetInt32();
        await CreateKeyAsync(client, "desktop");

        await client.DeleteAsync($"{Url}/{laptop}");

        Assert.Equal(
            [("desktop", false), ("laptop", true)],
            (await ListAsync(client)).Select(k =>
                (k.GetProperty("name").GetString()!, k.GetProperty("revokedTime").ValueKind != JsonValueKind.Null)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Create_WithoutAName_Returns400(string name) =>
        Assert.Equal(HttpStatusCode.BadRequest, (await (await UserAsync()).PostAsJsonAsync(Url, new { name })).StatusCode);

    [Fact]
    public async Task Keys_ArePrivateToTheirOwner()
    {
        var owner = await UserAsync();
        var pkid = (await CreateKeyAsync(owner)).GetProperty("pkid").GetInt32();
        var other = await UserAsync();

        Assert.Empty(await ListAsync(other));
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"{Url}/{pkid}")).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task OwnerOrAdmin_CanRevoke(bool asAdmin)
    {
        var owner = await UserAsync();
        var pkid = (await CreateKeyAsync(owner)).GetProperty("pkid").GetInt32();
        var actor = asAdmin ? await UserAsync("Admin") : owner;

        Assert.Equal(HttpStatusCode.NoContent, (await actor.DeleteAsync($"{Url}/{pkid}")).StatusCode);

        Assert.NotEqual(JsonValueKind.Null, Assert.Single(await ListAsync(owner)).GetProperty("revokedTime").ValueKind);
    }

    [Fact]
    public async Task CreateAndRevoke_AreAudited_WithoutTheKeyOrItsHash()
    {
        var client = await UserAsync();
        var created = await CreateKeyAsync(client);
        var pkid = created.GetProperty("pkid").GetInt32();
        await client.DeleteAsync($"{Url}/{pkid}");

        await using var connection = fixture.CreateConnection();
        var rows = (await connection.QueryAsync<(string ActionType, string ActionDesc)>(
            "SELECT ActionType, ActionDesc FROM RowAudit WHERE TableName = 'ApiKey' AND PrimaryKeyValues = @id ORDER BY pkid",
            new { id = pkid.ToString() })).ToList();
        Assert.Equal(["Insert", "Update"], rows.Select(r => r.ActionType));
        Assert.Equal("RevokedTime", rows[1].ActionDesc);
        var key = created.GetProperty("key").GetString()!;
        var hash = await connection.QuerySingleAsync<string>("SELECT KeyHash FROM ApiKey WHERE pkid = @pkid", new { pkid });
        Assert.All(rows, r =>
        {
            Assert.DoesNotContain(key, r.ActionDesc);
            Assert.DoesNotContain(hash, r.ActionDesc);
        });
        Assert.NotEqual(key, hash);
    }
}
