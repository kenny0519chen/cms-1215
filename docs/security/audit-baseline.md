# Security audit baseline

- Date: 2026-12-18
- Scope: `src/CMS.API`, `src/CMS.API.Tests`, `src/CMS.NG`, `database/*.sql`, configuration, dependency manifests, `plugin/token-usage`, and the git history (43 commits across all local refs).
- Method: static code review, plus `dotnet list package --vulnerable --include-transitive`, `npm audit`, and a regex scan of every diff in the history. No code was changed and nothing was run against a database.
- Snapshot: `develop` at `10ecc47`, plus uncommitted working-tree changes (`html.util.ts`, `course-detail.*`).
- No secret values appear in this report.

OWASP categories follow the Top 10 2025: A01 Broken Access Control, A02 Security Misconfiguration, A03 Software Supply Chain Failures, A04 Cryptographic Failures, A05 Injection, A06 Insecure Design, A07 Authentication Failures, A08 Software or Data Integrity Failures, A09 Security Logging and Alerting Failures, A10 Mishandling of Exceptional Conditions.

## Summary

| ID | Severity | Confidence | OWASP | Title |
|---|---|---|---|---|
| S-01 | High | High | A07 | Login has no lockout, throttling or rate limit |
| S-02 | High | Medium | A07 | Every new or reset account gets one shared default password, with no forced change |
| S-03 | Medium | High | A04 | Passwords are stored as unsalted single-round SHA-256 |
| S-04 | Medium | High | A07 | A JWT stays valid for 24 h after deactivation, a role change or a password change |
| S-05 | Medium | High | A01 | Any signed-in user can create, edit and delete courses, partners, course groups and featured promo items |
| S-06 | Medium | Medium | A04 / A02 | API, production frontend build and SQL connection run without transport encryption |
| S-07 | Medium | Medium | A03 | Vulnerable transitive NuGet package `Microsoft.Bcl.Cryptography` 10.0.2 |
| S-08 | Low | High | A03 | Frontend toolchain has 21 known advisories, including a critical Vite dev-server RCE |
| S-09 | Low | High | A01 | Any signed-in user can list every account (UserId and UserName) |
| S-10 | Low | High | A01 | Any signed-in user can read the audit trail of any table, admin tables included |
| S-11 | Low | High | A02 | Swagger UI and the OpenAPI document are served in every environment |
| S-12 | Low | High | A04 | JWT signing key and default password are kept in plaintext in `SysConfig` |
| S-13 | Low | High | A09 | Failed logins and other authentication events are not logged |
| S-14 | Low | Medium | A06 | Usage report accepts an unbounded number of entries |
| S-15 | Low | Medium | A02 | No Content-Security-Policy, and the bearer token is readable by page scripts |
| S-16 | Info | High | A02 | `appsettings.json` is listed in `.gitignore` but is tracked |

No injection finding: all SQL is parameterized (see "Controls checked"). The history scan found no production secret.

---

## Findings

### S-01: Login has no lockout, throttling or rate limit

- **Severity:** High. **Confidence:** High. **OWASP:** A07 Authentication Failures.
- **Location:** `src/CMS.API/Controllers/AuthController.cs:14-34`; `src/CMS.API/Repositories/AuthRepository.cs:17-32`; `src/CMS.API/Program.cs:30-57` (no rate limiter is registered).
- **Attacker / entry point:** an anonymous network attacker who can reach the API sends `POST /api/auth/login` repeatedly.
- **Boundary crossed:** unauthenticated → authenticated as any user, Admin included.
- **Impact:** unlimited online password guessing and password spraying. Combined with S-02 (one shared default password) and S-09 (a full list of UserIds once any one account is taken), a single guessed account is enough to try the default password on every account. An Admin account gives full user, role and menu control.
- **Controls checked that do not stop it:** the same error message for every failure (`AuthController.cs:25-27`) stops user enumeration through login, but not guessing. `FixedTimeEquals` (`AuthRepository.cs:30`) prevents timing leaks only. `LoginRequest` limits length (`Models/LoginRequest.cs:7-11`) but not attempts. No `AddRateLimiter`, no failed-attempt counter in `AppUser` (`database/auth.sql`), and no CAPTCHA.

### S-02: Every new or reset account gets one shared default password, with no forced change

