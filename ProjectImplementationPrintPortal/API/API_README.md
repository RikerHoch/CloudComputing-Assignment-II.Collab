# API quick guide — matches lecturer reference

| Path | Purpose |
| --- | --- |
| `server.js` | Opens database and listens; auto-migrates SQLite, checks PostgreSQL schema |
| `SRC/app.js` | `GET/POST/PATCH` lecturer HTTP routes, plus `DELETE` and `/api/ready`; serves frontend |
| `SRC/validation.js` | Strict description/quantity/status/UUID validation |
| `SRC/database.js` | Explicit `APP_MODE=local` SQLite or `APP_MODE=cloud` managed-identity PostgreSQL; optional localhost-only Azure CLI development |
| `SRC/migrations.js` + `Scripts/Migrations/*.sql` | Checked SQL schema changes; cloud migration is an administrator task |
| `Test/*.test.js` | API, persistence, static security/caching and readiness tests |

Start locally from repository root with `npm ci && npm run start:dev`; server listens on localhost:3000. Never run production with `APP_MODE=local`; app refuses SQLite inside App Service. For Azure App Service set `APP_MODE=cloud`, `NODE_ENV=production`, `HOST=0.0.0.0`, `PGHOST`, `PGDATABASE`, `PGUSER`, `PGSSLROOTCERT`. The runtime uses **managed identity**, no password. The app identity needs SELECT, INSERT, UPDATE(status) and DELETE on `PrintRequest`.

Important: `GET /api/health` only checks process liveness; `GET /api/ready` checks the actual PrintRequest table. Both are publicly accessible probes; the rest of the cloud API should be protected with Entra staff sign-in at Azure ingress. Use synthetic test data until that is configured. See `docs/SETUP_AND_DEPLOY.md`.
