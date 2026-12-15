# Build Spec for PublishStatus
- database schema: `.\database\admin.sql` (identical definitions in `course.sql` and `promotion.sql`)

## Summary

`PublishStatus` is a small code table describing the publishing state of courses and promotions. Each row has a hand-assigned `tinyint` key, a description, and three flags.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` tinyint, **not IDENTITY**: entered by the user (0–255), immutable after creation |
| Foreign Keys | None |
| Required Fields | `pkid`, `Description`, `IsDraft`, `IsPublished`, `IsDiscontinued` |
| N-N Relationships | N/A |
| Primary-Foreign Links | `Course`, `Promotion2` (pages not built yet; links deferred) |
| Query Filters | keyword (Description), IsDraft, IsPublished, IsDiscontinued |
| Default Sort | `pkid ASC` |

---

## Localization

### Chinese Table Name

- PublishStatus: 發布狀態
- Description: 課程與活動的發布狀態代碼

### Chinese Column Names

- pkid: 主代碼
- Description: 描述
- IsDraft: 草稿
- IsPublished: 已發布
- IsDiscontinued: 已停用

---

## Required Fields

Required (NOT NULL): all columns.

- `pkid`: 0–255, unique
- `Description`: not blank, max 50 characters
- `IsDraft`, `IsPublished`, `IsDiscontinued`: default `false` in the form; the database has no default

Optional (nullable): none.

The schema does not make the three flags mutually exclusive, so any combination is accepted.

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Header | Target route |
|---|---|---|---|
| `Course` | `PublishStatus_pkid` | 對應課程 | `/courses?publishStatusPkid={pkid}` |
| `Promotion2` | `PublishStatus_pkid` | 對應活動 | `/promotions?publishStatusPkid={pkid}` |

**Deferred:** neither list page exists yet, so a link would fall through to the home page. Add each link when its child feature is built.

Both foreign keys block deleting a status that is in use (409, see below).

---

## N-N Relationships

N/A

---

## Query Filters

All filters are combined with AND.

- **keyword**: string? — LIKE on `Description`, via `SqlLike.Contains`
- **isDraft**, **isPublished**, **isDiscontinued**: bool? — exact match; null = no filter

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/publish-statuses` | New | `{ pkid, description }[]`, ordered by `pkid ASC` |

This feature does not use the lookup itself; it is for the Course and Promotion dropdowns.

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/publish-statuses` | List all |
| `POST` | `/api/publish-statuses/query` | Filtered query (body: `PublishStatusQuery`) |
| `GET` | `/api/publish-statuses/{id}` | 200 / 404 |
| `POST` | `/api/publish-statuses` | 201 / 400 / 409 |
| `PUT` | `/api/publish-statuses` | pkid from body; 204 / 400 / 404 |
| `DELETE` | `/api/publish-statuses/{id}` | 204 / 404 / 409 |

- `{id}` uses the route constraint `range(0,255)`, so an invalid id returns 404.
- POST with an existing pkid: 409, `主代碼「{pkid}」已存在。`
- DELETE of a status in use: 409, `此發布狀態仍被課程或活動使用，無法刪除。` No cascade.
- A changed pkid cannot be detected on PUT: it targets whichever row has that pkid. The form therefore locks the field when editing.

---

## Backend Notes

### Models

```csharp
public class PublishStatus
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = "";
    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}

public class PublishStatusRequest
{
    // Nullable so that omitting it returns 400 instead of silently using 0.
    [Required]
    public byte? Pkid { get; set; }

    [Required, StringLength(50)]
    public string Description { get; set; } = "";

    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}

public class PublishStatusQuery
{
    public string? Keyword { get; set; }
    public bool? IsDraft { get; set; }
    public bool? IsPublished { get; set; }
    public bool? IsDiscontinued { get; set; }
}

public class PublishStatusLookup
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = "";
}
```

### SQL

```sql
-- SELECT (filters appended as WHERE)
SELECT pkid, Description, IsDraft, IsPublished, IsDiscontinued
FROM PublishStatus
ORDER BY pkid;

-- INSERT: includes pkid; no SCOPE_IDENTITY(), because it is not an identity column
INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued);

-- UPDATE
UPDATE PublishStatus
SET Description = @Description, IsDraft = @IsDraft,
    IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
WHERE pkid = @Pkid;

