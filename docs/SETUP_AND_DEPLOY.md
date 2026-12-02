# Windows PowerShell, local and cloud setup (lecturer-aligned)

## 1. Local — no Azure account required

1. Extract the **combined ZIP**; open the **single `PrintPortal` folder** in VS Code (the folder with `package.json`).
2. Install Node.js **24 LTS** and check `node -v`.
3. In VS Code → Terminal → New Terminal (PowerShell):

   ```powershell
   npm ci
   npm test
   npm run start:dev
   ```

4. Open `http://localhost:3000/requestSubmission.html`. Create `description="50 community posters"`, `quantity=50`.
5. On `http://localhost:3000/index.html`, confirm it appears as Pending. Mark complete, refresh, then delete a test record.
6. Stop with `Ctrl+C` and start again. Records not deleted must still exist. Check `http://localhost:3000/api/ready` returns `{"status":"ready"}`.
7. If port 3000 is in use, find the existing owner with `Get-NetTCPConnection -LocalPort 3000 -State Listen` and stop only the old PrintPortal process.

The local DB file is `ProjectImplementationPrintPortal/API/Data/local-data.db`. Do not commit or package it. `npm run start:dev` **always runs local SQLite** even if a stale `.env` sets another mode.

## 2. Azure PostgreSQL from your PC (optional, lecturer's guarded developer method)

1. Azure Portal → PostgreSQL Flexible Server: confirm the server/database exist, Microsoft Entra authentication is configured, and your approved developer principal has database permissions.
2. Install Azure CLI, run `az login`, and select your authorised subscription. Confirm your network can reach PostgreSQL securely.
3. Copy `ProjectImplementationPrintPortal/API/dev.env.example` to `ProjectImplementationPrintPortal/API/dev.env` (gitignored). Add `PGHOST`, `PGDATABASE`, `PGUSER`, `PGSSLROOTCERT` values appropriate to your authorised dev database. **Do not add database passwords.**
4. Run `npm run start:cloud-dev`. This forces `APP_MODE=cloud`, `NODE_ENV=development`, `HOST=127.0.0.1`, and `DEV_DB_AUTH=azure-cli`. It refuses to run inside App Service.
5. Test `/api/ready` and create a synthetic request. Read it using the DB editor, then restart and verify it remains.

The developer's Entra database principal and the App Service's managed identity are **different principals**. Both require their own grants. This is *not* how production authenticates.

## 3. Azure App Service — the lecturer's manual deployment method, adapted to YOUR folder structure

**Prerequisite:** approved subscription and NZ North capacity; a real Azure PostgreSQL Flexible Server; Entra database admin and app identity permissions; DNS/network reachability; and written approval for paid services. NZ North student quota may be zero.

1. Azure Portal → **App Services** → Create Web App; Linux, **Node.js 24 LTS**, code deployment, approved region (NZ North if required). Record the actual resource group and app name.
2. Web App → **Identity** → **System assigned: On**; copy its principal/object ID.
3. PostgreSQL: as authorised DB administrator, run the **PostgreSQL** migration `ProjectImplementationPrintPortal/API/Scripts/Migrations/001_print_request.postgres.sql` using `npm run migrate` with `APP_MODE=cloud` and `MIGRATION_AUTH=azure-cli`, or apply it with your approved DB migration process. Register the App Service managed-identity principal in PostgreSQL (e.g. `pgaadauth_create_principal_with_oid`) and grant **CONNECT**, schema **USAGE**, table **SELECT, INSERT, DELETE**, and **UPDATE(status)**. Do not give the API migration/admin privileges.
4. Web App → **Environment variables** (not a committed `.env`):

   | Name | Value |
   | --- | --- |
   | `APP_MODE` | `cloud` |
   | `NODE_ENV` | `production` |
   | `HOST` | `0.0.0.0` |
   | `PGHOST` | actual PostgreSQL hostname |
   | `PGDATABASE` | actual database |
   | `PGUSER` | actual mapped managed-identity DB role |
   | `PGSSLROOTCERT` | `ProjectImplementationPrintPortal/API/certs/azure-roots.pem` |
   | `SCM_DO_BUILD_DURING_DEPLOYMENT` | `true` |

5. Web App → **Authentication**: add **Microsoft** identity provider, **require authentication** and configure **approved staff assignment**. Test with an approved and unapproved account; the Express demo alone **does not authenticate staff**. Configure network restrictions and authorised management/SCM access. Use production private networking where possible.
6. Web App → **Configuration / Startup command**: use `npm start`, **not** `pm2 start src/server.js --no-daemon` (that command belongs to the lecturer's other folder layout).
7. From the project root in Windows PowerShell, build a clean ZIP:

   ```powershell
   .\Prepare-PrintPortal-AzureZip.ps1 -AzureSiteUrl 'https://YOUR-ACTUAL-APP.azurewebsites.net'
   ```

   This packages `package.json` at ZIP root plus **your** `ProjectImplementationPrintPortal/{API,Frontend}` folders, and excludes local database, private `dev.env` and node_modules. Note the reported ZIP path and SHA256.
8. Deploy the generated ZIP:

   ```powershell
   az login
   az account set --subscription '<approved-subscription-id>'
   az webapp deploy --resource-group '<your-rg>' --name '<your-app>' --src-path '<full-zip-path>' --type zip
   ```

9. After sign-in, check `/api/ready`, create/complete/delete a synthetic request, restart App Service and confirm persistence. Gather network/DB evidence and App Service logs. If `/api/ready` returns 503, fix identity/schema/network before claiming success.

The PowerShell manual deployment is for learning and demonstration. Your **assessment still needs complete Bicep and an actual GitHub Actions OIDC deploy**, not only a manual upload. Current starter Bicep cannot provision the whole stack.

## 4. GitHub Actions

- `.github/workflows/ci.yml` tests Node 24 + Worker on push and PR.
- `.github/workflows/main_wellingtionprint.yml` uses **Azure OIDC**, with GitHub environments `azure-test` (existing development) and `azure-prod` (new production; configure separately). Set environment variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_WEBAPP_NAME`, `AZURE_RESOURCE_GROUP`, `PUBLIC_AZURE_SITE_URL`, plus Cloudflare public URL variables. Create corresponding Microsoft Entra federated credentials and least-privilege RBAC; **no publishing-profile secret**.
- `.github/workflows/cloudflare-deploy.yml` deploys Worker/D1 and Pages; requires authorised Cloudflare account/token. The Worker and Azure API **do not share a database**.

## 5. Verify Cloudflare separately

From root:

```powershell
npm ci --prefix printportal-worker
npm run test:contract --prefix printportal-worker
npm test --prefix printportal-worker
```

The remote D1 schema is in `printportal-worker/schema.sql`, and the Worker binding/hosting configuration in `wrangler.jsonc`. The hosted Worker has **no user-level authentication yet**; do not publish real customer requests. Actual Pages and Worker deployments require Cloudflare credentials, their own configuration and live testing.

## 6. Explain it in the assessment demonstration

Show **form POST (201) → list GET (200) → Complete PATCH (200) → Delete DELETE (204)** in Chrome DevTools Network. Show the corresponding database row, refresh and restart survival, validation error 422, missing row 404, and `/api/ready` failure when database/table is unavailable. Explicitly explain separate data per environment and show that cloud APP_MODE cannot fall back to local SQLite. See `docs/FILE_GUIDE.md` for exact file references.
