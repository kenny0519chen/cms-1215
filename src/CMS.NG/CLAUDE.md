# Frontend (CMS.NG)

Reference implementation: `src/app/features/app-roles`.

- Lazy-load each `{feature}.routes.ts` from `app.routes.ts`; sidebar entries go in `navGroups` in `app.ts`.
- Use `httpErrorMessage` for API errors, `readSession`/`writeSession` for list state, `escapeHtml` for data in confirm dialogs (they render HTML).
- Reuse layout classes in `styles.scss`.
- Disable saving until all form data has loaded, so a partial form cannot overwrite data.
- PrimeNG specs may need `provideNoopAnimations()`.
