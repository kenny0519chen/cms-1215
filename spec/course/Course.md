# Build Spec for Course
- database schema: `.\database\course.sql`

## Summary

`Course` is a course offered on the public site: titles, codes, owning partner, optional group, publish status, sale window, hours, price, credit and descriptive texts.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` int IDENTITY |
| Foreign Keys | `Partner_pkid` (required), `CourseGroup_pkid` (optional), `PublishStatus_pkid` (required) |
| Required Fields | `Title`, `CourseId`, `ProdCourseId`, `FriendlyUrl`, `DisplayOrder`, `Partner_pkid`, `PublishStatus_pkid`, `ScheduleOn`, `ScheduleOff`, `Hour`, `ListPrice`, `LearningCredit`, `CanRepeat` |
| N-N Relationships | `CourseJobCategories`, `CourseInCertification` exist but are **not edited here** (deferred) |
| Primary-Foreign Links | `CourseFAQ`, `CourseRelatedLink`, `HotCourse`, `CourseInCertification`, `CourseJobCategories` (pages not built; links deferred) |
| Query Filters | keyword; 原廠, 課程群組, 上架狀態 dropdowns; 允許重聽; 上架日期 / 下架日期 ranges |
| Default Sort | `DisplayOrder ASC, pkid DESC` |

---

## Localization

- Course: 課程
- Description: 可於網站販售的課程

Columns:

- pkid: 主代碼
- DisplayOrder: 顯示順序
- CourseId: 簡介代碼
- ProdCourseId: 科目代碼
- Title: 課程名稱
- OfficialTitle: 官方課程名稱
- FriendlyUrl: 友善網址
- Partner: 原廠 (Partner.Name)
- CourseGroup: 課程群組 (CourseGroup.Description)
- PublishStatus: 上架狀態 (PublishStatus.Description)
- ScheduleOn: 上架日期
- ScheduleOff: 下架日期
- Hour: 時數
- ListPrice: 定價
- LearningCredit: 點數
- CanRepeat: 允許重聽
- Material: 教材
- Objective: 課程目標
- Target: 適合對象
- Prerequisites: 先修條件
- Outline: 課程大綱
- TowardCertOrExam: 對應認證或考試
- Note: 備註
- OtherInfo: 其他資訊

---

## Required Fields

Required (NOT NULL):

- `Title`: not blank, max 200
- `CourseId`: not blank, max 50, ASCII only (varchar)
- `ProdCourseId`: not blank, max 50, ASCII only (varchar)
- `FriendlyUrl`: not blank, max 100
- `DisplayOrder`: int
- `PartnerPkid`: must exist
- `PublishStatusPkid`: must exist
- `ScheduleOn`, `ScheduleOff`: date
- `Hour`: 0–32767 (smallint)
- `ListPrice`: 0–999,999,999, whole number (decimal(9,0))
- `LearningCredit`: 0–99,999,999.9, one decimal (decimal(9,1))
- `CanRepeat`: bool

Optional (nullable; blank is saved as NULL):

- `OfficialTitle` max 300; `Material`, `Target` max 500; `Objective`, `Prerequisites`, `Note`, `OtherInfo` max 4000; `Outline`, `TowardCertOrExam` unlimited
- `CourseGroupPkid`

The numeric and bool fields have database defaults (0), but they are required in the request (nullable DTO types) so that omitting one is rejected instead of silently meaning 0. No UNIQUE constraints exist, so duplicate codes and URLs are accepted. `ScheduleOff` is not checked against `ScheduleOn` (no such rule in the database).

---

## Foreign Keys / Foreign-Primary Links

| FK column | Parent | Label | Order | Lookup |
|---|---|---|---|---|
| `Partner_pkid` | `Partner` | `Name` | `DisplayOrder, pkid DESC` | `/api/lookups/partners` (exists) |
| `CourseGroup_pkid` (nullable) | `CourseGroup` | `Description` | `Description, pkid` | `/api/lookups/course-groups` (exists) |
| `PublishStatus_pkid` | `PublishStatus` | `Description` | `pkid` | `/api/lookups/publish-statuses` (exists) |

List and detail show the label, not the pkid. List SELECT uses `INNER JOIN` for Partner and PublishStatus and `LEFT JOIN` for CourseGroup. Links to the parent pages are not shown (labels only).

---

## Primary-Foreign Links

**Deferred:** none of the child list pages exists yet.

| Child table | FK column | Header |
|---|---|---|
| `CourseFAQ` | `Course_pkid` | 常見問題 |
| `CourseRelatedLink` | `Course_pkid` | 相關連結 |
| `HotCourse` | `Course_pkid` | 熱門課程 |
| `CourseInCertification` | `Course_pkid` | 對應認證 |
| `CourseJobCategories` | `Course_pkid` | 對應職類 |

Also add `/courses?partnerPkid=` and `/courses?courseGroupPkid=` links to the Partner and CourseGroup detail pages later (their specs defer them until this feature exists); the list does not read those query parameters yet.

**Cascade:** `CourseInCertification` and `CourseJobCategories` are `ON DELETE CASCADE`, so a plain `DELETE` would silently remove those links. The delete is therefore guarded explicitly (see API Endpoints). `CourseFAQ`, `CourseRelatedLink` and `HotCourse` have plain FKs and block the delete with a constraint error.

---

## Query Filters

- **keyword**: string? — `SqlLike.Contains` on `Title`, `OfficialTitle`, `CourseId`, `ProdCourseId`, `FriendlyUrl` (OR)
- **partnerPkid**: short? ; **courseGroupPkid**: short? ; **publishStatusPkid**: byte?
- **canRepeat**: bool? (null = both)
- **scheduleOnFrom / scheduleOnTo**: DateOnly? (inclusive); **scheduleOffFrom / scheduleOffTo**: DateOnly? (inclusive)

---

## Lookup Endpoints Required

None new. Uses `partners`, `course-groups`, `publish-statuses`. Course is not yet an FK target of a built feature, so no `courses` lookup.

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/courses` | List all (`CourseListItem`, no long texts) |
| `POST` | `/api/courses/query` | Filtered query (body: `CourseQuery`) |
| `GET` | `/api/courses/{id}` | Full `Course`; 200 / 404 |
| `POST` | `/api/courses` | 201 / 400; pkid in body ignored |
| `PUT` | `/api/courses` | pkid from body; 204 / 400 / 404 |
| `DELETE` | `/api/courses/{id}` | 204 / 404 / 409 |