-- DELETE
DELETE FROM PublishStatus WHERE pkid = @pkid;
```

### RowAudit

Not logged: the project has no authentication yet, so there is no user to record (see `docs/setup-notes.md`).

---

## Frontend Notes

### Routes

| Route | Component | Title |
|-------|-----------|-------|
| `/publish-statuses` | `PublishStatusList` | 發布狀態 PublishStatus |
| `/publish-statuses/new` | `PublishStatusForm` | 新增發布狀態 |
| `/publish-statuses/:id` | `PublishStatusDetail` | 檢視發布狀態 |
| `/publish-statuses/:id/edit` | `PublishStatusForm` | 編輯發布狀態 |

### Model

```ts
export interface PublishStatus {
  pkid: number;
  description: string;
  isDraft: boolean;
  isPublished: boolean;
  isDiscontinued: boolean;
}

export type PublishStatusRequest = PublishStatus;

export interface PublishStatusQuery {
  keyword: string | null;
  isDraft: boolean | null;
  isPublished: boolean | null;
  isDiscontinued: boolean | null;
}
```

### List

- Columns, all sortable: 主代碼, 描述, 草稿, 已發布, 已停用; then 操作 (view, edit, delete).
- Flags show a check icon when true and nothing when false, with a text label for screen readers.
- Default sort `pkid` ascending, 20 rows per page.
- Filter drawer: 關鍵字 (`pInputText`), then one `p-select` per flag with 是 / 否, clearable, `appendTo="body"`.
- `false` is an active filter: only `null` counts as unset.

### Detail

Read-only card with all five fields; flags shown as 是 / 否. Buttons: 返回, 編輯.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 主代碼 | `p-inputnumber`, 0–255, no grouping | Required; starts empty; disabled when editing |
| 描述 | `pInputText` | Required, not blank, max 50; trimmed on save |
| 草稿 / 已發布 / 已停用 | `p-checkbox` (binary) | Default unchecked |

Saving stays disabled until the record has loaded. After saving, return to the list.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${escapeHtml(item.description)}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `publish-status-list-filters` | Last query filter values |
| `publish-status-list-sort` | `{ sortField, sortOrder }` |
| `publish-status-list-page` | `{ first, rows }` |

### Sidebar

Existing group `系統管理 Admin`, after 角色 AppRole: `發布狀態 PublishStatus`, icon `pi pi-flag`, route `/publish-statuses`.

### Sub-panels

N/A

---

## Tests

### Backend: `PublishStatusesApiTests.cs`

Endpoint tests against a throwaway database, as for AppRole; no mocked repository.

`ApiFixture` gains an overridable script name. `PublishStatusApiFixture` loads `admin.sql`; the tests add a minimal `Course` table with the foreign key needed to test the delete conflict.

- List order; keyword (including literal wildcards); each flag as true and false; combined filters
- Get: found, unknown id, out-of-range id
- Create: success, pkid 0, duplicate (409), missing or out-of-range pkid, blank or over-long description (400)
- Update: success, unknown pkid (404), invalid input (400)
- Delete: success, unknown (404), in use by a course (409)
- Lookup order and shape

### Frontend

- Service: URL, verb and body of every method
- List: rendering, filters (including `false`), saved state, delete confirmation and escaping, errors
- Detail: rendering, not found
- Form: defaults, validation, create, edit with locked pkid, load and save failures
- `app.spec.ts`: sidebar entry

---

## Files

| Area | Create | Modify |
|------|--------|--------|
| API | `Models/PublishStatus.cs`, `PublishStatusRequest.cs`, `PublishStatusQuery.cs`, `PublishStatusLookup.cs`; `Repositories/IPublishStatusRepository.cs`, `PublishStatusRepository.cs`; `Controllers/PublishStatusesController.cs` | `Program.cs`, `LookupsController.cs`, `ILookupRepository.cs`, `LookupRepository.cs` |
| API tests | `PublishStatusApiFixture.cs`, `PublishStatusesApiTests.cs` | `ApiFixture.cs`, `CMS.API.Tests.csproj` |
| Frontend, in `features/publish-statuses/` | `publish-status.model.ts`, `publish-status.service.ts`, `publish-statuses.routes.ts`, and the list, detail and form components, with specs | `app.routes.ts`, `app.ts`, `app.spec.ts`, `core/services/lookup.service.ts` |
