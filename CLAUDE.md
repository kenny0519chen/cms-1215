# CMS

Full-stack admin app over an existing SQL Server database. UI text is Traditional Chinese.

- `database/*.sql`: schema scripts (source of truth; the database already exists)
- `spec/code-gen.convention.md`: naming, file layout and API conventions. **Read before adding a feature.**
- `spec/feature-spec.template.md`, `spec/sample*.spec.md`: feature spec template and examples
- `spec/ui-sample-*.png`: style references only, not content
- `src/CMS.API`: .NET 9 Web API, Dapper (no Entity Framework), async throughout
- `src/CMS.API.Tests`: xUnit endpoint tests
- `src/CMS.NG`: Angular 20 standalone components, PrimeNG 20 (Aura theme)

## Commands

| Task | Directory | Command |
|---|---|---|
| Run API (http://localhost:5000/swagger) | `src/CMS.API` | `dotnet run` |
| Run frontend (http://localhost:4200) | `src/CMS.NG` | `npm start` |
| Backend tests | `src` | `dotnet test CMS.sln` |
| One backend test | `src` | `dotnet test CMS.sln --filter "FullyQualifiedName~Delete_removes_role"` |
| Frontend tests, single run | `src/CMS.NG` | `npx ng test --watch=false --browsers=ChromeHeadless` |
| Frontend build | `src/CMS.NG` | `npx ng build` |

## Backend

- Controllers call repositories; repositories get connections from `IDbConnectionFactory`. Register new repositories in `Program.cs`.
- Constraint violations are not pre-checked: controllers catch `SqlException` using the helpers in `Data/SqlErrors.cs` and return `Problem(...)` with a Chinese `detail`, which the frontend shows to the user.
- Build keyword filters with `SqlLike.Contains` so that wildcards are escaped.
- Write a row and its n-n links in one transaction.
- Tests run the real API against a throwaway `CMS_Test_*` database built from `database/auth.sql`, dropped afterwards. They need SQL Server: `.\SQLEXPRESS`, or the server in `CMS_TEST_SERVER`. Features using tables from other scripts must extend `ApiFixture` to load them.
- Never write to the real `CMS` database from tests or manual checks. Override `ConnectionStrings__CMS` to point at a scratch database.

## Frontend

- Path aliases: `@env/*` (environments), `@core/*`, `@features/*`.
- The API URL comes from `src/environments/`; there is no dev proxy.
- Each feature has its own `{feature}.routes.ts`, lazy-loaded from `app.routes.ts`. Route params bind to component inputs.
- Sidebar entries are in `navGroups` in `app.ts`.
- Shared layout classes (`.page-header`, `.card`, `.field`) are in `styles.scss`.
- Use `httpErrorMessage` for API errors, `readSession`/`writeSession` for list state, and `escapeHtml` for data placed in confirm dialog messages (they render HTML).
- Forms disable saving until all data has loaded, so a partial form cannot overwrite data.
- Specs that render PrimeNG components may need `provideNoopAnimations()`.

## AppRole (reference implementation)

- The primary key is `RoleId` (string), used in URLs, so it must not contain `/`. It cannot be changed after creation. `pkid` is an identity column; `PUT` matches on both.
- `PUT` replaces the role's whole user list (`AppUserRole`); omitting `userIds` clears it.
- Deleting a role that still has users returns 409. This is intentional; do not cascade.

## Not implemented

- Authentication and authorization: every endpoint is open.
- `RowAudit` logging: it needs a logged-in user to record.