- `{id}` uses `{id:min(1)}`, so a non-positive or non-numeric id returns 404.
- POST/PUT with a partner, group or status that does not exist: catch the FK `SqlException` and return 400 `所選的原廠、課程群組或上架狀態不存在。`
- DELETE is a single statement guarded by `NOT EXISTS` on `CourseInCertification` and `CourseJobCategories`; the other children are stopped by their FKs. In use → 409 `此課程仍被認證、職類、常見問題、相關連結或熱門課程使用，無法刪除。` No cascade.

---

## Backend Notes

### Models

```csharp
public class NamedRef<TKey> { TKey Pkid; string Name; }   // nav object: Partner / CourseGroup / PublishStatus

public class CourseListItem
{
    int Pkid; int DisplayOrder; string CourseId, ProdCourseId, Title;
    Partner (pkid, name); CourseGroup? (pkid, description); PublishStatus (pkid, description);
    DateOnly ScheduleOn, ScheduleOff; short Hour; decimal ListPrice, LearningCredit; bool CanRepeat;
}

public class Course : CourseListItem   // adds OfficialTitle, FriendlyUrl, Material, Objective, Target,
{                                       // Prerequisites, Outline, TowardCertOrExam, Note, OtherInfo
}

public class CourseRequest   // FK pkids only, [Required] on nullable DTO types, StringLength per column
public class CourseQuery     // fields listed under Query Filters
```

Nav objects are small classes `CoursePartnerRef {Pkid, Name}`, `CourseGroupRef {Pkid, Description}`, `CoursePublishStatusRef {Pkid, Description}` (Dapper multi-map, `splitOn`).

### SQL

```sql
SELECT c.pkid, c.DisplayOrder, c.CourseId, c.ProdCourseId, c.Title, c.ScheduleOn, c.ScheduleOff,
       c.Hour, c.ListPrice, c.LearningCredit, c.CanRepeat,
       p.pkid, p.Name, g.pkid, g.Description, s.pkid, s.Description
FROM Course c
JOIN Partner p ON p.pkid = c.Partner_pkid
LEFT JOIN CourseGroup g ON g.pkid = c.CourseGroup_pkid
JOIN PublishStatus s ON s.pkid = c.PublishStatus_pkid
ORDER BY c.DisplayOrder, c.pkid DESC;
INSERT INTO Course (...) VALUES (...);  -- blank optional texts via NULLIF(@x, '')
SELECT CAST(SCOPE_IDENTITY() AS int);
UPDATE Course SET ... WHERE pkid = @Pkid;
DELETE FROM Course WHERE pkid = @pkid
  AND NOT EXISTS (SELECT 1 FROM CourseInCertification WHERE Course_pkid = @pkid)
  AND NOT EXISTS (SELECT 1 FROM CourseJobCategories WHERE Course_pkid = @pkid);
-- 0 rows: check existence to tell 404 from 409.
```

No n-n links are written, so no transaction is needed.

### RowAudit

Not logged: the project has no authentication yet (see `docs/setup-notes.md`).

---