- **Severity:** High. **Confidence:** Medium (the code is certain; how many accounts still hold the default depends on data that was not checked).
- **OWASP:** A07 Authentication Failures.
- **Location:** `src/CMS.API/Repositories/AppUserRepository.cs:75-78` (create); `src/CMS.API/Repositories/AuthRepository.cs:97-120` (Admin reset); `src/CMS.API/Data/DefaultPassword.cs:16-20`; `src/CMS.API/Repositories/AuthRepository.cs:17-47` (login does not check `PasswordUpdatedTime`).
- **Attacker / entry point:** anyone who knows or guesses the default password (any current or former user knows it), via `POST /api/auth/login`.
- **Boundary crossed:** unauthenticated → any account whose password was never changed or was just reset.
- **Impact:** takeover of every account with `PasswordUpdatedTime IS NULL` and of any account between an Admin reset and the user's next change. Because the hash is unsalted (S-03), all such accounts share one identical `PasswordHash` value, so a database reader can spot them at once.
- **Controls checked that do not stop it:** `PasswordPolicy` (`Data/PasswordPolicy.cs:12-22`) applies only to `change-password`; the default password itself is not checked against it. The frontend does not force a change on first sign-in: no guard or redirect reads `passwordUpdatedTime` (`src/CMS.NG/src/app/core/auth/auth.guard.ts`, `app.routes.ts`). The reset endpoint is Admin-only (`AuthController.cs:88`), which limits who can reset, not who can then sign in.

### S-03: Passwords are stored as unsalted single-round SHA-256

- **Severity:** Medium. **Confidence:** High. **OWASP:** A04 Cryptographic Failures.
- **Location:** `src/CMS.API/Repositories/AuthRepository.cs:26`, `:89`, `:132-133`; `src/CMS.API/Data/DefaultPassword.cs:20`. The spec already notes this weakness (`spec/auth/AppUser.md:95`).
- **Attacker / entry point:** anyone who obtains `AppUser.PasswordHash` values: a database backup, a SQL login with read rights, or a future data-exposure bug.
- **Boundary crossed:** database read access → plaintext passwords → application sign-in, and any other system where users reused the password.
- **Impact:** a fast GPU or a precomputed table recovers most real passwords from unsalted SHA-256. Identical passwords produce identical hashes.
- **Controls checked that do not stop it:** `PasswordHash` is never returned by the API (`Models/AppUser.cs:3`, `AppUserRepository.cs:13`), and audit rows record column names, not values (`AuthRepository.cs:123`). Both reduce exposure but do nothing once the table is read.

### S-04: A JWT stays valid for 24 h after deactivation, a role change or a password change

- **Severity:** Medium. **Confidence:** High. **OWASP:** A07 Authentication Failures.
- **Location:** `src/CMS.API/Data/JwtTokenFactory.cs:15` (24 h lifetime) and `:24-29` (roles embedded); `src/CMS.API/Data/JwtBearerSetup.cs:25-55` (validation checks the signature and lifetime only).
- **Attacker / entry point:** a user whose account an Admin has deactivated, whose Admin role was removed, or whose password was reset after a compromise. They keep calling the API with the token they already hold.
- **Boundary crossed:** revoked user → still authenticated (and still Admin, if the role was in the token).
- **Impact:** deactivating an account, removing a role or changing a password does not end access for up to 24 h. A stolen token cannot be invalidated short of rotating the signing key for everyone. Logout (`auth.service.ts` `logout()`) only clears session storage.
- **Controls checked that do not stop it:** the API-key path re-checks `u.IsActive = 1` on every call (`Repositories/ApiKeyRepository.cs:64`), but the JWT path does not. Rotating the signing key in `SysConfig` takes effect without a restart (`JwtBearerSetup.cs:10-12`), but that signs out every user. `ClockSkew` is 1 minute, which is fine.

### S-05: Any signed-in user can create, edit and delete courses, partners, course groups and featured promo items

