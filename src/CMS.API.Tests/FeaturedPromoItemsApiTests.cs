using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class FeaturedPromoItemsApiTests(FeaturedPromoItemApiFixture fixture)
    : IClassFixture<FeaturedPromoItemApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/featured-promo-items";
    private readonly HttpClient _client = fixture.CreateAuthenticatedClient();

    // The week under test is Monday 2026-03-16 to Sunday 2026-03-22.
    // Every test starts from centers 1-2, promotions 1-3 and items 1-7.
    public async Task InitializeAsync()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            DELETE FROM FeaturedPromoItem; DELETE FROM Promotion2; DELETE FROM PublishStatus; DELETE FROM TrainingCenter;
            SET IDENTITY_INSERT TrainingCenter ON;
            INSERT INTO TrainingCenter (pkid, Name, AppKey, DisplayOrder, City, Address, PhoneNumber, FaxNumber,
                Transportation, MapImageFilename, CourseRegistrationEmail, SeminarRegistrationEmail, ServiceEmail,
                IsDefault, TestCenterAddress, TestCenterPhone, TestCenterFax, PrometricCode, VueCode,
                CorporateSalesPhone, SkillTrainingFax, MarketingPhone, SalesEmail, RetainEmailAddress, CustomerServiceExt)
            VALUES
                (1, N'新竹', 'HC', 20, '', '', '', '', '', '', '', '', '', 0, '', '', '', '', '', '', '', '', '', '', ''),
                (2, N'台北', 'TP', 10, '', '', '', '', '', '', '', '', '', 1, '', '', '', '', '', '', '', '', '', '', '');
            SET IDENTITY_INSERT TrainingCenter OFF;
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued) VALUES (1, N'已上架', 0, 1, 0);
            SET IDENTITY_INSERT Promotion2 ON;
            INSERT INTO Promotion2 (pkid, PublishStatus_pkid, ObjectId, PromoCode, Topic, Description, DisplayOrder, ScheduleOn, ScheduleOff)
            VALUES
                (1, 1, NEWID(), N'251211_GoogleAI', N'促銷一', N'說明一', 1, '2026-01-01', '2026-12-31'),
                (2, 1, NEWID(), N'20251215_n8n', N'促銷二', N'說明二', 2, '2026-01-01', '2026-12-31'),
                (3, 1, NEWID(), N'AI100%', N'促銷三', N'說明三', 3, '2026-01-01', '2026-12-31');
            SET IDENTITY_INSERT Promotion2 OFF;
            SET IDENTITY_INSERT FeaturedPromoItem ON;
            INSERT INTO FeaturedPromoItem (pkid, ScheduleOn, TrainingCenter_pkid, Slot, Promotion_pkid, Topic, Description)
            VALUES
                (1, '2026-03-15', 2, 1, 1, N'上週日', N'd'),
                (2, '2026-03-16', 2, 2, 2, N'週一之二', N'd'),
                (3, '2026-03-16', 2, 1, 1, N'週一之一', N'一次掌握'),
                (4, '2026-03-22', 2, 1, 1, N'週日', N'd'),
                (5, '2026-03-23', 2, 1, 1, N'下週一', N'd'),
                (6, '2026-03-16', 1, 1, 2, N'新竹週一', N'd'),
                (7, '2026-03-17', 2, 2, 1, N'週二之二', N'd');
            SET IDENTITY_INSERT FeaturedPromoItem OFF;
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    /// <summary>A valid request for a free slot: Wednesday, center 2, slot 3.</summary>
    private static Dictionary<string, object?> Body(int pkid = 0) => new()
    {
        ["pkid"] = pkid,
        ["scheduleOn"] = "2026-03-18",
        ["trainingCenterPkid"] = 2,
        ["slot"] = 3,
        ["promotionPkid"] = 2,
        ["topic"] = "n8n自動化三部曲",
        ["description"] = "從自動化新手到企業級AI架構師學習路徑",
    };

    private async Task<FeaturedPromoItem> GetItem(int id) =>
        (await _client.GetFromJsonAsync<FeaturedPromoItem>($"{Url}/{id}"))!;

    private async Task<IEnumerable<int>> Query(object query)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", query);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<FeaturedPromoItem[]>())!.Select(i => i.Pkid);
    }

    private static async Task AssertProblem(HttpStatusCode status, string detail, HttpResponseMessage response)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Contains(detail, (await response.Content.ReadFromJsonAsync<ProblemBody>())!.Detail);
    }

    // ---- List / filter ----

    [Fact]
    public async Task GetAll_orders_by_date_then_center_then_slot()
    {
        var items = (await _client.GetFromJsonAsync<FeaturedPromoItem[]>(Url))!;
        Assert.Equal([1, 3, 2, 6, 7, 4, 5], items.Select(i => i.Pkid));
    }

    [Fact]
    public async Task Query_by_week_includes_monday_and_sunday_but_not_the_days_around() =>
        Assert.Equal([3, 2, 6, 7, 4], await Query(new { scheduleOnFrom = "2026-03-16", scheduleOnTo = "2026-03-22" }));

    [Fact]
    public async Task Query_filters_by_training_center()
    {
        Assert.Equal([6], await Query(new { trainingCenterPkid = 1 }));
        Assert.Equal([1, 3, 2, 7, 4, 5], await Query(new { trainingCenterPkid = 2 }));
        Assert.Empty(await Query(new { trainingCenterPkid = 99 }));
    }

    [Fact]
    public async Task Query_combines_week_and_training_center()
    {
        Assert.Equal([3, 2, 7, 4],
            await Query(new { trainingCenterPkid = 2, scheduleOnFrom = "2026-03-16", scheduleOnTo = "2026-03-22" }));
        Assert.Empty(
            await Query(new { trainingCenterPkid = 1, scheduleOnFrom = "2026-03-23", scheduleOnTo = "2026-03-29" }));
    }

    // ---- View ----

    [Fact]
    public async Task GetById_returns_the_item_with_its_promo_code_and_center()
    {
        var item = await GetItem(3);

        Assert.Equal(new DateOnly(2026, 3, 16), item.ScheduleOn);
        Assert.Equal(1, item.Slot);
        Assert.Equal("週一之一", item.Topic);
        Assert.Equal("一次掌握", item.Description);
        Assert.Equal((1, "251211_GoogleAI"), (item.Promotion.Pkid, item.Promotion.PromoCode));
        Assert.Equal((2, "台北"), (item.TrainingCenter.Pkid, item.TrainingCenter.Name));
    }

    [Theory]
    [InlineData("9999")]
    [InlineData("0")]
    [InlineData("abc")]
    public async Task GetById_and_delete_return_404_for_unknown_or_invalid_id(string id)
    {
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"{Url}/{id}")).StatusCode);
    }

    // ---- Add ----

    [Fact]
    public async Task Create_persists_the_item_and_ignores_the_given_pkid()
    {
        var response = await _client.PostAsJsonAsync(Url, Body(pkid: 1));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var item = (await _client.GetFromJsonAsync<FeaturedPromoItem>(response.Headers.Location))!;
        Assert.True(item.Pkid > 7);
        Assert.Equal(new DateOnly(2026, 3, 18), item.ScheduleOn);
        Assert.Equal(3, item.Slot);
        Assert.Equal(2, item.TrainingCenter.Pkid);
        Assert.Equal("20251215_n8n", item.Promotion.PromoCode);
        Assert.Equal("n8n自動化三部曲", item.Topic);
        Assert.Equal("從自動化新手到企業級AI架構師學習路徑", item.Description);
        Assert.Equal("上週日", (await GetItem(1)).Topic);
    }

    [Fact]
    public async Task Create_returns_409_only_when_date_center_and_slot_are_all_taken()
    {
        var body = Body();
        body["scheduleOn"] = "2026-03-17";
        body["slot"] = 2;
        await AssertProblem(HttpStatusCode.Conflict, "已有資料", await _client.PostAsJsonAsync(Url, body));

        body["trainingCenterPkid"] = 1;
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    public static TheoryData<string, object?> InvalidFields => new()
    {
        { "scheduleOn", null }, { "scheduleOn", "x" }, { "trainingCenterPkid", null }, { "promotionPkid", null },
        { "slot", null }, { "slot", 0 }, { "slot", 4 },
        { "topic", null }, { "topic", "  " }, { "topic", new string('x', 101) },
        { "description", null }, { "description", "" }, { "description", new string('x', 301) },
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
    public async Task Create_accepts_texts_at_the_maximum_length()
    {
        var body = Body();
        body["topic"] = new string('題', 100);
        body["description"] = new string('述', 300);

        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync(Url, body)).StatusCode);
    }

    [Theory]
    [InlineData("trainingCenterPkid")]
    [InlineData("promotionPkid")]
    public async Task Create_and_update_return_400_with_a_message_for_an_unknown_related_row(string field)
    {
        var body = Body(pkid: 1);
        body[field] = 99;

        await AssertProblem(HttpStatusCode.BadRequest, "不存在", await _client.PostAsJsonAsync(Url, body));
        await AssertProblem(HttpStatusCode.BadRequest, "不存在", await _client.PutAsJsonAsync(Url, body));
    }

    // ---- Edit ----

    [Fact]
    public async Task Update_changes_only_the_given_item()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(Url, Body(pkid: 3))).StatusCode);

        var item = await GetItem(3);
        Assert.Equal(new DateOnly(2026, 3, 18), item.ScheduleOn);
        Assert.Equal(3, item.Slot);
        Assert.Equal(2, item.Promotion.Pkid);
        Assert.Equal("n8n自動化三部曲", item.Topic);
        Assert.Equal("週一之二", (await GetItem(2)).Topic);
    }

    [Fact]
    public async Task Update_returns_404_for_unknown_pkid() =>
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync(Url, Body(pkid: 9999))).StatusCode);

    [Fact]
    public async Task Update_returns_409_when_the_slot_belongs_to_another_item()
    {
        var body = Body(pkid: 3);
        body["scheduleOn"] = "2026-03-16";
        body["slot"] = 2;

        await AssertProblem(HttpStatusCode.Conflict, "已有資料", await _client.PutAsJsonAsync(Url, body));
        Assert.Equal("週一之一", (await GetItem(3)).Topic);
    }

    // ---- Move ----

    private Task<HttpResponseMessage> Move(int id, int? slot) =>
        _client.PutAsJsonAsync($"{Url}/{id}/slot", new { slot });

    [Fact]
    public async Task Move_swaps_with_the_item_in_the_target_slot()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await Move(3, 2)).StatusCode);

        Assert.Equal(2, (await GetItem(3)).Slot);
        Assert.Equal(1, (await GetItem(2)).Slot);
        // The same slots of another center or day stay put.
        Assert.Equal(1, (await GetItem(6)).Slot);
        Assert.Equal(2, (await GetItem(7)).Slot);

        Assert.Equal(HttpStatusCode.NoContent, (await Move(3, 1)).StatusCode);
        Assert.Equal(1, (await GetItem(3)).Slot);
        Assert.Equal(2, (await GetItem(2)).Slot);
    }

    [Fact]
    public async Task Move_to_an_empty_slot_or_the_current_one_succeeds()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await Move(7, 3)).StatusCode);
        Assert.Equal(3, (await GetItem(7)).Slot);

        Assert.Equal(HttpStatusCode.NoContent, (await Move(7, 3)).StatusCode);
        Assert.Equal(3, (await GetItem(7)).Slot);
    }

    [Fact]
    public async Task Move_rejects_an_invalid_slot_or_unknown_item()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(3, 0)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(3, 4)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(3, null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Move(9999, 1)).StatusCode);
    }

    // ---- Delete ----

    [Fact]
    public async Task Delete_removes_only_the_given_item()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"{Url}/3")).StatusCode);
        Assert.Equal([1, 2, 7, 4, 5], await Query(new { trainingCenterPkid = 2 }));
    }

    // ---- Lookups ----

    private async Task<string[]> PromoCodes(string query) =>
        (await _client.GetFromJsonAsync<PromotionLookup[]>("/api/lookups/promotions" + query))!
            .Select(p => p.PromoCode).ToArray();

    [Fact]
    public async Task Promotion_lookup_returns_the_pkid_for_a_promo_code()
    {
        var promotions = (await _client.GetFromJsonAsync<PromotionLookup[]>("/api/lookups/promotions?keyword=20251215_n8n"))!;

        var promotion = Assert.Single(promotions);
        Assert.Equal((2, "20251215_n8n"), (promotion.Pkid, promotion.PromoCode));
    }

    [Theory]
    [InlineData("?keyword=googleai", new[] { "251211_GoogleAI" })]
    [InlineData("?keyword=%20n8n%20", new[] { "20251215_n8n" })]
    [InlineData("?keyword=AI", new[] { "AI100%", "251211_GoogleAI" })]
    [InlineData("?keyword=%25", new[] { "AI100%" })] // LIKE wildcards matched literally
    [InlineData("?keyword=nothing", new string[0])]
    [InlineData("", new[] { "AI100%", "20251215_n8n", "251211_GoogleAI" })]
    public async Task Promotion_lookup_matches_part_of_the_promo_code(string query, string[] expected) =>
        Assert.Equal(expected, await PromoCodes(query));

    [Fact]
    public async Task Promotion_lookup_is_limited_and_puts_the_exact_match_first()
    {
        await using var connection = fixture.CreateConnection();
        await connection.ExecuteAsync("""
            INSERT INTO Promotion2 (PublishStatus_pkid, ObjectId, PromoCode, Topic, Description, DisplayOrder, ScheduleOn, ScheduleOff)
            SELECT TOP (25) 1, NEWID(), CONCAT(N'20251215_n8n_', ROW_NUMBER() OVER (ORDER BY object_id)), N't', N'd', 1,
                '2026-01-01', '2026-12-31'
            FROM sys.all_objects
            """);

        var codes = await PromoCodes("?keyword=20251215_N8N");

        Assert.Equal(20, codes.Length);
        Assert.Equal("20251215_n8n", codes[0]);
    }

    [Fact]
    public async Task Training_center_lookup_is_sorted_by_display_order()
    {
        var centers = (await _client.GetFromJsonAsync<TrainingCenterLookup[]>("/api/lookups/training-centers"))!;

        Assert.Equal([(2, "台北"), (1, "新竹")], centers.Select(c => ((int)c.Pkid, c.Name)));
    }

    private record ProblemBody(string Detail);
}
