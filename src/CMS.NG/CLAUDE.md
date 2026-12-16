# Frontend (CMS.NG)

Reference implementation: `src/app/features/app-roles`.

- Lazy-load each `{feature}.routes.ts` from `app.routes.ts`. The sidebar is not in code: it comes from `GET /api/menu` (see "Sidebar menu" in `docs/setup-notes.md`).
- Use `httpErrorMessage` for API errors, `readSession`/`writeSession` for list state, `escapeHtml` for data in confirm dialogs (they render HTML).
- Reuse layout classes in `styles.scss`.
- Disable saving until all form data has loaded, so a partial form cannot overwrite data.
- PrimeNG specs may need `provideNoopAnimations()`.