- **Severity:** Medium. **Confidence:** High (the behavior is documented as the current design in `docs/setup-notes.md:64`, so treat this as a risk decision to confirm, not an oversight).
- **OWASP:** A01 Broken Access Control.
- **Location:** `src/CMS.API/Controllers/CoursesController.cs:11` (`POST :34`, `PUT :50`, `DELETE :66`); `PartnersController.cs:11`; `CourseGroupsController.cs:11`; `FeaturedPromoItemsController.cs:11`; `Program.cs:57` (only `RequireAuthorization()`).
- **Attacker / entry point:** any account with no role at all, or an account taken over through S-01 / S-02, calls these endpoints directly.
- **Boundary crossed:** lowest-privilege user → full write over published course content and promotions.
- **Impact:** unauthorized changes to or deletion of public-facing course data, prices and promotion schedules. The menu-permission feature looks like an access model but is explicitly display only (`MenuPermissionsController.cs:10`, `MenuController.cs:11`), so an Admin who removes a menu item from a role grants no protection.
- **Controls checked that do not stop it:** authentication is required; every write is audited (`RowAuditWriter`), which helps detection, not prevention. There is no role or policy check on these controllers, and no frontend route guard on these pages (`app.routes.ts:49-66`; the frontend is not a security boundary anyway).

### S-06: API, production frontend build and SQL connection run without transport encryption

- **Severity:** Medium. **Confidence:** Medium (deployment may add a TLS-terminating proxy, which this repository does not show).
- **OWASP:** A04 Cryptographic Failures / A02 Security Misconfiguration.
- **Location:** `src/CMS.API/appsettings.json:2` (`http://` URL) and `:4` (`Encrypt=False;TrustServerCertificate=True`); `src/CMS.NG/src/environments/environment.ts:3` (production `apiUrl` is `http://`); `src/CMS.API/Program.cs:48-57` (no `UseHttpsRedirection` / `UseHsts`).
- **Attacker / entry point:** someone on the network path between browser and API, or between API and SQL Server.
- **Boundary crossed:** network observer → passwords, bearer tokens and database traffic.
- **Impact:** the login body carries the plaintext password, and every request carries a 24 h bearer token (S-04). SQL traffic, including password hashes, is unencrypted, and server certificate checks are disabled.
- **Controls checked that do not stop it:** the API binds to `localhost` by default, which limits exposure only while it really runs on one machine. The usage hook refuses non-HTTPS URLs except localhost (`plugin/token-usage/scripts/report.mjs:192-199`). That protects the API key but not browser traffic.

### S-07: Vulnerable transitive NuGet package `Microsoft.Bcl.Cryptography` 10.0.2

- **Severity:** Medium. **Confidence:** Medium (the advisory is rated High; whether this app reaches the vulnerable code path was not verified).
- **OWASP:** A03 Software Supply Chain Failures.
- **Location:** pulled in by `System.IdentityModel.Tokens.Jwt` 8.25.0 (`src/CMS.API/CMS.API.csproj:14`) and `Microsoft.AspNetCore.Authentication.JwtBearer` 9.0.* (`:11`) through `Microsoft.IdentityModel.Tokens`. Advisory GHSA-jhxf-6qff-p2jg. It also affects `CMS.API.Tests`.
- **Attacker / entry point:** depends on the advisory; the package sits on the token-validation path, which every request with a bearer token reaches.
- **Boundary crossed:** potentially anonymous → token validation.
- **Impact:** not assessed beyond the advisory's own rating (see "Not assessed").
- **Controls checked that do not stop it:** no lock file or Dependabot / CI audit exists to catch this. `JwtBearer` floats on `9.0.*`, but the vulnerable package is transitive, so it does not update with it.

### S-08: Frontend toolchain has 21 known advisories, including a critical Vite dev-server RCE

- **Severity:** Low. It would be Critical if the dev server is started with `--host` on a reachable interface. **Confidence:** High.
- **OWASP:** A03 Software Supply Chain Failures.
- **Location:** `src/CMS.NG/package.json:42` (`@angular/build` ^20.3.43) → `vite` 7.3.7 (`package-lock.json:9183`; GHSA-p4f5-76q4-ffq7, critical); `tar` 7.5.24 via `@angular/cli` (`package-lock.json:8913`, high); 18 moderate advisories in `karma`, `css-what`, `minimatch`, `semver`, `glob` and others. `npm audit --omit=dev` reports 0, so nothing reaches the production bundle.
- **Attacker / entry point:** a host on the same network as a developer running `ng serve` bound to a non-loopback address. For `tar`, a crafted package tarball during install.
- **Boundary crossed:** network → developer workstation.
- **Impact:** code execution on a developer machine, which holds the source, the local `CMS` database connection and possibly `CMS_USAGE_API_KEY`.
- **Controls checked that do not stop it:** `angular.json:71` sets no `host`, so `ng serve` defaults to localhost. That is the only mitigation, and one flag removes it. There is no CI audit gate.

