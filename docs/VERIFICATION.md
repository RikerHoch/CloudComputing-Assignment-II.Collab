# Verification record — lecturer-aligned merged release

**Source:** newer nested student's `revised-files(1).zip`, referenced against lecturer's `wellington-printing-portal.zip`. Source-only ZIP release; no private `.env`, local DB or dependencies.

## Automated tests executed

| Check | Result |
| --- | --- |
| Express, SQLite, frontend routing/build/security | **42 / 42 passed** (`npm test`) |
| Cloudflare Worker contract with SQLite-backed D1 test double | **7 / 7 passed** (`npm run test:contract --prefix printportal-worker`) |
| Local Express startup with no APP_MODE | **Correctly rejects** startup instead of using SQLite |
| Local `npm run start:dev` and `/api/ready` | **Passed** (real localhost HTTP server) |
| POST creates Pending request (201), GET lists | **Passed** |
| PATCH Completed (200), restart Express, GET still Completed | **Passed** |
| DELETE (204) and GET shows empty list | **Passed** |
| Build-time navigation/footer and no `.br`/`.gz` files | **Passed** |

The local checks ran with **Node.js 22.16.0** (the environment available for this audit); the project targets **Node 24 LTS**. Rerun `npm ci && npm test` using Node 24 on your PC. The Worker contract test used the global TypeScript compiler and a local D1 test double; it was **not** a Cloudflare remote deployment or the full `@cloudflare/vitest-plugin` suite.

## Not verified here

- Manual PowerShell ZIP-builder execution on Windows or an authenticated staff session in a real browser.
- Azure App Service deployment, PostgreSQL Flexible Server permissions, managed identity token success, or NZ North quota.
- Real Cloudflare Pages/Worker/D1 deployment with your account and user authorisation.
- Azure zone redundancy, autoscale, backup/recovery, Bicep deployment, GitHub OIDC live pipeline, Lighthouse score.

The portal's request API remains a **demonstration with synthetic data only** until staff authentication is configured and enforced in Azure and user authentication is implemented on Cloudflare. `Origin` checks are not authentication.
