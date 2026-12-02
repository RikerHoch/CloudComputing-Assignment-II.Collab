# Capital Community Print — lecturer-aligned portal

**BACT7602 | Student assignment (combined and cleaned edition)**

This is the student's original **styled, two-page** printing portal, with the **same printing-request API contract and database pattern as the lecturer's basic Wellington Printing Portal**. It intentionally keeps two additional student features: **permanent Delete** and a **Local / Cloudflare / Azure environment selector**. The project has **one root package.json** and one canonical source tree.

## Local setup (Windows PowerShell, Node.js 24 LTS)

Open the **PrintPortal** folder (containing this README and `package.json`) in VS Code:

```powershell
node -v
npm ci
npm test
npm run start:dev
```

Open `http://localhost:3000/index.html` and `http://localhost:3000/requestSubmission.html`. The server creates and migrates `ProjectImplementationPrintPortal/API/Data/local-data.db` automatically. That local SQLite database persists after restarting the server and is ignored by Git. If port 3000 is occupied, stop the other Node server first.

**Do not run `npm start` without a configured `APP_MODE`**. The production entry point now fails closed if `APP_MODE` is absent. `npm run start:dev` explicitly configures local SQLite on every OS.

## Exactly the lecturer's API contract

| Request | JSON body | Response |
| --- | --- | --- |
| `GET /api/requests` | — | `200 { "items": [ ... ] }` |
| `POST /api/requests` | `{ "description": "Community posters", "quantity": 50 }` | `201` with a new request |
| `PATCH /api/requests/{uuid}/status` | `{ "status": "Completed" }` | `200` with the updated request |
| `GET /api/health` | — | `200 { "status": "ok" }` |

Requests have UUID `id`, trimmed `description` (1–200 characters), `quantity` (integer 1–2147483647), `status` (`Pending` or `Completed`), and ISO-UTC `createdAt`. Invalid input returns HTTP 422 with `{error:{code,message,details}}`. There is no priority, campaign reference, assignment or archive flow.

**Student additions:** `DELETE /api/requests/{uuid}` permanently deletes a record (`204`; `404` if missing); `GET /api/ready` confirms the actual requests table is available (`200` or `503`).

## How the pieces communicate

```text
Frontend/Public/requestSubmission.html   Frontend/Public/index.html
             |                                    |
             +-- Assets/JS/App.js (fetch) --------+
                           |
                Assets/JS/api-config.js
                           |
             Local / Azure: same-origin /api
                -> API/SRC/app.js
                -> API/SRC/validation.js
                -> API/SRC/database.js
                -> SQLite (local) / PostgreSQL (Azure)

             Cloudflare: Pages -> Worker /api
                -> printportal-worker/src/index.ts
                -> Cloudflare D1
```

The request is truly saved by the chosen API/database; the frontend does not generate sample records. **Each environment has a separate database. Switching sites does not migrate or synchronise records.** Local and Azure serve the frontend from the same Express server; there is no need for the lecturer's separate Vite development server.

## Where to read next

- [`docs/FILE_GUIDE.md`](docs/FILE_GUIDE.md) — exact frontend/API/infra file communication.
- [`docs/SETUP_AND_DEPLOY.md`](docs/SETUP_AND_DEPLOY.md) — Windows, Azure manual ZIP, managed identity and Cloudflare steps.
- [`docs/CHANGES_FROM_LECTURER.md`](docs/CHANGES_FROM_LECTURER.md) — side-by-side comparison and **exact changes**.
- [`infra/README.md`](infra/README.md) — Bicep starter and still-required cloud criteria.

## Tests

- `npm test` — Express/SQLite contract, persistence, CSP/static delivery, browser API client and reusable component checks.
- `npm ci --prefix printportal-worker`, then `npm run test:contract --prefix printportal-worker` — Worker+D1 contract with a local D1 test double.
- `npm test --prefix printportal-worker` and `npx --prefix printportal-worker tsc --noEmit` — optional full Cloudflare tests once installed.

**Cloud security warning:** Azure App Service **Microsoft Entra Authentication (require sign-in)** and approved staff assignment must be configured in the Azure Portal. The Cloudflare Worker does **not** implement user authentication; an allowed CORS Origin is not proof of identity. Never use real customer data until appropriate access controls are working and tested. The Bicep files are a starter, not a complete zone-resilient NZ production architecture.