### S-09: Any signed-in user can list every account (UserId and UserName)

- **Severity:** Low. **Confidence:** High. **OWASP:** A01 Broken Access Control.
- **Location:** `src/CMS.API/Controllers/LookupsController.cs:11-12`; `src/CMS.API/Repositories/LookupRepository.cs:9-14`. Also `GET /api/token-usage/filters` lists users for Admins only (`TokenUsageController.cs:46`), which is correct.
- **Attacker / entry point:** any signed-in user, `GET /api/lookups/app-users`.
- **Boundary crossed:** low-privilege user → the full user directory, which the Admin-only `AppUsersController` otherwise protects.
- **Impact:** a target list for S-01 / S-02 spraying, inactive accounts included (there is no `IsActive` filter).
- **Controls checked that do not stop it:** the endpoint omits `PasswordHash` and `IsActive`, but the UserId list is the sensitive part.

### S-10: Any signed-in user can read the audit trail of any table, admin tables included

- **Severity:** Low. **Confidence:** High. **OWASP:** A01 Broken Access Control.
- **Location:** `src/CMS.API/Controllers/RowAuditController.cs:8-18`; `src/CMS.API/Repositories/RowAuditRepository.cs:9-19`.
- **Attacker / entry point:** any signed-in user, `GET /api/rowaudit?tableName=AppUser&pkid=N` (or `ApiKey`, `AppRole`, `MenuItem`, and so on), iterating `pkid`.
- **Boundary crossed:** low-privilege user → change history of Admin-only data.
- **Impact:** reveals who changed which accounts and when, when passwords were changed or reset (`ActionDesc` = `PasswordHash,PasswordUpdatedTime`), other users' API key names and revocations, and the first string column of inserted or deleted rows.
- **Controls checked that do not stop it:** `tableName` is a bound parameter (no injection), and values other than column names are never written for updates. There is no allow-list of tables per role.

### S-11: Swagger UI and the OpenAPI document are served in every environment

- **Severity:** Low. **Confidence:** High. **OWASP:** A02 Security Misconfiguration.
- **Location:** `src/CMS.API/Program.cs:51-52` (not wrapped in `IsDevelopment()`).
- **Attacker / entry point:** anonymous, `GET /swagger` and `/swagger/v1/swagger.json`.
- **Boundary crossed:** none by itself; it gives an anonymous visitor a full map of the API.
- **Impact:** helps an attacker find the endpoints for S-05, S-09 and S-10 without credentials.
- **Controls checked that do not stop it:** every operation still requires a token (`Program.cs:57`); Swagger only documents them.

### S-12: JWT signing key and default password are kept in plaintext in `SysConfig`

- **Severity:** Low. **Confidence:** High. **OWASP:** A04 Cryptographic Failures.
- **Location:** read from `SysConfig.configValue` (`configKey = 'appConfig'`) at `src/CMS.API/Data/JwtBearerSetup.cs:49-53`, `src/CMS.API/Repositories/AuthRepository.cs:37-38` and `:101-104`; table defined at `database/auth.sql:77`.
- **Attacker / entry point:** anyone with read access to the `CMS` database: any SQL login, a backup, or a DBA account.
- **Boundary crossed:** database read → Admin in the application.
- **Impact:** with the HMAC key, a reader can mint a token with `role: Admin` for any `sub`, without a password. With the default password, they can sign in as every account in S-02.
- **Controls checked that do not stop it:** keys shorter than 32 bytes are rejected (`JwtTokenFactory.cs:44`), and only HS256 is accepted (`JwtBearerSetup.cs:33`). Both are good, but they do not protect the key at rest. No secret store (Key Vault, DPAPI, user secrets) is used.

### S-13: Failed logins and other authentication events are not logged

- **Severity:** Low. **Confidence:** High. **OWASP:** A09 Security Logging and Alerting Failures.
- **Location:** `src/CMS.API/Controllers/AuthController.cs:20-34` (no logger); `src/CMS.API/Data/ApiKeyAuthenticationHandler.cs:27` (failure returned, not logged by app code); `Program.cs` (no audit sink for 401 / 403).
- **Attacker / entry point:** the attacker in S-01.
- **Boundary crossed:** none; this is a detection gap.
- **Impact:** brute force, spraying and use of revoked API keys leave no application record, so nothing can alert.
- **Controls checked that do not stop it:** `RowAudit` records successful password changes and resets. `GlobalExceptionHandler` logs only unhandled exceptions. Neither covers failed authentication.

