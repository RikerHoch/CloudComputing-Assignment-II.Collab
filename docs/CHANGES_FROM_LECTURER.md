# Comparison and changes — student portal merged with lecturer reference

## Which files were used

- **Student source:** the *newer nested version* of `revised-files(1).zip`. The original ZIP had **two conflicting project copies**; the finished ZIP contains **one** `PrintPortal/` root.
- **Reference:** the lecturer's `wellington-printing-portal.zip` (`frontend/main.js`, `api/src/{app,database,validation,migrations,server}.js`, `api/migrations/*`).

The API fields, methods, responses, DB schema and validation were already matched and have been **preserved**. The lecturer's frontend runs in Vite with a proxy, while the student's styled HTML is served directly by Express. **Both are valid implementations of the same HTTP contract**; copying Vite would create unnecessary structural changes.

## Exactly what changed in this version

| Student file(s) | Before | Now | Why |
| --- | --- | --- | --- |
| ZIP/root | Older project wrapping a second, newer `revised-files/` project | **Single canonical `PrintPortal` folder** | Tests, CI and deployed files refer to the same code |
| `API/SRC/database.js` | Missing `APP_MODE` silently used SQLite | **Explicit `local` or `cloud` required; Azure cannot select SQLite** | Copies lecturer's safer fail-closed behaviour |
| `API/SRC/database.js` | Developer Azure CLI tokens only for migrations | **Guarded local-only `DEV_DB_AUTH=azure-cli`** for developer runtime | Matches lecturer's PC-to-PostgreSQL testing option; production still managed identity |
| `scripts/start-local.cjs` (new), root `package.json` | Local start depended on implicit DB default | **`npm run start:dev` explicitly sets local mode** | One reliable Windows/macOS/Linux launch command |
| `scripts/start-cloud-dev.cjs` (new), root `package.json` | No simple PC Azure DB launch | **`npm run start:cloud-dev`**, local-only, opt-in CLI sign-in | Demonstrates cloud data path from development PC |
| `API/SRC/app.js`, Worker `src/index.ts` | Readiness only did `SELECT 1` | **Readiness checks actual requests table** | Detects missing migrations/schema |
| `Assets/JS/api-config.js` | Generic HTML-error message for sign-in redirects | **Clear 401/403/redirect staff login message** | Matches lecturer's Azure frontend handling |
| `api-config.js`, public JSON, generator, Azure/Cloudflare workflows | Unused fourth `azure-class` provider | **Exactly three selectable providers: Local / Cloudflare / Azure** | Avoids stale class URLs and wrong targets |
| `Navigation.html`, `App.js`, old credits script/image | Unneeded About/Credits dialog | **Feature and code removed**, keeping CSS and layout | Keeps only the requested site features |
| Frontend + Express + Worker tests | Tested old class/overlay states | **Updated contract/routing/readiness/security regression tests** | Prevents future drift |
| `README.md`, `docs/FILE_GUIDE.md`, `docs/SETUP_AND_DEPLOY.md` | Previous release-specific instructions | **One current explanation and actual Windows/cloud steps** | Makes the code relationship easy to demonstrate |

## Deliberately retained differences

- Your **dark responsive CSS**, reusable navigation/footer, and **two-page** form/dashboard remain. They are presentation differences, not API incompatibilities.
- **Delete** (`DELETE /api/requests/:id`) remains an extra student feature; the lecturer's sample has no Delete.
- **Cloudflare Pages → Worker → D1** remains a third deployment option; the lecturer targets local Express/SQLite and Azure Express/PostgreSQL only.
- Optimised stylesheet, safe reusable request-card template, CSP and on-demand memory compression remain. No `.br/.gz` sidecar files and no `unsafe-eval`.
- Local Express uses port **3000**, not the lecturer's separate Vite :5173 and API :8000 setup.

## NOT done / still required by assessment

1. **Live Azure deployment with NZ North quota** and PostgreSQL Flexible Server with Microsoft Entra identity; browser request persistence after restart must be demonstrated.
2. **App Service staff authentication** and approved account assignment; app route code does not implement a separate verified staff login. Cloudflare Worker still needs real authentication before public use. Test `DELETE` denial for unauthorised users.
3. **Complete Bicep infrastructure** for SQL, identities, networking, RBAC, vault, diagnostics, autoscale, backups and recovery; current infra is explicitly a starter.
4. **Actual GitHub Actions OIDC deployment**, KQL alerts, backup restore, scale-out test, NZ residency evidence, cost optimisation, team report and Git contributions.

The reference portal is a basic teaching example, **not a complete production-ready application**. These cloud/infrastructure requirements come from the separate assignment brief, not from adding more form fields or more CSS.
