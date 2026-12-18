# Authentication and access-control audit

- Date: 2026-12-18
- Scope: login, JWT issuing and validation, API-key authentication, token storage and logout on the client, and role-based access control on every API endpoint (78 actions in 16 controllers), including the CRUD and bespoke endpoints written before RBAC existed.
- Baseline: `docs/security/audit-baseline.md` (S-01 to S-16). A finding confirmed again keeps its ID. New findings continue at S-17.
- Method: static review of `src/CMS.API`, `src/CMS.NG/src/app/core/auth`, routes, `database/*.sql`, `plugin/token-usage`, and `src/CMS.API.Tests/ProtectedEndpointsApiTests.cs`. Nothing was run and no database was read. No code was changed.
- Snapshot: `develop` at `10ecc47`, plus uncommitted working-tree changes.
- No secret values appear in this report.

OWASP categories follow the Top 10 2025 (A01 Broken Access Control, A02 Security Misconfiguration, A04 Cryptographic Failures, A06 Insecure Design, A07 Authentication Failures, A09 Security Logging and Alerting Failures).

## Summary

| ID | Status | Severity | Confidence | OWASP | Title |
|---|---|---|---|---|---|
| S-01 | Confirmed, extended | High | High | A07 | No login throttling; the same gap on `change-password` |
| S-02 | Confirmed | High | Medium | A07 | Shared default password, no forced change |
| S-04 | Confirmed, extended | Medium | High | A07 | JWT outlives deactivation, role change, deletion and password reset; logout is client-only |
| S-05 | Confirmed, extended | Medium | High | A01 | 13 write endpoints open to any signed-in user; its audit control is weaker than the baseline said (S-20) |
| S-09 | Confirmed, extended | Low | High | A01 | User list and promo-code search open to any signed-in user |
| S-10 | Confirmed | Low | High | A01 | Any signed-in user reads any table's audit trail |
| S-13 | Confirmed | Low | High | A09 | Failed logins and key failures are not logged |
| S-17 | New | Medium | High | A06 | Authorization is opt-in per controller: the default is "any signed-in user", and nothing tests for it |
| S-18 | New | Medium | Medium | A02 / A07 | Every request, anonymous ones included, triggers a database read in the JWT handler |
| S-19 | New | Low | High | A06 | No guard against removing the last Admin or locking yourself out |
| S-20 | New | Medium | High | A09 | Audit rows record a mutable, non-unique display name that any user can change |
| S-21 | New | Low | High | A07 | A distinct 500 after a correct password reveals valid credentials |
| S-22 | New | Low | High | A07 | Password rules accept the current or the default password as the new one |
| S-23 | New | Low | Medium | A06 | API keys never expire, are uncapped, and survive password changes |
| S-24 | New | Low | Medium | A01 | Content written by any signed-in user is rendered as HTML in Admin sessions |
| S-25 | New | Info | High | A02 | The interceptor's `startsWith(apiUrl)` check is a prefix match |

S-03, S-06, S-07, S-08, S-11, S-12, S-14, S-15 and S-16 are outside this audit's scope or unchanged; see "Baseline findings not re-audited".

## Endpoint authorization matrix

Authorization is set in `src/CMS.API/Program.cs:57` (`MapControllers().RequireAuthorization()`, any authenticated user) and narrowed by attributes. The 78 actions fall into these groups.