### S-14: Usage report accepts an unbounded number of entries

- **Severity:** Low. **Confidence:** Medium. **OWASP:** A06 Insecure Design.
- **Location:** `src/CMS.API/Models/TokenUsageReport.cs:17-18` (`MinLength(1)`, no maximum); `src/CMS.API/Repositories/TokenUsageRepository.cs:40-62` (one insert and one delete-and-reaggregate per entry, in one transaction).
- **Attacker / entry point:** the holder of any valid API key (any user can create keys for themselves), `POST /api/token-usage/report`.
- **Boundary crossed:** authenticated user → shared database resources.
- **Impact:** a single request near Kestrel's default 30 MB body limit can carry hundreds of thousands of entries and hold locks on `TokenUsageSession` / `TokenUsageDaily` for a long time. Duplicate (date, model) pairs are rejected, but distinct dates and models are not bounded beyond "not after today".
- **Controls checked that do not stop it:** field lengths and token ranges are validated; ownership of a session is enforced (`TokenUsageController.cs:40-42`). There is no rate limit and no entry count cap.

### S-15: No Content-Security-Policy, and the bearer token is readable by page scripts

- **Severity:** Low. **Confidence:** Medium. **OWASP:** A02 Security Misconfiguration.
- **Location:** `src/CMS.NG/src/index.html:1-13` (no CSP meta tag; the API sets no headers either); token kept in `sessionStorage` (`src/CMS.NG/src/app/core/auth/auth.service.ts:9`, `:54`).
- **Attacker / entry point:** whoever can get script into the page, for example through a future sanitizer bypass or a compromised dependency.
- **Boundary crossed:** script in page → the user's 24 h bearer token.
- **Impact:** an XSS bug would lead straight to token theft with no second line of defense. This is an amplifier, not a current XSS: none was found.
- **Controls checked that do not stop it:** the one `[innerHTML]` binding (`course-detail.html:119`, fed by `textToHtml` in `core/utils/html.util.ts`) goes through Angular's built-in sanitizer, and no `bypassSecurityTrust*` call exists. `sessionStorage` limits the token's life to the tab, not its readability. `confirmdialog` messages escape user input (`escapeHtml`).

### S-16: `appsettings.json` is listed in `.gitignore` but is tracked

- **Severity:** Info. **Confidence:** High. **OWASP:** A02 Security Misconfiguration.
- **Location:** `src/.gitignore:6` lists `src/CMS.API/appsettings.json`; the file is tracked (`src/CMS.API/appsettings.json`).
- **Attacker / entry point:** none directly; anyone with repository read access if a secret is ever committed.
- **Boundary crossed:** developer workstation → repository history.
- **Impact:** `.gitignore` gives no protection to a tracked file. A developer who puts a SQL password into the connection string, believing the file is ignored, will see it staged by `git add -A`. The current content uses Windows integrated authentication and holds no secret.
- **Controls checked that do not stop it:** the CLAUDE.md rule to use `ConnectionStrings__CMS` for scratch databases avoids editing the file, but nothing enforces it. There is no secret-scanning hook or CI check.

---

## Controls checked and found effective

