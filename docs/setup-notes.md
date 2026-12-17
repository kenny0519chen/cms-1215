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

## Sidebar menu

- `database/menu.sql` creates `MenuGroup`, `MenuItem` and `MenuItemRole` and seeds the menu. Run it once, by hand, on a database that has `AppRole`. Without these tables `GET /api/menu` fails and the sidebar stays empty.
- `Admin` sees every item. Others see items with `IsPublic = 1` plus those granted to their roles in `MenuItemRole`.
- Admins maintain the groups and items on `/menus` (選單管理 Menu, `/api/menu-groups`, `/api/menu-items`). A database whose menu tables were created before that page was seeded needs its `MenuItem` row (route `/menus`) from `menu.sql` inserted by hand.
- Admins grant items to roles on `/menu-permissions` (選單授權 Menu Permission, `/api/menu-permissions/{roleId}`). A database whose menu tables were created before that page was seeded needs its `MenuItem` row (route `/menu-permissions`) from `menu.sql` inserted by hand. Grants of Admin-only pages are blocked by the UI only.
- Deleting an AppRole removes its grants, so it needs the menu tables: without `menu.sql` the delete fails. Tests that delete roles use `MenuApiFixture`.
- The route picker offers the pages in `src/CMS.NG/src/app/core/menu/app-pages.ts`; add every new page there, with `adminOnly` matching its route guard. Only the UI stops an Admin-only page from being visible to all; the sidebar also hides such pages from users who are not Admin.
- The server refuses to delete or re-route the `/menus` item.
- The up/down buttons on `/menus` swap `SortOrder` with the neighbouring group, or item of the same group (`POST …/{id}/move-up`, `move-down`); the numbers may have gaps.
- The menu only controls what is shown; API authorization and route guards do not read it.

## Token usage

- `database/usage.sql` creates `ApiKey`, `TokenUsageSession`, `TokenUsageDaily` and `ModelPrice`, seeds prices and, on a database whose menu tables were seeded before `/token-usage` was in `menu.sql`, adds that menu item (group 報表). Safe to run again; run it by hand after `auth.sql` and `menu.sql`.
- Developers report through the Claude Code plugin in `plugin/token-usage` (see its README).
- Cost is computed at query time from `ModelPrice` (latest `EffectiveDate` on or before the usage date, exact model ID). Maintain prices by SQL. Haiku 5.5 has a higher price above a 100K-token prompt that the table cannot express.
- An Admin can revoke anyone's key with `DELETE /api/api-keys/{pkid}`; there is no screen for it yet.

## Backend test database

Tests run the real API against a throwaway `CMS_Test_*` database built from `database/auth.sql` (or the scripts an `ApiFixture` subclass names), dropped afterwards. They need SQL Server: `.\SQLEXPRESS`, or the server in `CMS_TEST_SERVER`.

The fixture also seeds `SysConfig` `appConfig` with a signing key, so a test that rewrites that row must keep `symmetricSecurityKey` in it or its own requests get 401.

**Loading a `database/*.sql` script by hand (e.g. for a scratch database): remove its `USE [CMS]` line first.** Otherwise the script runs against the real `CMS` database.

## Code background

- Controllers call repositories; repositories get connections from `IDbConnectionFactory`.
- `SqlLike.Contains` escapes wildcards in keyword filters.
- Path aliases: `@env/*` (environments), `@core/*`, `@features/*`.
- Route params bind to component inputs.
- Shared layout classes in `styles.scss`: `.page-header`, `.card`, `.field`.
- AppRole: `pkid` is an identity column; a role's users are stored in `AppUserRole`.

## Authentication

- `POST /api/auth/login` is the only anonymous endpoint; every other controller requires `Authorization: Bearer <token>` (401 otherwise). Tokens are validated with `symmetricSecurityKey` of SysConfig `appConfig`, read on each request.
- Frontend: profile is kept in session storage (`cms.profile`); `core/auth` holds the service, interceptor and route guard. `adminGuard` sends other users away from `/app-roles`, `/app-users`, `/publish-statuses`, `/menus` and `/menu-permissions`. The default route is `/courses`.
- Roles: `AppRolesController`, `AppUsersController`, `PublishStatusesController`, `MenuGroupsController`, `MenuItemsController` and `MenuPermissionsController` require the `Admin` role (403 otherwise); other controllers, including `LookupsController`, only require a signed-in user. `POST /api/auth/reset-password` (reset an AppUser to the SysConfig `defaultPassword`) is also Admin-only; it takes just the UserId and returns 204 with no body.
- Backend tests: `ApiFixture.CreateAuthenticatedClient()` sends a valid token with the `Admin` role (`ApiFixture.CreateToken(roles)` for other roles); use `fixture.CreateClient()` to test anonymous access.
- `POST /api/token-usage/report` is the exception to Bearer tokens: it accepts only a personal API key in `X-Api-Key` (see "Token usage"), and no other endpoint accepts a key.

## Not implemented

- `RowAudit` logging: it needs a logged-in user to record.
