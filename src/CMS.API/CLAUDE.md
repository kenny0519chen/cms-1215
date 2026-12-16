# Backend (CMS.API and CMS.API.Tests)

- Register new repositories in `Program.cs`.
- Don't pre-check constraints: catch `SqlException` via `Data/SqlErrors.cs`, return `Problem(...)` with a Chinese `detail` (shown to users).
- Keyword filters: `SqlLike.Contains`.
- Write a row and its n-n links in one transaction.
- Every Insert / Update / Delete of a business table writes a `RowAudit` row through `RowAuditWriter` on the same connection and transaction (load the row with `RowAuditWriter.LoadRowAsync` before and after). Test databases get the `RowAudit` table from `ApiFixture`.
- Tests on tables outside `auth.sql` must extend `ApiFixture` to load their scripts.

## AppRole (reference implementation)

- Key is `RoleId` (string, in URLs, no `/`, immutable); `PUT` matches on it and `pkid`.
- `PUT` replaces the whole user list; omitting `userIds` clears it.
- Deleting a role with users returns 409 by design; do not cascade.
