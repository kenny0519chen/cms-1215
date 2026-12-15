# CMS

Admin app over an existing SQL Server database: .NET 9 API with Dapper (`src/CMS.API`), Angular 20 + PrimeNG 20 (`src/CMS.NG`). UI text is Traditional Chinese.

- **Read `spec/code-gen.convention.md` before adding a feature.** Schema source of truth: `database/*.sql`.
- Setup, run commands, test database, project status: [docs/setup-notes.md](docs/setup-notes.md)

## Verify

- Backend, in `src`: `dotnet test CMS.sln` (one test: `--filter "FullyQualifiedName~Name"`)
- Frontend, in `src/CMS.NG`: `npx ng test --watch=false --browsers=ChromeHeadless`; `npx ng build`

## Backend

- **Never write to the real `CMS` database** from tests or manual checks; point `ConnectionStrings__CMS` at a scratch one.
- Register new repositories in `Program.cs`.
- Don't pre-check constraints: catch `SqlException` via `Data/SqlErrors.cs`, return `Problem(...)` with a Chinese `detail` (shown to users).
- Keyword filters: `SqlLike.Contains`.
- Write a row and its n-n links in one transaction.
- Tests on tables outside `auth.sql` must extend `ApiFixture` to load their scripts.

## Frontend

- Lazy-load each `{feature}.routes.ts` from `app.routes.ts`; sidebar entries go in `navGroups` in `app.ts`.
- Use `httpErrorMessage` for API errors, `readSession`/`writeSession` for list state, `escapeHtml` for data in confirm dialogs (they render HTML).
- Reuse layout classes in `styles.scss`.
- Disable saving until all form data has loaded, so a partial form cannot overwrite data.
- PrimeNG specs may need `provideNoopAnimations()`.

## AppRole (reference implementation)

- Key is `RoleId` (string, in URLs, no `/`, immutable); `PUT` matches on it and `pkid`.
- `PUT` replaces the whole user list; omitting `userIds` clears it.
- Deleting a role with users returns 409 by design; do not cascade.