| Group | Actions | Rule | Source |
|---|---|---|---|
| Anonymous | 1 | `POST /api/auth/login` | `AuthController.cs:14` |
| Admin only | 34 | `app-roles` (6), `app-users` (6), `publish-statuses` (6), `menu-groups` (7), `menu-items` (6), `menu-permissions` (2), `POST auth/reset-password` (1) | `[Authorize(Roles = "Admin")]` on each class; `AuthController.cs:88` |
| API key only | 1 | `POST /api/token-usage/report` | `TokenUsageController.cs:14` |
| Self-scoped, any signed-in user | 4 | `PUT auth/profile`, `POST auth/change-password`, `POST` and `DELETE api-keys` (the user comes from the token's `sub`; Admin may revoke any key) | `AuthController.cs:37,61`; `ApiKeysController.cs:17,23` |
| Any signed-in user, data-scoped | 3 | `GET api-keys`; `POST token-usage/query`, `GET token-usage/filters` (non-Admin sees own rows only) | `TokenUsageController.cs:46-54` |
| **Any signed-in user, no role check** | **35** | reads: `courses`, `partners`, `course-groups`, `featured-promo-items` (2 each of GET all / GET id, plus query = 12), `lookups` (7), `menu` (1), `rowaudit` (1); **writes: 13** | see S-05, S-09, S-10 |

The 13 unrestricted writes: `POST`, `PUT`, `DELETE` on `courses` (`CoursesController.cs:34,50,66`), `partners` (`PartnersController.cs:32,41,48`) and `course-groups` (`CourseGroupsController.cs:34,43,50`), and `POST`, `PUT`, `PUT {id}/slot`, `DELETE` on `featured-promo-items` (`FeaturedPromoItemsController.cs:34,55,77,94`).

Every Admin-only class was checked action by action: none has an action that drops the attribute, and none carries `[AllowAnonymous]`. The only `[AllowAnonymous]` in the assembly is on `login`, and `AuthController_IsMarkedAnonymous_AndNoOtherControllerIs` (`ProtectedEndpointsApiTests.cs:112-121`) guards that.

---

## Findings

### S-01 (confirmed, extended): No login throttling; the same gap on `change-password`

- **Severity:** High. **Confidence:** High. **OWASP:** A07.
- **Location:** `src/CMS.API/Controllers/AuthController.cs:14-34` (login) and `:61-85` (`change-password`); `src/CMS.API/Repositories/AuthRepository.cs:17-32` and `:68-95`; `src/CMS.API/Program.cs` (no rate limiter, no lockout).
- **Attacker / entry point:** an anonymous attacker sends repeated `POST /api/auth/login`. New in this audit: a holder of a stolen bearer token can send unlimited `POST /api/auth/change-password` guesses for the current password.
- **Boundary crossed:** unauthenticated → any user; token holder → the account's password, which outlasts the token (S-04).
- **Impact:** as in the baseline. The `change-password` path turns a short-lived stolen token into a durable password takeover.
- **Controls checked that do not stop it:** the generic failure message and constant-time hash comparison (baseline); `WrongCurrentPassword` returns 400 on purpose so the client does not log out (`AuthController.cs:72`), which also means a guesser is never signed out. A grep of the source for `RateLimit`, `Lockout` and `Throttle` finds nothing outside framework DLLs.
- **Sibling check:** the API-key path has no throttle either, but a key carries 256 bits of entropy (`ApiKeyHasher.cs:10`), so guessing is not realistic.

### S-02 (confirmed): Shared default password, no forced change

- **Severity:** High. **Confidence:** Medium. **OWASP:** A07.
- **Location:** `src/CMS.API/Repositories/AppUserRepository.cs:75-78`; `src/CMS.API/Repositories/AuthRepository.cs:97-120`; login at `AuthRepository.cs:17-47` never reads `PasswordUpdatedTime`; no guard on the client reads it (`src/CMS.NG/src/app/core/auth/auth.guard.ts`).
- **Attacker / entry point:** anyone who knows the default password, via login.
- **Boundary crossed:** unauthenticated → any account still on the default.
- **Impact:** as in the baseline. Confirmed again, and the Admin reset path makes it recurring: every reset puts the account back on the shared secret.
- **Controls checked that do not stop it:** `PasswordPolicy` is applied only in `change-password` (`AuthController.cs:73`). See also S-22.

### S-04 (confirmed, extended): JWT outlives deactivation, role change, deletion and password reset; logout is client-only

- **Severity:** Medium. **Confidence:** High. **OWASP:** A07.
- **Location:** `src/CMS.API/Data/JwtTokenFactory.cs:15,24-29`; `src/CMS.API/Data/JwtBearerSetup.cs:25-55`; `src/CMS.NG/src/app/core/auth/auth.service.ts:82-83` (logout); `src/CMS.NG/src/app/core/auth/auth.guard.ts:8`.
- **Attacker / entry point:** a user, or whoever holds a copy of the user's token, after the account was changed.
- **Boundary crossed:** revoked → still authenticated, with the roles frozen at login.
- **Impact:** extends the baseline in four ways. (1) A **deactivated Admin** keeps every Admin endpoint, including `reset-password` and user creation, for up to 24 h. (2) An Admin **password reset after a suspected compromise does not end the attacker's session**. (3) A **deleted** user's token stays valid, and if the same `UserId` is created again, the old token acts as the new account with the old roles (the claims are `sub` and `role`, with no per-user token version). (4) **Logout only clears `sessionStorage`** (`auth.service.ts:83`); the token itself stays valid on the server and anywhere it was copied.
- **Controls checked that do not stop it:** the API-key path rechecks `IsActive` and revocation per request (`ApiKeyRepository.cs:64`); the JWT path does not. `authGuard` tests only that a token string exists, not that it has not expired (`auth.guard.ts:8`); an expired token is caught by the first API call returning 401 (`auth.interceptor.ts:26`). `adminGuard` reads roles from the unverified token payload (`auth.service.ts:12-21,43`); it is a UI convenience, and the server enforces roles separately.

### S-05 (confirmed, extended): 13 write endpoints open to any signed-in user

- **Severity:** Medium. **Confidence:** High. **OWASP:** A01.
- **Location:** listed in the matrix above. Sibling check done on all four feature controllers: **none** has `[Authorize]`, a policy or an ownership check, including the bespoke `PUT featured-promo-items/{id}/slot` (`FeaturedPromoItemsController.cs:77`). Frontend routes for these pages have no `adminGuard` either (`app.routes.ts`, `partners`, `course-groups`, `courses`, `featured-promo-items`), and no menu grant is enforced (`MenuController.cs:11`, `MenuPermissionsController.cs:10`: "display only").
- **Attacker / entry point:** any account, including one with no role, or any account taken over through S-01 / S-02.
- **Boundary crossed:** least-privileged user → write and delete on published content.
- **Impact:** change prices, schedules, `FriendlyUrl` and `PublishStatus_pkid` (publishing and unpublishing) on courses; delete partners and course groups; move featured promotions. Reference data for the same domain is Admin-only (`PublishStatusesController.cs:11`), so the model is inconsistent: a non-admin cannot edit a publish status but can assign one to any course.
- **Controls checked that do not stop it:** every write is audited, but the audit names the user by a changeable display name (S-20), so the control the baseline relied on for detection is weaker than it looked.

### S-09 (confirmed, extended): User list and promo-code search open to any signed-in user

- **Severity:** Low. **Confidence:** High. **OWASP:** A01.
- **Location:** `src/CMS.API/Controllers/LookupsController.cs:11` (`app-users`), `:14` (`app-roles`), `:33` (`promotions`); `src/CMS.API/Repositories/LookupRepository.cs:9-14,51-61`.
- **Attacker / entry point:** any signed-in user.
- **Boundary crossed:** least-privileged user → directory of all accounts (including inactive ones) and all role names; new here: `promotions?keyword=` returns up to 20 `PromoCode` values per call, so a one-character keyword walks the table.
- **Impact:** target list for S-01 / S-02; promotion codes visible to anyone with an account. Whether promo codes are secret was not established (see "Not assessed").
- **Controls checked that do not stop it:** no `IsActive` filter, no role check. The other five lookups return reference data that the matching feature pages already expose.

### S-10 (confirmed): Any signed-in user reads any table's audit trail

- **Severity:** Low. **Confidence:** High. **OWASP:** A01.
- **Location:** `src/CMS.API/Controllers/RowAuditController.cs:13-18`; `src/CMS.API/Repositories/RowAuditRepository.cs:9-19`.
- **Attacker / entry point:** `GET /api/rowaudit?tableName=AppUser&pkid=N`, iterating `N`.
- **Boundary crossed:** least-privileged user → history of Admin-only tables.
- **Impact:** as in the baseline. Rows for `AppUser`, `ApiKey`, `AppRole` and menu tables show who changed what and when, and password change times.
- **Controls checked that do not stop it:** none beyond the global sign-in requirement. The table name is a bound parameter and the pkid is an integer, so there is no injection.

### S-13 (confirmed): Failed logins and key failures are not logged

- **Severity:** Low. **Confidence:** High. **OWASP:** A09.
- **Location:** `src/CMS.API/Controllers/AuthController.cs:20-34`; `src/CMS.API/Data/ApiKeyAuthenticationHandler.cs:27`; `src/CMS.API/Repositories/ApiKeyRepository.cs:57-66`.
- **Attacker / entry point:** the attacker in S-01, or someone replaying a revoked key.
- **Boundary crossed:** none; detection gap.
- **Impact:** no application record of failed sign-ins, successful sign-ins, 403 responses from Admin endpoints, or `LastUsedTime` history beyond the last use. Successful logins are not logged either, so a stolen password leaves no trace until a change is made.
- **Controls checked that do not stop it:** `RowAudit` covers data changes only; `GlobalExceptionHandler` covers unhandled exceptions only.

### S-17 (new): Authorization is opt-in per controller; the default is "any signed-in user"

- **Severity:** Medium. **Confidence:** High. **OWASP:** A06 Insecure Design.
- **Location:** `src/CMS.API/Program.cs:56-57` (default policy is only "authenticated"; no fallback policy that requires a role); `src/CMS.API.Tests/ProtectedEndpointsApiTests.cs:112-121` (the only structural test checks `[AllowAnonymous]`, not roles); `spec/code-gen.convention.md` and `skills/crud/SKILL.md` (a search for `Authorize`, `role` and `Admin` finds nothing about authorization, apart from the frontend `adminOnly` flag at `spec/code-gen.convention.md:42`). `PermissionLevel` on `AppRole` is stored and editable (`AppRoleRepository.cs:72-73,94`) but read by no authorization code.
- **Attacker / entry point:** not an attack by itself. It is the cause behind S-05 and S-09 and the reason the next controller built with the `crud` skill will repeat them.
- **Boundary crossed:** developer intent → deployed access. A new controller with no attribute is reachable by every account.
- **Impact:** access control depends on a developer remembering `[Authorize(Roles = "Admin")]` on each class. Four of the eight CRUD feature controllers were built without it, and nothing failed. The role model has one real role (`Admin`); `PermissionLevel` and the menu grants give the impression of finer control that does not exist.
- **Controls checked that do not stop it:** the anonymous-attribute test; Admin-only tests for three URLs (`ProtectedEndpointsApiTests.cs:60-66`). No test lists every action with its expected access, so a missing attribute is not caught. The frontend `adminGuard` is only a UI convenience.

### S-18 (new): Every request, anonymous ones included, triggers a database read in the JWT handler

- **Severity:** Medium. **Confidence:** Medium. It depends on the framework raising `OnMessageReceived` before it looks for a header, which was not run to confirm.
- **OWASP:** A02 Security Misconfiguration / A07.
- **Location:** `src/CMS.API/Data/JwtBearerSetup.cs:45-54` (opens a connection and queries `SysConfig` inside `OnMessageReceived`); `src/CMS.API/Program.cs:54` (`UseAuthentication` authenticates the default JWT scheme for every request). The class comment says "for each request that carries a token" (`JwtBearerSetup.cs:11`), but the event fires before the handler looks at the header, so the code does not match its comment.
- **Attacker / entry point:** any anonymous client: `GET /swagger`, `POST /api/auth/login` or any URL, with or without a header.
- **Boundary crossed:** unauthenticated → database connection pool and `SysConfig` reads.
- **Impact:** each anonymous request costs one pooled connection and one query before it is rejected, so unauthenticated floods reach the database at full rate. If the database is unreachable, the handler throws and **every** endpoint, login and Swagger included, returns 500 (`GlobalExceptionHandler`) instead of 401.
- **Controls checked that do not stop it:** none: no rate limit (S-01), no caching of the key. The key is deliberately read each time so a rotation applies at once (`JwtBearerSetup.cs:11-12`); a short in-memory cache or a read only when an `Authorization` header is present would keep that behavior.

### S-19 (new): No guard against removing the last Admin or locking yourself out

- **Severity:** Low. **Confidence:** High. **OWASP:** A06.
- **Location:** `src/CMS.API/Repositories/AppRoleRepository.cs:98-102` (updating a role replaces its whole member list: `UserIds = []` removes every member of `Admin`); `src/CMS.API/Repositories/AppUserRepository.cs:98-108` (`IsActive = false` and the role list are replaced on update; roles can be removed); `:117-129` (delete; blocked only when roles remain); `src/CMS.API/Controllers/AppRolesController.cs:54-68`.
- **Attacker / entry point:** an Admin, by mistake, or an attacker holding an Admin token (S-04).
- **Boundary crossed:** Admin → loss of all Admin access; recovery needs database access.
- **Impact:** availability of administration. A stale role form saved after another Admin changed the list silently overwrites it (replace-all semantics, no version check). An attacker with a stolen Admin token can strip other Admins and keep the session, since the stolen token stays valid for 24 h after the account is changed (S-04).
- **Controls checked that do not stop it:** deleting a role that still has users returns 409 (`AppRolesController.cs:80-83`); the change is audited, but changes to the member list alone write no audit row (`AppRoleRepository.cs:104`, `AppUserRepository.cs:111`).

### S-20 (new): Audit rows record a mutable, non-unique display name that any user can change

- **Severity:** Medium. **Confidence:** High. **OWASP:** A09 Security Logging and Alerting Failures.
- **Location:** `src/CMS.API/Data/RowAuditWriter.cs:120-128` (`UserName` comes from the token's `name` claim, or `system`); `src/CMS.API/Controllers/AuthController.cs:37-58` (any signed-in user sets their own `UserName`); `src/CMS.API/Models/UpdateProfileRequest.cs` (only `Required`, `StringLength(200)`); `database/auth.sql:28` (no unique constraint on `UserName`); `src/CMS.API/Data/JwtTokenFactory.cs:27` (the name is fixed into the token at login).
- **Attacker / entry point:** any signed-in user: `PUT /api/auth/profile` with another person's name (or `system`), sign in again, then make changes through the open endpoints in S-05.
- **Boundary crossed:** low-privilege user → forged attribution in the audit trail.
- **Impact:** the change history cannot be trusted to say who acted. An actor can appear as an Admin, a colleague or `system`. The row also stores a name rather than the `UserId`, so two users who share a name are indistinguishable, and a user who renames keeps writing the old name until they sign in again.
- **Controls checked that do not stop it:** `ClaimsPrincipalExtensions.UserId()` already exposes the stable id (`ClaimsPrincipalExtensions.cs:8`) but the writer does not use it; `RowAudit` has no `UserId` column to receive it (the writer inserts `UserName` only, `RowAuditWriter.cs:115`). The name is cut to 100 characters, which is not a control.

### S-21 (new): A distinct 500 after a correct password reveals valid credentials

- **Severity:** Low. **Confidence:** High (code). It applies only when the signing key is missing or short.
- **OWASP:** A07.
- **Location:** `src/CMS.API/Repositories/AuthRepository.cs:32-39` (the signing key is read only after the password matched); `src/CMS.API/Controllers/AuthController.cs:30-33` (answers 500 with a specific message).
- **Attacker / entry point:** anonymous guesser during a period when `SysConfig.appConfig` is unusable.
- **Boundary crossed:** none, but it turns login into a password oracle that returns no token and no 401.
- **Impact:** every wrong guess gets 401 and the right one gets 500, so guessing can proceed without the account being signed in or alerted.
- **Controls checked that do not stop it:** the single failure message holds for every other case (`AuthController.cs:25-27`).

### S-22 (new): Password rules accept the current or the default password as the new one

- **Severity:** Low. **Confidence:** High. **OWASP:** A07.
- **Location:** `src/CMS.API/Controllers/AuthController.cs:73-85`; `src/CMS.API/Data/PasswordPolicy.cs:12-22`; `src/CMS.API/Repositories/AuthRepository.cs:84-93`.
- **Attacker / entry point:** a user, by mistake, or one told to change a default password.
- **Boundary crossed:** none; weak credential policy.
- **Impact:** `change-password` does not require the new password to differ from the current one, so a user can "change" the default password to itself. `PasswordUpdatedTime` is then set, and the account looks migrated while still using the shared secret (S-02). No check against the `UserId`, common passwords or the configured default.
- **Controls checked that do not stop it:** the 8-character, 3-of-4-classes rule; the default password is not itself checked against it.

### S-23 (new): API keys never expire, are uncapped, and survive password changes

- **Severity:** Low. **Confidence:** Medium. **OWASP:** A06.
- **Location:** `src/CMS.API/Controllers/ApiKeysController.cs:17-21` (no cap on keys per user); `src/CMS.API/Repositories/ApiKeyRepository.cs:20-34` (no expiry column in the insert), `:57-66` (an `UPDATE` on every authenticated report, unaudited by design).
- **Attacker / entry point:** the holder of a leaked key (the hook keeps it in `CMS_USAGE_API_KEY`, `plugin/token-usage/scripts/report.mjs:230`).
- **Boundary crossed:** leaked key → writes to that user's usage data, indefinitely.
- **Impact:** a leaked key works until someone notices and revokes it; neither a password change, a password reset nor 24 h passing ends it. A key can only post usage rows for its owner, so impact is limited to that data (and S-14 resource use).
- **Controls checked that do not stop it:** the key is stored as a hash, shown once, revocable by its owner or an Admin, rechecked against `IsActive` on every call, and accepted only on `report` (`TokenUsageController.cs:14`). The `last used` time helps spot a stale key but nothing alerts on it.

### S-24 (new): Content written by any signed-in user is rendered as HTML in Admin sessions

- **Severity:** Low. **Confidence:** Medium. **OWASP:** A01 (extends S-05 and S-15).
- **Location:** `src/CMS.NG/src/app/features/courses/course-detail/course-detail.html:119` (`[innerHTML]`), `course-detail.ts:48` and `src/CMS.NG/src/app/core/utils/html.util.ts:19-23` (`textToHtml` returns text that contains known tags unchanged); the fields come from `Course` text columns that any account can write (S-05).
- **Attacker / entry point:** a low-privilege user writes crafted HTML into a course field (`Outline`, `Objective`, `Note` and the like); an Admin opens the course detail page.
- **Boundary crossed:** low-privilege author → script and request context of a higher-privileged reader.
- **Impact:** the only barrier is Angular's built-in sanitizer, which strips scripts and event handlers. Allowed markup such as `<img>` and `<a>` can still load external resources or change what an Admin sees. No `bypassSecurityTrust*` call exists, so no bypass was found; there is no second layer, such as a Content-Security-Policy (S-15), if the sanitizer ever fails.
- **Controls checked that do not stop it:** the sanitizer; `escapeHtml` for dialog messages (`html.util.ts:2-9`). The course detail page also has uncommitted edits (the working tree differs from `HEAD`), which were reviewed as they stand.

### S-25 (new): The interceptor's `startsWith(apiUrl)` check is a prefix match

- **Severity:** Info. **Confidence:** High (code); no exploit exists today.
- **OWASP:** A02.
- **Location:** `src/CMS.NG/src/app/core/auth/auth.interceptor.ts:15`; `src/CMS.NG/src/environments/environment.ts:3`.
- **Attacker / entry point:** none today. Every service builds its URL from `environment.apiUrl`, and the value `http://localhost:5000/api` ends in a path segment.
- **Boundary crossed:** would be: bearer token → a different host.
- **Impact:** if `apiUrl` is later set to a bare origin such as `https://api.example.com`, a request URL like `https://api.example.com.attacker.test/...` also passes the check and receives the token. The baseline listed this check as an effective control; it holds only for the current value.
- **Controls checked that do not stop it:** none beyond the prefix check. Compare with a parsed-URL origin comparison.

---

## Controls checked and found effective

- **Login:** the failure message is identical for an unknown user, a wrong password and an inactive account (`AuthController.cs:25-27`); the password is hashed before the comparison and compared in constant time (`AuthRepository.cs:26-31`); `UserId` is matched exactly despite the case-insensitive column (`:28`); a pre-auth body is length-limited (`LoginRequest.cs`).
- **JWT validation:** signature required, HS256 only (`ValidAlgorithms`), expiry required, lifetime checked, key at least 32 bytes (`JwtBearerSetup.cs:25-41`, `JwtTokenFactory.cs:44`). `alg: none` and algorithm-confusion tokens are rejected. Tests cover a wrong key, an expired token and a malformed token (`ProtectedEndpointsApiTests.cs:33-56`). Issuer and audience are not validated (`ValidateIssuer = false`, `ValidateAudience = false`), which is acceptable while one key signs for one service.
- **Role check:** Admin is decided from the token's `role` claim with an ordinal comparison; there is no way for a request body to set roles on `login`, `profile` or `change-password` (`UpdateProfileRequest.cs` has no role or id field; model binding ignores extra fields).
- **Object-level access on self-service endpoints:** `profile`, `change-password` and `api-keys` take the user from `sub`, never the body. Revocation checks the owner unless the caller is Admin (`ApiKeyRepository.cs:43-44`). Usage rows are scoped to the caller unless Admin (`TokenUsageController.cs:46`), and a client-supplied `UserId` filter is overridden for non-admins (`TokenUsageRepository.cs`, `onlyUserId ?? query.UserId`).
- **API-key scheme isolation:** only `report` names the scheme; no JWT-protected endpoint accepts a key, and a bearer token is rejected on `report` (`TokenUsageReportApiTests.cs:162-171`).
- **CSRF:** the token travels in an `Authorization` header that the application adds; no cookie authenticates a request, so cross-site requests carry no credentials. CORS allows only `localhost` origins and no credentials (`Program.cs:43-46`).
- **Client storage:** the token lives in `sessionStorage`, which ends with the tab and is not shared between tabs (`auth.service.ts:9`). The token is sent only to API URLs (see S-25 for the limit of that check).
- **Open redirect:** none. Login always navigates to `/` (`login.ts`), and the guard sends unauthenticated users to `/login` without a return URL.

## Baseline findings not re-audited

S-03 (password hashing), S-06 (transport), S-07 and S-08 (dependencies), S-11 (Swagger), S-12 (key and default password at rest), S-14 (report size), S-15 (CSP, token readable by script) and S-16 (`.gitignore`) were not tested again; they stand as written. Of these, S-12 and S-15 interact with this audit: whoever can read `SysConfig` can sign a token for any user, and S-24 is a path to script in an Admin session.

## Not assessed

- **Runtime behavior:** nothing was run. The test suite was not executed, so the claims about test coverage come from reading the tests. S-18 in particular rests on how `JwtBearerHandler` orders its events; confirm by calling an anonymous endpoint with the database stopped.
- **Real data and configuration:** the `SysConfig` values, the roles actually assigned in the `CMS` database (whether more than one Admin exists, whether any role is named like `Admin`), the number of accounts on the default password, and whether promo codes (S-09) are confidential were not checked.
- **Authorization intent:** whether open writes on courses, partners, course groups and promotions are intended (the setup notes describe them as the current design) is a decision for the owners; this report records the risk, not the intent.
- **Framework internals:** how `Microsoft.IdentityModel` and ASP.NET Core resolve combined authorization policies (the `report` endpoint's scheme list) was taken from the tests and documentation, not from the package source. The Angular sanitizer's allow-list was not reviewed (S-24).
- **Frontend templates:** only `app.routes.ts`, the guards, the interceptor, the auth service, the login page and the API-key page were read in full. Other templates were searched for dangerous sinks, not reviewed one by one, and UI-only gating such as hidden buttons was not assessed.
- **Hook and developer machines:** where `CMS_USAGE_API_KEY` is stored and who can read it on a developer's computer, and the local state files of the hook.
- **Deployment:** reverse proxy, TLS, header filtering (for example whether `Authorization` is logged), hosting identity of the SQL login, and any network rule in front of the API. The repository holds none of these.
- **Git history:** this audit looked only at the current tree. The baseline's history scan was not repeated.
- **Not covered by this scope:** SQL injection and other input handling (covered in the baseline), business-rule abuse, and denial of service other than S-18.
