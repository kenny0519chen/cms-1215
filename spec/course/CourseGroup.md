# Build Spec for CourseGroup
- database schema: `.\database\course.sql`

## Summary

`CourseGroup` is a simple list of groups used to classify courses. Each row has only a description.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` smallint IDENTITY |
| Foreign Keys | None |
| Required Fields | `Description` |
| N-N Relationships | N/A |
| Primary-Foreign Links | `Course`, `PartnerCourseGroup` (pages not built yet; links deferred) |
| Query Filters | keyword on `Description` |
| Default Sort | `pkid DESC` (the table has no `DisplayOrder`) |

---

## Localization

- CourseGroup: 課程群組
- Description: 用來分類課程的群組

Columns:

- pkid: 主代碼
- Description: 群組名稱

---

## Required Fields

Required (NOT NULL):

- `Description`: not blank, max 100

Optional (nullable): none.

`Description` has no UNIQUE constraint, so duplicates are accepted.

---

## Foreign Keys / Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Header | Target route |
|---|---|---|---|
| `Course` | `CourseGroup_pkid` (nullable) | 對應課程 | `/courses?courseGroupPkid={pkid}` |
| `PartnerCourseGroup` | `CourseGroup_pkid` | 對應廠商課程群組 | `/partner-course-groups?courseGroupPkid={pkid}` |

**Deferred:** neither list page exists yet, so no link is shown. Add each when its feature is built.

**Important — cascade:** `FK_Course_CourseGroup` is `ON DELETE CASCADE`. A plain `DELETE` would silently delete every course in the group (and fail on their child rows, or worse, succeed). So, unlike the other features, the database does not stop this, and the delete must be guarded explicitly (see API Endpoints). `PartnerCourseGroup` has a plain FK and blocks the delete with a constraint error.

---

## N-N Relationships

N/A (`PartnerCourseGroup` is a child entity with its own `pkid`, not a pure junction table).

---

## Query Filters

- **keyword**: string? — LIKE via `SqlLike.Contains` on `Description`

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/course-groups` | New | `{ pkid, description }[]`, ordered by `Description, pkid` |

For the dropdowns of the Course and PartnerCourseGroup features; not used by this feature.

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/course-groups` | List all |
| `POST` | `/api/course-groups/query` | Filtered query (body: `CourseGroupQuery`) |
| `GET` | `/api/course-groups/{id}` | 200 / 404 |
| `POST` | `/api/course-groups` | 201 / 400; pkid in body is ignored |
| `PUT` | `/api/course-groups` | pkid from body; 204 / 400 / 404 |
| `DELETE` | `/api/course-groups/{id}` | 204 / 404 / 409 |

- `{id}` uses `range(1,32767)`, so an invalid id returns 404.
- DELETE is a single statement that deletes only when no `Course` references the group, so a concurrent insert cannot slip through. A group used by a course, or by a partner course group (constraint error), returns 409: `此課程群組仍被課程或廠商課程群組使用，無法刪除。` No cascade.

---

## Backend Notes

### Models

```csharp
public class CourseGroup { public short Pkid; public string Description = ""; }

public class CourseGroupRequest
{
    public short Pkid { get; set; }            // identifies the row on update; ignored on create
    [Required, StringLength(100)] public string Description { get; set; } = "";
}

public class CourseGroupQuery { public string? Keyword { get; set; } }
public class CourseGroupLookup { public short Pkid; public string Description = ""; }
```

### SQL

```sql
SELECT pkid, Description FROM CourseGroup ORDER BY pkid DESC;
INSERT INTO CourseGroup (Description) VALUES (@Description);
SELECT CAST(SCOPE_IDENTITY() AS smallint);
UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid;
DELETE FROM CourseGroup WHERE pkid = @pkid
  AND NOT EXISTS (SELECT 1 FROM Course WHERE CourseGroup_pkid = @pkid);
-- 0 rows: check whether the row exists to tell 404 from 409.
```

### RowAudit

Not logged: the project has no authentication yet (see `docs/setup-notes.md`).

---

## Frontend Notes

### Routes

| Route | Component | Title |
|-------|-----------|-------|
| `/course-groups` | `CourseGroupList` | 課程群組 Course Group |
| `/course-groups/new` | `CourseGroupForm` | 新增課程群組 |
| `/course-groups/:id` | `CourseGroupDetail` | 檢視課程群組 |
| `/course-groups/:id/edit` | `CourseGroupForm` | 編輯課程群組 |

### Model

```ts
export interface CourseGroup { pkid: number; description: string; }
export type CourseGroupRequest = CourseGroup;
export interface CourseGroupQuery { keyword: string | null; }
```

### List

Columns, all sortable: 主代碼, 群組名稱; then 操作 (view, edit, delete). Default sort `pkid` descending, 20 rows per page. Filter drawer: 關鍵字.

### Detail / Form

Detail: read-only card, buttons 返回, 編輯. Form: 主代碼 (disabled, edit only), 群組名稱 (`pInputText`, required, not blank, max 100, trimmed on save). Saving disabled until loaded; return to list afterwards.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${escapeHtml(item.description)}」？
```

### Session Storage Keys

`course-group-list-filters`, `course-group-list-sort`, `course-group-list-page`.

### Sidebar

Existing group `課程管理 Course`, new entry `課程群組 Course Group`, icon `pi pi-sitemap`, route `/course-groups`.

---

## Tests

- Backend `CourseGroupsApiTests.cs` against a throwaway database (as for Partner), with `CourseGroupApiFixture` loading `course.sql`: list order, keyword (incl. literal wildcards); get found / unknown / out-of-range; create success, pkid ignored, 400 for missing/blank/over-long; update success / 404 / 400; delete success / 404 / 409 when used by a course (and the course still exists) / 409 when used by a partner course group; lookup shape and order.
- Frontend: service, list, detail, form specs; `app.spec.ts` sidebar entry.

---

## Files

| Area | Create | Modify |
|------|--------|--------|
| API | `Models/CourseGroup.cs`, `CourseGroupRequest.cs`, `CourseGroupQuery.cs`, `CourseGroupLookup.cs`; `Repositories/ICourseGroupRepository.cs`, `CourseGroupRepository.cs`; `Controllers/CourseGroupsController.cs` | `Program.cs`, `LookupsController.cs`, `ILookupRepository.cs`, `LookupRepository.cs` |
| API tests | `CourseGroupApiFixture.cs`, `CourseGroupsApiTests.cs` | `CMS.API.Tests.csproj` |
| Frontend, `features/course-groups/` | model, service, routes, list/detail/form with specs | `app.routes.ts`, `app.ts`, `app.spec.ts`, `lookup.service.ts` |
