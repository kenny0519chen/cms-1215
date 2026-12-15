# Build Spec for AppUser
- database schema: `.\database\auth.sql` (identical definition in `admin.sql`)

## Summary

`AppUser` stores the accounts of this admin system: a user id, a display name, an active flag and a password hash. Users belong to roles through `AppUserRole`. The feature mirrors AppRole, the reference implementation.

| Item | Detail |
|------|--------|
| Primary Key | `UserId` nvarchar(200), chosen by the user, immutable. `pkid` is an int IDENTITY, not the key |
| Foreign Keys | None |
| Required Fields | `UserId`, `UserName`, `IsActive`; `PasswordHash` is set by the backend |
| N-N Relationships | `AppUserRole` → `AppRole` |
| Primary-Foreign Links | N/A (only the junction table references AppUser) |
| Query Filters | keyword, isActive |
| Default Sort | `UserId ASC` |

---

## Localization

### Chinese Table Name

- AppUser: 使用者
- Description: 系統使用者帳號

### Chinese Column Names

- pkid: 主代碼
- UserId: 使用者代碼
- UserName: 使用者名稱
- IsActive: 啟用
- PasswordHash: no label; never shown
- PasswordUpdatedTime: 密碼更新時間
- (AppUserRole): 角色

---

## Required Fields

Required:

- `UserId`: not blank, max 200, no `/` (used in URLs); trimmed on create
- `UserName`: not blank, max 200
- `IsActive`: must be sent; the form starts at true, as the database default does

Backend only:

- `PasswordHash`: see [Password rules](#password-rules)

Optional (nullable):

- `PasswordUpdatedTime`: read-only

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

## Primary-Foreign Links

N/A

---

## N-N Relationships

`AppUserRole` (`UserId` → `AppUser.UserId`, `RoleId` → `AppRole.RoleId`)

- Lookup: `GET /api/lookups/app-roles`
- List: role count. Detail: role tags, `RoleName (RoleId)`
- Form: `p-multiselect`
- Request field: `RoleIds: List<string>`
- Save: delete then reinsert, in the same transaction as the user. `PUT` replaces the whole list; omitting `roleIds` clears it, as for AppRole
- An unknown role id returns 400 and rolls back

The AppRole form edits the same rows from the other side; the last save wins.

---

## Password rules

- `PasswordHash` is in no model, request, response, Angular interface or log message. A `passwordHash` sent by a client is ignored.
- **Create:** read `configValue` from `SysConfig` where `configKey = 'appConfig'`, parse it as JSON and take `defaultPassword`. Store its SHA-256 hash: UTF-8 input, 64 lowercase hex characters, the format of the existing data.
- **Create, `PasswordUpdatedTime`:** left NULL, meaning that the default password has never been changed. The existing data does the same.
- **Create, configuration unusable** (row missing, invalid JSON, `defaultPassword` missing, not a string or empty): 500, `系統未設定預設密碼，無法新增使用者。` Nothing is saved.
- **Update:** neither `PasswordHash` nor `PasswordUpdatedTime` is in the UPDATE statement.
- **Reset password:** not part of this feature. A separate endpoint can be added later.

The required format is unsalted SHA-256, which is weak for passwords: users who still have the default password share one hash. Consider a salted, slow hash before login is built.

---

## Query Filters

- **keyword**: string? — LIKE via `SqlLike.Contains` on `UserId`, `UserName` (OR)
- **isActive**: bool? — exact match; null means no filter

No date range on `PasswordUpdatedTime`: nothing in this application writes it yet. No filter on `PasswordHash`.

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/app-roles` | New | `{ roleId, roleName }[]`, ordered by `RoleName, RoleId` |
| `GET /api/lookups/app-users` | Exists | Used by the AppRole form; unchanged, still includes inactive users |

---

## API Endpoints

| Method | Route | Notes |
|--------|-------|-------|
| `GET` | `/api/app-users` | List all |
| `POST` | `/api/app-users/query` | Filtered query (body: `AppUserQuery`) |
| `GET` | `/api/app-users/{id}` | By `UserId`, with roles; 200 / 404 |
| `POST` | `/api/app-users` | 201 / 400 / 409 duplicate `UserId` / 500 no default password |
| `PUT` | `/api/app-users` | Matches `pkid` and `UserId` from the body; 204 / 400 / 404 |
| `DELETE` | `/api/app-users/{id}` | 204 / 404 / 409 |

- Duplicate: 409, `使用者代碼「{UserId}」已存在。`
- Unknown role: 400, `所選的角色不存在。`
- DELETE of a user with roles: 409, `此使用者仍有角色，請先移除角色再刪除。` No cascade, as for AppRole.

---

## Backend Notes

### Models

```csharp
public class AppUser
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public bool IsActive { get; set; }
    public DateTime? PasswordUpdatedTime { get; set; }
    public int RoleCount { get; set; }
    public List<AppRoleLookup> Roles { get; set; } = []; // single user only
}

public class AppUserRequest
{
    public int Pkid { get; set; } // ignored on create

    [Required, StringLength(200), RegularExpression("[^/]+")]
    public string UserId { get; set; } = "";

    [Required, StringLength(200)]
    public string UserName { get; set; } = "";

    // Nullable so that omitting it returns 400 instead of silently changing the flag.
    [Required]
    public bool? IsActive { get; set; }

    public List<string> RoleIds { get; set; } = [];
}

public class AppUserQuery
{
    public string? Keyword { get; set; }
    public bool? IsActive { get; set; }
}

