# File-by-file communication guide (student structure retained)

The lecturer's `frontend/main.js` is implemented here primarily as **`Frontend/Public/Assets/JS/App.js`**. The lecturer's `api/src/*` layer is the equivalent **`ProjectImplementationPrintPortal/API/SRC/*`**. We did **not** replace your HTML/CSS with Vite, because Express already serves both your frontend pages and API on one origin.

## Frontend — what talks to what

| Student file | Reads / calls | Purpose |
| --- | --- | --- |
| `Frontend/Public/requestSubmission.html` | `Assets/JS/App.js` | Form with **description**, **quantity**; shows validation errors |
| `Frontend/Public/index.html` | `Assets/JS/App.js` | Live request list, status totals, **Complete**, extra **Delete** |
| `Assets/JS/App.js` | `api-config.js`; HTTP `/api/requests` | Reads form, uses `fetch`, validates responses, renders reusable request-card `<template>` |
| `Assets/JS/api-config.js` | `Assets/JSON/public-config.json`; native `fetch` | Chooses the correct local/Azure/Worker endpoint, parses JSON/errors, handles Entra login redirects |
| `Assets/Components/Navigation.html` | `scripts/build-assets.cjs` | One shared navigation/environment selector source used in both pages |
| `Assets/Components/Footer.html` | `scripts/build-assets.cjs` | Same footer for both pages, no runtime HTML fragment requests |
| `Assets/CSS/Stylesheet.css` | `scripts/build-assets.cjs` | Editable shared tokens, responsive styling, utility classes |
| `Assets/CSS/Stylesheet.min.css` | HTML pages | Generated production sheet; no `.br` or `.gz` sidecar files |
| `Assets/JSON/public-config.defaults.json` | `scripts/generate-public-config.cjs` | Public website URLs only; **no credentials** |

The **HTTP API contract is exactly the lecturer's** for the 3 main actions. Student's **Delete** is an extra `DELETE` request. Form submission redirects to the styled Overview page instead of rendering in the lecturer's single-page view, but the API effect and database record are the same.

## Backend — Express + database

| Student file | Called by | Purpose |
| --- | --- | --- |
| `API/server.js` | `npm start`, local launcher | Opens DB, runs local migration (or validates cloud schema), listens on `PORT` |
| `API/SRC/app.js` | `server.js` | Express `/api/requests`, `/api/health`, `/api/ready`; serves frontend; CSP/compression |
| `API/SRC/validation.js` | `app.js` | Lecturer's exact input rules: no priority/extra fields, UUID IDs, Completed status |
| `API/SRC/database.js` | `server.js`, migrations | **APP_MODE=local:** durable SQLite; **APP_MODE=cloud:** PostgreSQL + managed identity |
| `API/SRC/migrations.js` | `server.js` locally; `Scripts/migrate.js` on cloud | Tracks SQL checksums, applies first schema exactly once |
| `API/Scripts/Migrations/*.sql` | `migrations.js` | `PrintRequest` schema for SQLite/PostgreSQL |
| `API/certs/azure-roots.pem` | PostgreSQL TLS config | Public certificate authorities, **not a private key** |
| `scripts/start-local.cjs` | `npm run start:dev` | Forces APP_MODE=local, localhost-only listener; cross-platform |
| `scripts/start-cloud-dev.cjs` | `npm run start:cloud-dev` | Explicit, localhost-only Azure CLI development mode; **not production** |

## Cloudflare (student-only additional implementation)

| File | Purpose |
| --- | --- |
| `printportal-worker/src/index.ts` | Implements the **same** request/list/complete JSON contract plus Delete and readiness |
| `printportal-worker/schema.sql` | Creates the D1 `PrintRequestSimple` table |
| `printportal-worker/wrangler.jsonc` | Worker/D1 binding and cloud configuration |
| `printportal-worker/test/contract.node.cjs` | Runs Worker contract against a local SQLite-backed D1 double |

Cloudflare Pages serves static HTML/CSS/JS. The page calls a Worker URL from `public-config.json`, and the Worker accesses D1. **Cloudflare data is separate from Azure and local data.** Cloudflare currently has origin filtering but **no user authentication**.

## Infrastructure and build pipeline

| File | Purpose |
| --- | --- |
| `infra/main.bicep` and `infra/modules/*` | **Starter only:** App Service + monitoring; does not create PostgreSQL/complete security/resilience |
| `infra/parameters/dev.bicepparam`, `prod.bicepparam` | Parameter choices for independent dev/prod deployments |
| `.github/workflows/ci.yml` | On push/PR: Node 24 app tests and Worker checks |
| `.github/workflows/main_wellingtionprint.yml` | Azure OIDC deployment workflow, `azure-test`/`azure-prod` environments |
| `.github/workflows/cloudflare-deploy.yml` | Deploys Worker/D1 and Cloudflare Pages with consistent public URLs |
| `Prepare-PrintPortal-AzureZip.ps1` | Windows: builds a clean *app* deployment ZIP, not infrastructure |
| `scripts/build-assets.cjs` | Minifies CSS, hashes assets, embeds shared navigation/footer in both pages |
| `scripts/generate-public-config.cjs` | Produces URL-only `public-config.json` from defaults/dev env/GitHub variables |

## Trace one request in DevTools

1. Go to `/requestSubmission.html`, enter **description** and **quantity**, click Submit.
2. **Network → Fetch/XHR:** `POST /api/requests`; expected `201` with UUID, status `Pending`.
3. Frontend navigates to `/index.html` and `App.js` sends `GET /api/requests`.
4. The API returns `{ "items": [...] }`, and `App.js` renders request cards.
5. Click **Mark complete**: `PATCH /api/requests/{id}/status` with `{ "status":"Completed" }`.
6. Click **Delete**: confirm, then `DELETE /api/requests/{id}`; expected `204` and record removed from DB.
7. Restart the Express process and refresh; undeleted records must remain, deleted records must stay absent.

Errors: 422=bad field/UUID, 404=missing route or request, 401/redirect=staff sign-in required, 403=access denied/CORS, 503 `/api/ready`=DB/schema unavailable.
