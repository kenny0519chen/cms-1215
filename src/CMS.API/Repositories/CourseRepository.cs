using System.Diagnostics.CodeAnalysis;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class CourseRepository(IDbConnectionFactory connectionFactory, RowAuditWriter audit) : ICourseRepository
{
    private const string Table = "Course";

    private const string BaseColumns = """
        c.pkid, c.DisplayOrder, c.CourseId, c.ProdCourseId, c.Title, c.ScheduleOn, c.ScheduleOff,
        c.Hour, c.ListPrice, c.LearningCredit, c.CanRepeat
        """;

    private const string DetailColumns = """
        c.OfficialTitle, c.FriendlyUrl, c.Material, c.Objective, c.Target,
        c.Prerequisites, c.Outline, c.TowardCertOrExam, c.Note, c.OtherInfo
        """;

    // Nav columns come last: the multi-map splits at each "pkid".
    private const string NavColumns = "p.pkid, p.Name, g.pkid, g.Description, s.pkid, s.Description";

    private const string Joins = """
        FROM Course c
        JOIN Partner p ON p.pkid = c.Partner_pkid
        LEFT JOIN CourseGroup g ON g.pkid = c.CourseGroup_pkid
        JOIN PublishStatus s ON s.pkid = c.PublishStatus_pkid
        """;

    private const string SplitOn = "pkid";

    private static CourseListItem MapItem(
        CourseListItem course, CoursePartnerRef partner, CourseGroupRef? group, CoursePublishStatusRef status)
    {
        course.Partner = partner;
        // A LEFT JOIN with no match yields a default object (Pkid 0) when split on pkid.
        course.CourseGroup = group is { Pkid: > 0 } ? group : null;
        course.PublishStatus = status;
        return course;
    }

    public Task<IEnumerable<CourseListItem>> GetAllAsync(CancellationToken ct = default) =>
        QueryAsync(new CourseQuery(), ct);

    [SuppressMessage("Security", "S2077", Justification = "Only code constants are put into the SQL text; values are passed as parameters.")]
    public async Task<IEnumerable<CourseListItem>> QueryAsync(CourseQuery query, CancellationToken ct = default)
    {
        var conditions = new List<string>();
        var parameters = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(query.Keyword))
        {
            conditions.Add("""
                (c.Title LIKE @Keyword OR c.OfficialTitle LIKE @Keyword OR c.CourseId LIKE @Keyword
                    OR c.ProdCourseId LIKE @Keyword OR c.FriendlyUrl LIKE @Keyword)
                """);
            parameters.Add("Keyword", SqlLike.Contains(query.Keyword));
        }
        if (query.PartnerPkid is not null)
        {
            conditions.Add("c.Partner_pkid = @PartnerPkid");
            parameters.Add("PartnerPkid", query.PartnerPkid);
        }
        if (query.CourseGroupPkid is not null)
        {
            conditions.Add("c.CourseGroup_pkid = @CourseGroupPkid");
            parameters.Add("CourseGroupPkid", query.CourseGroupPkid);
        }
        if (query.PublishStatusPkid is not null)
        {
            conditions.Add("c.PublishStatus_pkid = @PublishStatusPkid");
            parameters.Add("PublishStatusPkid", query.PublishStatusPkid);
        }
        if (query.CanRepeat is not null)
        {
            conditions.Add("c.CanRepeat = @CanRepeat");
            parameters.Add("CanRepeat", query.CanRepeat);
        }
        AddRange("c.ScheduleOn", "ScheduleOn", query.ScheduleOnFrom, query.ScheduleOnTo);
        AddRange("c.ScheduleOff", "ScheduleOff", query.ScheduleOffFrom, query.ScheduleOffTo);

        var where = conditions.Count > 0 ? "WHERE " + string.Join(" AND ", conditions) : "";

        await using var connection = await connectionFactory.OpenAsync(ct);
        return await connection.QueryAsync<CourseListItem, CoursePartnerRef, CourseGroupRef, CoursePublishStatusRef, CourseListItem>(
            new CommandDefinition(
                $"SELECT {BaseColumns}, {NavColumns} {Joins} {where} ORDER BY c.DisplayOrder, c.pkid DESC",
                parameters, cancellationToken: ct),
            MapItem, SplitOn);

        void AddRange(string column, string name, DateOnly? from, DateOnly? to)
        {
            if (from is not null)
            {
                conditions.Add($"{column} >= @{name}From");
                parameters.Add($"{name}From", from);
            }
            if (to is not null)
            {
                conditions.Add($"{column} <= @{name}To");
                parameters.Add($"{name}To", to);
            }
        }
    }

    public async Task<Course?> GetByIdAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        var courses = await connection.QueryAsync<Course, CoursePartnerRef, CourseGroupRef, CoursePublishStatusRef, Course>(
            new CommandDefinition($"""
                SELECT {BaseColumns}, {DetailColumns}, {NavColumns}
                {Joins} WHERE c.pkid = @pkid
                """, new { pkid }, cancellationToken: ct),
            (course, partner, group, status) => (Course)MapItem(course, partner, group, status),
            SplitOn);
        return courses.SingleOrDefault();
    }

    public async Task<int> CreateAsync(CourseRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var pkid = await connection.ExecuteScalarAsync<int>(new CommandDefinition("""
            INSERT INTO Course
                (Title, OfficialTitle, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
                 CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit,
                 Material, Objective, Target, Prerequisites, Outline, TowardCertOrExam, Note, OtherInfo, CanRepeat)
            VALUES
                (@Title, NULLIF(@OfficialTitle, ''), @CourseId, @ProdCourseId, @FriendlyUrl, @DisplayOrder,
                 @PartnerPkid, @CourseGroupPkid, @PublishStatusPkid, @ScheduleOn, @ScheduleOff, @Hour,
                 @ListPrice, @LearningCredit, NULLIF(@Material, ''), NULLIF(@Objective, ''), NULLIF(@Target, ''),
                 NULLIF(@Prerequisites, ''), NULLIF(@Outline, ''), NULLIF(@TowardCertOrExam, ''),
                 NULLIF(@Note, ''), NULLIF(@OtherInfo, ''), @CanRepeat);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction, cancellationToken: ct));

        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, ct: ct);
        await audit.LogInsert(Table, row!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return pkid;
    }

    public async Task<bool> UpdateAsync(CourseRequest request, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var before = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, lockRow: true, ct: ct);
        if (before is null) return false;

        await connection.ExecuteAsync(new CommandDefinition("""
            UPDATE Course
            SET Title = @Title, OfficialTitle = NULLIF(@OfficialTitle, ''), CourseId = @CourseId,
                ProdCourseId = @ProdCourseId, FriendlyUrl = @FriendlyUrl, DisplayOrder = @DisplayOrder,
                Partner_pkid = @PartnerPkid, CourseGroup_pkid = @CourseGroupPkid,
                PublishStatus_pkid = @PublishStatusPkid, ScheduleOn = @ScheduleOn, ScheduleOff = @ScheduleOff,
                Hour = @Hour, ListPrice = @ListPrice, LearningCredit = @LearningCredit,
                Material = NULLIF(@Material, ''), Objective = NULLIF(@Objective, ''), Target = NULLIF(@Target, ''),
                Prerequisites = NULLIF(@Prerequisites, ''), Outline = NULLIF(@Outline, ''),
                TowardCertOrExam = NULLIF(@TowardCertOrExam, ''), Note = NULLIF(@Note, ''),
                OtherInfo = NULLIF(@OtherInfo, ''), CanRepeat = @CanRepeat
            WHERE pkid = @Pkid
            """, request, transaction, cancellationToken: ct));

        var after = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, request.Pkid, ct: ct);
        await audit.LogUpdate(Table, before, after!, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<CourseDeleteResult> DeleteAsync(int pkid, CancellationToken ct = default)
    {
        await using var connection = await connectionFactory.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        // The row lock is held until commit, so the checks below and the delete see the same state.
        var row = await RowAuditWriter.LoadRowAsync(connection, transaction, Table, pkid, lockRow: true, ct: ct);
        if (row is null) return CourseDeleteResult.NotFound;

        // One statement, so a link added meanwhile cannot be cascaded away.
        var deleted = await connection.ExecuteAsync(new CommandDefinition("""
            DELETE FROM Course
            WHERE pkid = @pkid
                AND NOT EXISTS (SELECT 1 FROM CourseInCertification WHERE Course_pkid = @pkid)
                AND NOT EXISTS (SELECT 1 FROM CourseJobCategories WHERE Course_pkid = @pkid)
            """, new { pkid }, transaction, cancellationToken: ct));
        if (deleted == 0) return CourseDeleteResult.InUse;

        await audit.LogDelete(Table, row, connection, transaction, ct);
        await transaction.CommitAsync(ct);
        return CourseDeleteResult.Deleted;
    }
}