public class AppRoleLookup
{
    public string RoleId { get; set; } = "";
    public string RoleName { get; set; } = "";
}
```

### SQL

```sql
-- SELECT (filter appended as WHERE)
SELECT u.pkid, u.UserId, u.UserName, u.IsActive, u.PasswordUpdatedTime,
       (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.UserId = u.UserId) AS RoleCount
FROM AppUser u
ORDER BY u.UserId;

-- Roles of one user
SELECT r.RoleId, r.RoleName
FROM AppUserRole ur JOIN AppRole r ON r.RoleId = ur.RoleId
WHERE ur.UserId = @userId
ORDER BY r.RoleName, r.RoleId;

-- INSERT
SELECT configValue FROM SysConfig WHERE configKey = 'appConfig';
INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash)
VALUES (@UserId, @UserName, @IsActive, @PasswordHash);
SELECT CAST(SCOPE_IDENTITY() AS int);

-- UPDATE
UPDATE AppUser SET UserName = @UserName, IsActive = @IsActive
WHERE pkid = @Pkid AND UserId = @UserId;

-- N-N sync, after INSERT or UPDATE (no DELETE needed after INSERT)
DELETE FROM AppUserRole WHERE UserId = @UserId;
INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId);

-- DELETE
DELETE FROM AppUser WHERE UserId = @userId;
```

### RowAudit

Not logged: the project has no authentication yet, so there is no user to record (see `docs/setup-notes.md`).

---

## Frontend Notes

### Routes

| Route | Component | Title |
|-------|-----------|-------|
| `/app-users` | `AppUserList` | 使用者 AppUser |
| `/app-users/new` | `AppUserForm` | 新增使用者 |
| `/app-users/:id` | `AppUserDetail` | 檢視使用者 |
| `/app-users/:id/edit` | `AppUserForm` | 編輯使用者 |

### Model

```ts
export interface AppUser {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  /** UTC, without a time zone suffix. */
  passwordUpdatedTime: string | null;
  roleCount: number;
  roles: AppRoleLookup[];
}

export interface AppUserRequest {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  roleIds: string[];
}

export interface AppUserQuery {
  keyword: string | null;
  isActive: boolean | null;
}
```

### List

- Columns, all sortable: 主代碼, 使用者代碼, 使用者名稱, 啟用 (check icon), 密碼更新時間, 角色數; then 操作 (view, edit, delete).
- Default sort `userId` ascending, 20 rows per page.
- Filter drawer: 關鍵字 (`pInputText`), 啟用 (`p-select`: 不限 / 是 / 否).

### Detail

Card with 主代碼, 使用者代碼, 使用者名稱, 啟用 (是 / 否), 密碼更新時間 (`—` when empty); second card with role tags. Buttons: 返回, 編輯.

密碼更新時間 is treated as UTC, as the spec template requires: append `'Z'`, then show local time as `yyyy-MM-dd HH:mm`.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 使用者代碼 | `pInputText`; disabled when editing | Required, not blank, max 200, no `/` |
| 使用者名稱 | `pInputText` | Required, not blank, max 200 |
| 啟用 | `p-checkbox` | Starts checked |
| 角色 | `p-multiselect`, chips, filter | Optional |

There is no password field. The add page shows the note `新使用者將使用系統預設密碼。`

Text is trimmed on save. Saving stays disabled until the roles and the user have loaded. After saving, return to the list.

### Delete Confirmation Message

```
確定要刪除主代碼 <b>${user.pkid}</b>「${escapeHtml(user.userName)}」？
```

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `app-user-list-filters` | Last query filter values |
| `app-user-list-sort` | `{ sortField, sortOrder }` |
| `app-user-list-page` | `{ first, rows }` |

### Sidebar

Existing group `系統管理 Admin`: `使用者 AppUser`, icon `pi pi-users`, route `/app-users`, after `角色 AppRole`.

### Sub-panels

N/A

---

## Tests

### Backend: `AppUsersApiTests.cs`

Endpoint tests against a throwaway database with the existing `ApiFixture` (`auth.sql` contains every table needed); no mocked repository, as for the other features.

- List order and role count; keyword on each column, literal wildcards; isActive true and false; combined filters
- Get: found with roles, not found
- Create: persists the user and roles; stores the SHA-256 of the default password with a NULL update time; ignores a `passwordHash` in the body; 400 for each invalid field and a missing `isActive`; unknown role rolls back; duplicate 409; each unusable configuration gives 500 and saves nothing
- Update: changes fields and replaces roles; leaves the hash and its time unchanged, even when the body contains them; unknown pkid and renamed `UserId` 404; unknown role rolls back
- Delete: success, unknown 404, with roles 409
- No response contains the hash
- Lookup order and shape

### Frontend

- Service: URL, verb and body of every method, encoded ids
- List: rendering, filters (including `false`), saved state, delete confirmation and escaping, errors
- Detail: rendering, empty time, not found
- Form: validation, create, edit, locked id, no password field, load and save failures
- `app.spec.ts`: sidebar entry

---

## Files

| Area | Create | Modify |
|------|--------|--------|
| API | `Models/AppUser.cs`, `AppUserRequest.cs`, `AppUserQuery.cs`, `AppRoleLookup.cs`; `Repositories/IAppUserRepository.cs`, `AppUserRepository.cs`; `Controllers/AppUsersController.cs` | `Program.cs`, `LookupsController.cs`, `ILookupRepository.cs`, `LookupRepository.cs` |
| API tests | `AppUsersApiTests.cs` | — |
| Frontend, in `features/app-users/` | `app-user.model.ts`, `app-user.service.ts`, `app-users.routes.ts`, and the list, detail and form components, with specs | `app.routes.ts`, `app.ts`, `app.spec.ts`, `core/services/lookup.service.ts` |