## Frontend Notes

### Routes

| Route | Component | Title |
|-------|-----------|-------|
| `/courses` | `CourseList` | 課程 Course |
| `/courses/new` | `CourseForm` | 新增課程 |
| `/courses/:id` | `CourseDetail` | 檢視課程 |
| `/courses/:id/edit` | `CourseForm` | 編輯課程 |

### Model

```ts
export interface CourseListItem { pkid; displayOrder; courseId; prodCourseId; title;
  partner: { pkid; name }; courseGroup: { pkid; description } | null; publishStatus: { pkid; description };
  scheduleOn: string; scheduleOff: string; hour; listPrice; learningCredit; canRepeat: boolean }
export interface Course extends CourseListItem { officialTitle, friendlyUrl, material, objective, target,
  prerequisites, outline, towardCertOrExam, note, otherInfo }   // optional ones string | null
export interface CourseRequest { pkid; ...all columns; partnerPkid; courseGroupPkid: number | null; publishStatusPkid }
export interface CourseQuery { keyword; partnerPkid; courseGroupPkid; publishStatusPkid; canRepeat: boolean | null;
  scheduleOnFrom; scheduleOnTo; scheduleOffFrom; scheduleOffTo }  // dates as 'yyyy-MM-dd' | null
```

### List

Columns, all sortable: 主代碼, 顯示順序, 簡介代碼, 科目代碼, 課程名稱, 原廠, 課程群組, 上架狀態, 上架日期, 下架日期, 時數, 定價, 點數, 允許重聽 (是/否); then 操作 (view, edit, delete). Default sort `displayOrder` ascending, 20 rows per page. Sort fields for the nav columns are `partner.name`, `courseGroup.description`, `publishStatus.description`. Filter drawer: 關鍵字; 原廠, 課程群組, 上架狀態 (`p-select`, `appendTo="body"`, `[filter]="true"`, clearable); 允許重聽 (`p-select` 全部/是/否); 上架日期 and 下架日期 from/to (`p-datepicker`, converted to `yyyy-MM-dd`).

### Detail / Form

Detail: read-only card with every field (nav labels; `—` for empty). 另存 PDF prints a separate customer sheet (`.print-sheet`) with public fields only: title, official title, 簡介代碼, 原廠, 時數, 定價, 點數, 課程目標, 適合對象, 先修條件, 課程大綱, 教材, 對應認證或考試, 其他資訊 (empty texts left out; texts stored as HTML are laid out through `textToHtml` and Angular's sanitizer, while the screen shows them as stored) and the QR code with its URL. Offered for any publish status. The browser's own print (Ctrl+P) on this page gives the same customer sheet, never the screen content. Form: 主代碼 (disabled, edit only); one control per column, grouped in cards 基本資料 / 上架設定 / 課程內容. `p-select` for the three FKs (CourseGroup clearable), `p-datepicker` for dates (Date ↔ `yyyy-MM-dd`), `p-inputnumber` for numbers (ListPrice 0 decimals, LearningCredit 1 decimal), `p-toggleswitch` for 允許重聽, `textarea` for the long texts. All text trimmed on save, blank optional → null. `forkJoin` loads the three lookups (and the course on edit); saving disabled until all have loaded.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${item.pkid}</b>「${escapeHtml(item.title)}」？
```

### Session Storage Keys

`course-list-filters`, `course-list-sort`, `course-list-page`.

### Sidebar

Existing group `課程管理 Course`, new entry `課程 Course`, icon `pi pi-graduation-cap`, route `/courses`.

---

## Tests

- Backend `CourseApiFixture` (loads `course.sql`, skips the duplicate `OtherInfo` batch like `CourseGroupApiFixture`) and `CoursesApiTests.cs`: list order and nav labels (null group), keyword (incl. literal wildcards), each FK / bool / date-range filter; get found / unknown / invalid; create success, pkid ignored, 400 for missing / blank / over-long / non-ASCII codes / unknown FK; update success / 404 / 400; delete success / 404 / 409 when linked via `CourseJobCategories` (link still exists) / 409 for a FAQ child.
- Frontend: service, list, detail, form specs (`course.fixtures.ts` shared); `app.spec.ts` sidebar entry.

---

## Files

| Area | Create | Modify |
|------|--------|--------|
| API | `Models/Course.cs`, `CourseListItem.cs`, `CourseRequest.cs`, `CourseQuery.cs`; `Repositories/ICourseRepository.cs`, `CourseRepository.cs`; `Controllers/CoursesController.cs` | `Program.cs` |
| API tests | `CourseApiFixture.cs`, `CoursesApiTests.cs` | — |
| Frontend, `features/courses/` | model, service, routes, list/detail/form with specs, fixtures | `app.routes.ts`, `app.ts`, `app.spec.ts` |