- **SQL injection (A05):** every query uses Dapper parameters. Interpolated SQL text holds only code constants: `RowAuditWriter.LoadRowAsync` (`Data/RowAuditWriter.cs:70`), `MenuRepository.MoveAsync` (`:228`, `:246`), and the condition builders in `CourseRepository`, `TokenUsageRepository`, `AppUserRepository`, `AppRoleRepository`, `PublishStatusRepository`, `PartnerRepository` and `CourseGroupRepository`. LIKE input is escaped (`Data/SqlLike.cs`). Sort and column names never come from requests.
- **Admin-only endpoints:** `AppUsers`, `AppRoles`, `PublishStatuses`, `MenuGroups`, `MenuItems`, `MenuPermissions` and `reset-password` all carry `[Authorize(Roles = "Admin")]`. A global `RequireAuthorization()` (`Program.cs:57`) covers every other controller; `[AllowAnonymous]` sits only on `login`.
- **IDOR in API keys and token usage:** keys are listed and created for the token's `sub` only. Revocation checks ownership unless the caller is Admin (`ApiKeyRepository.cs:43-44`). Usage reports take the user from the key, never the body, and a session already owned by another user is refused (`TokenUsageController.cs:40-42`). Query and filters are limited to the caller unless Admin (`TokenUsageController.cs:46`).
- **API keys:** 32 random bytes from a CSPRNG, stored as SHA-256 (sound for high-entropy keys), shown once, and revocable. Each use re-checks revocation and `IsActive`.
- **JWT validation:** signature required, HS256 only, expiry required, 1-minute skew, and key length ≥ 32 bytes.
- **Error handling (A10):** `GlobalExceptionHandler` returns a generic 500 with a trace id, and no stack traces or SQL. Covered by `GlobalExceptionHandlerApiTests`.
- **Mass assignment:** request DTOs have no password or hash fields (`AppUserRequest.cs:6`). `UpdateProfile` and `ChangePassword` take the user from the token.
- **CORS:** only `localhost` origins are allowed, and credentials are not enabled. Because the token is a header that the page itself adds, a foreign origin cannot use it.
- **Frontend token handling:** the interceptor sends the token only to `environment.apiUrl` (`auth.interceptor.ts:15`).
- **Usage hook:** refuses plain HTTP to non-localhost, uses `redirect: 'error'` so the key never follows a redirect, and runs git through `execFileSync` with an argument array (no shell).
- **Git history:** a regex scan of every diff found only test-fixture values: a fixture signing key in `src/CMS.API.Tests/ApiFixture.cs:92`, fixture default passwords in test seed SQL, and a fake connection string used to test that the exception handler hides it (commit `821dd1b`). These are test data. Whether any of them match a real deployment was not checked. No other credentials, private keys or tokens were found. No file containing secrets was deleted from history.

## Not assessed

- **Runtime behavior:** no dynamic testing, fuzzing or penetration test. Every finding comes from reading code and configuration.
- **Deployment:** no deployment scripts, IIS or reverse-proxy configuration, TLS setup, firewall rules or hosting environment exist in the repository. Whether S-06 and S-11 are reachable in production depends on them.
- **The real database:** the `SysConfig` values (signing key strength, default password strength), how many accounts still hold the default password (S-02), the SQL login's permissions, backup handling and encryption at rest were not checked, by design (no writes to or reads from `CMS`).
- **CI/CD:** the repository has no CI/CD pipeline (`.github/` and other pipeline files are absent), so there was nothing to review. GitHub repository settings, branch protection, Actions secrets, Dependabot and secret scanning were not checked.
- **Exploitability of S-07:** the advisory's affected API was not traced against the code paths `Microsoft.IdentityModel.Tokens` uses here.
- **Dependency depth:** only `npm audit` and `dotnet list package --vulnerable` were used, with no SBOM, license review or malicious-package analysis. `package-lock.json` integrity hashes were not verified against the registry.
- **Git history:** the regex-based scan covered 43 commits on local refs. No entropy-based tool (gitleaks, trufflehog) was run. Remote branches not fetched locally, stashes, and dangling objects were not scanned. Binary files (PNG specs) were not inspected.
- **Untracked and ignored paths:** `.claude/`, `.gstack/`, `.sonarqube/`, `skills/`, `docs/memos/`, `bin/`, `obj/`, `node_modules/` and `dist/` were not reviewed for secrets.
- **Frontend templates:** only searched for dangerous sinks (`innerHTML`, `bypassSecurityTrust*`, `eval`, `document.write`, storage). Every template binding was not reviewed one by one. Third-party component internals (PrimeNG, `qrcode`) were not reviewed.
- **Business logic:** promotion and price rules, scheduling races, and concurrency between Admin actions were not assessed for abuse.
- **Availability:** beyond S-14, denial of service (query cost of `/query` endpoints, unpaginated list endpoints, connection-pool exhaustion) was not measured.
- **Usage hook on developer machines:** beyond its transport and command execution, how `CMS_USAGE_API_KEY` is stored in user environments and what the local state files under `~/.claude/cms-token-usage/` expose were not assessed.
- **Logging content:** whether framework logs at `Information` level write request data that includes secrets was not checked against a running instance.
