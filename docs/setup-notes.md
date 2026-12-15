# Setup notes

Setup and background moved out of `CLAUDE.md`, which holds the day-to-day rules.

## Layout

- `database/*.sql`: schema scripts (source of truth; the database already exists)
- `spec/code-gen.convention.md`: naming, file layout and API conventions
- `spec/feature-spec.template.md`, `spec/sample*.spec.md`: feature spec template and examples
- `spec/ui-sample-*.png`: style references only, not content
- `src/CMS.API`: .NET 9 Web API, Dapper (no Entity Framework), async throughout
- `src/CMS.API.Tests`: xUnit endpoint tests
- `src/CMS.NG`: Angular 20 standalone components, PrimeNG 20 (Aura theme)

## Running locally

| Task | Directory | Command |
|---|---|---|
| Run API (http://localhost:5000/swagger) | `src/CMS.API` | `dotnet run` |
| Run frontend (http://localhost:4200) | `src/CMS.NG` | `npm start` |

The frontend's API URL comes from `src/environments/`; there is no dev proxy.

## Backend test database

Tests run the real API against a throwaway `CMS_Test_*` database built from `database/auth.sql` (or the script an `ApiFixture` subclass names), dropped afterwards. They need SQL Server: `.\SQLEXPRESS`, or the server in `CMS_TEST_SERVER`.

## Code background

- Controllers call repositories; repositories get connections from `IDbConnectionFactory`.
- `SqlLike.Contains` escapes wildcards in keyword filters.
- Path aliases: `@env/*` (environments), `@core/*`, `@features/*`.
- Route params bind to component inputs.
- Shared layout classes in `styles.scss`: `.page-header`, `.card`, `.field`.
- AppRole: `pkid` is an identity column; a role's users are stored in `AppUserRole`.

## Not implemented

- Authentication and authorization: every endpoint is open.
- `RowAudit` logging: it needs a logged-in user to record.
