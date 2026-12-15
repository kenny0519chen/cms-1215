# Build Spec for Partner
- database schema: `.\database\course.sql` (identical definition in `promotion.sql`)

## Summary

`Partner` stores the vendors whose courses and certifications are offered. Each row has an internal name, a short key, two display names used on the public site, a display order and an optional image file name.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` smallint IDENTITY |
| Foreign Keys | None |
| Required Fields | `Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `DisplayOrder` |
| N-N Relationships | N/A (`PartnerCourseGroup` is a child entity, see below) |
| Primary-Foreign Links | `Course`, `Certification`, `PartnerCourseGroup`, `Promotion2`, `Seminar` (pages not built yet; links deferred) |
| Query Filters | keyword (all string columns) |
| Default Sort | `DisplayOrder ASC, pkid DESC` |

---

## Localization

### Chinese Table Name

- Partner: 合作廠商
- Description: 課程與認證的合作廠商

### Chinese Column Names

- pkid: 主代碼
- Name: 廠商名稱
- AppKey: 關鍵字
- NameOnPartnerMenu: 廠商選單顯示名稱
- NameOnCourseDetailPage: 課程頁顯示名稱
- DisplayOrder: 顯示順序
- ImageFilename: 圖片檔名

`合作廠商` and `關鍵字` follow `sample1.spec.md` and `sample2.spec.md`.

---

## Required Fields

Required (NOT NULL):

- `Name`: not blank, max 50
- `AppKey`: not blank, max 10, ASCII only
- `NameOnPartnerMenu`: not blank, max 200
- `NameOnCourseDetailPage`: not blank, max 50
- `DisplayOrder`: int; no database default

Optional (nullable):

- `ImageFilename`: max 50, ASCII only; blank is saved as NULL

`AppKey` and `ImageFilename` are `varchar`, so characters outside the database code page would be silently stored as `?`. Both are therefore limited to printable ASCII.

`AppKey` has no UNIQUE constraint, so duplicates are accepted.

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Header | Target route |
|---|---|---|---|
| `Course` | `Partner_pkid` | 對應課程 | `/courses?partnerPkid={pkid}` |
| `Certification` | `Partner_pkid` | 對應認證 | `/certifications?partnerPkid={pkid}` |
| `PartnerCourseGroup` | `Partner_pkid` | 對應廠商課程群組 | `/partner-course-groups?partnerPkid={pkid}` |
| `Promotion2` | `RelatedPartner_pkid` | 對應活動 | `/promotions?partnerPkid={pkid}` |
| `Seminar` | `Partner_pkid` | 對應研討會 | `/seminars?partnerPkid={pkid}` |

**Deferred:** none of these list pages exists yet, so a link would fall through to the home page. Add each link when its child feature is built.

The first four have foreign keys that block deleting a partner in use (409). `Seminar.Partner_pkid` has **no** foreign key in the scripts, so deleting a partner used only by seminars succeeds and leaves them pointing at a missing partner.

---

## N-N Relationships

N/A

`PartnerCourseGroup` links Partner and CourseGroup, but it is not a pure junction table: it has its own `pkid`, `Description` and `DisplayOrder`, and `Promotion2.RelatedPartnerCourseGroup_pkid` references it. Delete-then-reinsert would change those keys or fail, so it needs its own feature and is not edited here.

---

## Query Filters

- **keyword**: string? — LIKE via `SqlLike.Contains` on `Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `ImageFilename` (OR)

There are no foreign key, bool or date columns to filter on.

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/partners` | New | `{ pkid, name }[]`, ordered by `DisplayOrder ASC, pkid DESC` |

This feature does not use the lookup itself; it is for the dropdowns of the child features.

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/partners` | List all |
| `POST` | `/api/partners/query` | Filtered query (body: `PartnerQuery`) |
| `GET` | `/api/partners/{id}` | 200 / 404 |
| `POST` | `/api/partners` | 201 / 400; pkid in body is ignored |
| `PUT` | `/api/partners` | pkid from body; 204 / 400 / 404 |
| `DELETE` | `/api/partners/{id}` | 204 / 404 / 409 |

- `{id}` uses the route constraint `range(1,32767)`, so an invalid id returns 404.
- DELETE of a partner in use: 409, `此合作廠商仍被課程、認證、課程群組或活動使用，無法刪除。` No cascade.

---

## Backend Notes

### Models

```csharp
public class Partner
{
    public short Pkid { get; set; }
    public string Name { get; set; } = "";
    public string AppKey { get; set; } = "";
    public string NameOnPartnerMenu { get; set; } = "";
    public string NameOnCourseDetailPage { get; set; } = "";
    public int DisplayOrder { get; set; }
    public string? ImageFilename { get; set; }
}

public class PartnerRequest
{
    // Identifies the partner on update; ignored on create.
    public short Pkid { get; set; }

    [Required, StringLength(50)]
    public string Name { get; set; } = "";

    [Required, StringLength(10), RegularExpression("[ -~]+")]
    public string AppKey { get; set; } = "";

    [Required, StringLength(200)]
    public string NameOnPartnerMenu { get; set; } = "";

    [Required, StringLength(50)]
    public string NameOnCourseDetailPage { get; set; } = "";

    // Nullable so that omitting it returns 400 instead of silently using 0.
    [Required]
    public int? DisplayOrder { get; set; }

