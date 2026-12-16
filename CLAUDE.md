# CMS

Admin app over an existing SQL Server database: .NET 9 API with Dapper (`src/CMS.API`), Angular 20 + PrimeNG 20 (`src/CMS.NG`). UI text is Traditional Chinese.

**Never write to the real `CMS` database** from tests or manual checks; point `ConnectionStrings__CMS` at a scratch one.

## Read when needed

- Adding a feature: `spec/code-gen.convention.md`; schema source of truth: `database/*.sql`
- Changing the API or its tests: `src/CMS.API/CLAUDE.md`
- Changing the frontend: `src/CMS.NG/CLAUDE.md`
- Setup, run commands, test database, project status: `docs/setup-notes.md`

## Verify

- Backend, in `src`: `dotnet test CMS.sln` (one test: `--filter "FullyQualifiedName~Name"`)
- Frontend, in `src/CMS.NG`: `npx ng test --watch=false --browsers=ChromeHeadless`; `npx ng build`

## Agent skills

### Issue tracker

GitHub Issues on `kenny0519chen/cms-1215` (`gh` CLI); external PRs are not a triage surface. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, plus `spec` to mark spec issues. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
