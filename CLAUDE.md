# CMS

Admin app over an existing SQL Server database: .NET 9 API with Dapper (`src/CMS.API`), Angular 20 + PrimeNG 20 (`src/CMS.NG`). UI text is Traditional Chinese.

**Never write to the real `CMS` database** from tests or manual checks; point `ConnectionStrings__CMS` at a scratch one.

## Read when needed

- Adding a feature: `spec/code-gen.convention.md`; schema source of truth: `database/*.sql`
- Changing the API or its tests: `src/CMS.API/CLAUDE.md`
- Changing the frontend: `src/CMS.NG/CLAUDE.md`
- Setup, run commands, test database, project status: `docs/setup-notes.md`

## Cross-Cutting Conventions

Apply to every new feature.

### Row Audit

- [ ] Every repository write (Insert / Update / Delete) logs through `RowAuditWriter` (`LogInsert` / `LogUpdate` / `LogDelete`), using the overload that takes the change's connection and transaction, so a failed change leaves no audit row.
- [ ] Exception: the token usage tables (`TokenUsageSession`, `TokenUsageDaily`) are rewritten by machines at high frequency and write no audit rows. An API key's `LastUsedTime` update is not audited either.
- [ ] Read rows with `RowAuditWriter.LoadRowAsync`: after an insert; before (`lockRow: true`) and after an update; before (`lockRow: true`) a delete. Pattern: `src/CMS.API/Repositories/PartnerRepository.cs`.
- [ ] The writer fills the audit row; don't build it by hand. `ActionDesc`: Insert / Delete = first string column's value; Update = changed column names, comma-separated (no change, no row). `PrimaryKeyValues` = `pkid` as string. `UserName` = JWT user, else `system`. `RowAudit.pkid` is IDENTITY, never inserted.
- [ ] Only the table's own columns are compared: an update that changes just n-n links writes no audit row.
- [ ] Every detail and form page has `<app-row-audit-badge tableName="..." [pkid]="..." />` (`RowAuditBadge`) in the header's `<div class="actions">`, only once the record exists (not on "new"). It shows the latest change and opens the full trail on click (`GET /api/rowaudit?tableName=&pkid=`). A form without a page header holds it itself (see `featured-promo-item-form`).
- [ ] Specs of pages with the badge add `provideNoRowAudit()`.

### Exception handling

- [ ] Unhandled errors go to `src/CMS.API/Middleware/GlobalExceptionHandler.cs`: full detail logged server-side, generic 500 to the client, never a stack trace or SQL. No per-controller `try/catch` for unexpected errors. Leave 401 / 403 / validation responses as they are.
- [ ] `authInterceptor` toasts 5xx from the API; a 401 (except from login) signs out to Login. Report other API errors with `showHttpError`, which skips 5xx and that 401, or check `isShownGlobally`, so nothing is toasted twice.

## Verify

- Backend, in `src`: `dotnet test CMS.sln` (one test: `--filter "FullyQualifiedName~Name"`)
- Frontend, in `src/CMS.NG`: `npx ng test --watch=false --browsers=ChromeHeadless`; `npx ng build`
- Usage hook: `node --test "plugin/token-usage/test/*.test.mjs"`

## Agent skills

### Issue tracker

GitHub Issues on `kenny0519chen/cms-1215` (`gh` CLI); external PRs are not a triage surface. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, plus `spec` to mark spec issues. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