    [StringLength(50), RegularExpression("[ -~]*")]
    public string? ImageFilename { get; set; }
}

public class PartnerQuery
{
    public string? Keyword { get; set; }
}

public class PartnerLookup
{
    public short Pkid { get; set; }
    public string Name { get; set; } = "";
}
```

### SQL

```sql
-- SELECT (filter appended as WHERE)
SELECT pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename
FROM Partner
ORDER BY DisplayOrder, pkid DESC;

-- INSERT
INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
VALUES (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder, @ImageFilename);
SELECT CAST(SCOPE_IDENTITY() AS smallint);

-- UPDATE
UPDATE Partner
SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
    NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
    ImageFilename = @ImageFilename
WHERE pkid = @Pkid;

-- DELETE
DELETE FROM Partner WHERE pkid = @pkid;
```

### RowAudit

Not logged: the project has no authentication yet, so there is no user to record (see `docs/setup-notes.md`).

---

## Frontend Notes

### Routes

| Route | Component | Title |
|-------|-----------|-------|
| `/partners` | `PartnerList` | 合作廠商 Partner |
| `/partners/new` | `PartnerForm` | 新增合作廠商 |
| `/partners/:id` | `PartnerDetail` | 檢視合作廠商 |
| `/partners/:id/edit` | `PartnerForm` | 編輯合作廠商 |

### Model

```ts
export interface Partner {
  pkid: number;
  name: string;
  appKey: string;
  nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string;
  displayOrder: number;
  imageFilename: string | null;
}

/** pkid identifies the partner on update; it is ignored on create. */
export type PartnerRequest = Partner;

export interface PartnerQuery {
  keyword: string | null;
}
```

### List

- Columns, all sortable: 主代碼, 廠商名稱, 關鍵字, 廠商選單顯示名稱, 課程頁顯示名稱, 顯示順序, 圖片檔名; then 操作 (view, edit, delete).
- Default sort `displayOrder` ascending, 20 rows per page.
- Filter drawer: 關鍵字 (`pInputText`).

### Detail

Read-only card with all seven fields; an empty 圖片檔名 is shown as `—`. The image itself is not previewed, because its location is not known. Buttons: 返回, 編輯.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 主代碼 | `pInputText`, disabled; edit only | Assigned by the database |
| 廠商名稱 | `pInputText` | Required, not blank, max 50 |
| 關鍵字 | `pInputText` | Required, not blank, max 10, ASCII |
| 廠商選單顯示名稱 | `pInputText` | Required, not blank, max 200 |
| 課程頁顯示名稱 | `pInputText` | Required, not blank, max 50 |
| 顯示順序 | `p-inputnumber`, integer, no grouping | Required, int range; starts empty |
| 圖片檔名 | `pInputText` | Optional, max 50, ASCII; file name only, no upload |

Text is trimmed on save. Saving stays disabled until the record has loaded. After saving, return to the list.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${escapeHtml(item.name)}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `partner-list-filters` | Last query filter values |
| `partner-list-sort` | `{ sortField, sortOrder }` |
| `partner-list-page` | `{ first, rows }` |

### Sidebar

New group `課程管理 Course` (icon `pi pi-book`), after 系統管理 Admin, with `合作廠商 Partner`, icon `pi pi-building`, route `/partners`.

### Sub-panels

N/A

---

## Tests

### Backend: `PartnersApiTests.cs`

Endpoint tests against a throwaway database, as for AppRole and PublishStatus; no mocked repository.

`PartnerApiFixture` loads `course.sql`. That script cannot run as it is: `Course` is created with `OtherInfo`, and a later `ALTER TABLE` adds the same column again. `ApiFixture` gains an overridable batch filter so that the fixture skips that statement; `course.sql` is not changed.

- List order, including the tie-break; keyword on each column, literal wildcards, no match
- Get: found, unknown id, out-of-range id
- Create: success, NULL image, pkid in body ignored; 400 for each missing, blank, over-long or non-ASCII field and for a missing display order
- Update: success, unknown pkid (404), invalid input (400)
- Delete: success, unknown (404), in use by a course, certification or partner course group (409)
- Lookup order and shape

### Frontend

- Service: URL, verb and body of every method
- List: rendering, filter, saved state, delete confirmation and escaping, errors
- Detail: rendering, empty image, not found
- Form: validation, create, edit, trimming, blank image saved as null, load and save failures
- `app.spec.ts`: sidebar group and entry

---

## Files

| Area | Create | Modify |
|------|--------|--------|
| API | `Models/Partner.cs`, `PartnerRequest.cs`, `PartnerQuery.cs`, `PartnerLookup.cs`; `Repositories/IPartnerRepository.cs`, `PartnerRepository.cs`; `Controllers/PartnersController.cs` | `Program.cs`, `LookupsController.cs`, `ILookupRepository.cs`, `LookupRepository.cs` |
| API tests | `PartnerApiFixture.cs`, `PartnersApiTests.cs` | `ApiFixture.cs`, `CMS.API.Tests.csproj` |
| Frontend, in `features/partners/` | `partner.model.ts`, `partner.service.ts`, `partners.routes.ts`, and the list, detail and form components, with specs | `app.routes.ts`, `app.ts`, `app.spec.ts`, `core/services/lookup.service.ts` |
