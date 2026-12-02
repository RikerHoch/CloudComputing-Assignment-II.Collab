# Delete a printing request — Local, Azure and Cloudflare

## What changed

The dashboard shows a **🗑 Delete** action on every **Pending** or **Completed** request. The browser asks for confirmation before sending an HTTP `DELETE` request. It removes the card only if the backend confirms success.

The shared endpoint is:

```http
DELETE /api/requests/{UUID}
```

- **204 No Content:** removed permanently from the current provider’s active database.
- **404 Not Found:** no row with that ID exists (including when deleted already).
- **422 Unprocessable Entity:** the ID is not a UUID.

A 204 response deliberately has **no JSON**. The frontend `Assets/JS/App.js` handles this before trying to parse JSON.

## Which files talk to each other?

```text
Dashboard: index.html
  → Assets/JS/App.js (Delete button, confirm, fetch DELETE)
    → Assets/JS/api-config.js (pick host-specific API)
      → Local/Azure Express: API/SRC/app.js
          → API/SRC/validation.js (UUID check)
          → API/SRC/database.js (local SQLite / Azure PostgreSQL)
            → DELETE FROM "PrintRequest" WHERE id = ...
      → Cloudflare Worker: printportal-worker/src/index.ts
          → D1 binding DB
            → DELETE FROM PrintRequestSimple WHERE id = ...
```

**No schema changes are needed.** This is a database `DELETE`, not hiding an item in the browser. Azure, Cloudflare and Local have **independent data stores**, so deleting on one does not affect the other two.

## Local: test deletion

From repository root (Node.js 24 LTS):

```powershell
npm ci
npm test
npm run start:dev
```

Open `http://localhost:3000`, create a synthetic request, click **Delete** and confirm. Refresh and restart Express; the request must stay absent. A confirmation cancellation makes no API call.

## Cloudflare: deploy both halves

1. Push the updated Worker `printportal-worker/src/index.ts` and frontend `Assets/JS/App.js`, CSS, and index HTML.
2. Run the existing **PrintPortal Cloudflare Worker and Pages** GitHub Actions workflow using the configured Cloudflare environment secrets.
3. Open the deployed Pages website; confirm the Network tab shows `DELETE https://printportal-worker.rikerhoch.workers.dev/api/requests/{UUID}` returning **204**.
4. Refresh the page and confirm that D1 no longer returns the deleted request.

There is **no new D1 migration** for deletion. The existing `PrintRequestSimple` table must already exist.

## Azure: deploy Express, not only static HTML

1. Publish the updated frontend **and** `API/SRC/app.js` and `API/SRC/validation.js` using the existing Azure Node.js workflow.
2. For PostgreSQL `APP_MODE=cloud`, grant the running Web App's Entra database role **DELETE** on `"PrintRequest"`, as well as the previously required SELECT/INSERT/UPDATE. A database administrator can grant it, e.g. `GRANT DELETE ON TABLE "PrintRequest" TO "<app-database-role>";` (replace the placeholder with the actual principal).
3. Verify the Azure site calls its own `/api/requests/{UUID}` URL, **not** the Cloudflare Worker.
4. Check that deletion returns **204** and that the record is absent after a page refresh and App Service restart.

## Important security limitation

This simplified assessment demo does **not** authenticate users or authorise destructive operations. Anyone who can reach the public API and knows a request ID could delete it. **Only use synthetic demonstration data.** Before serving real customers, add verified login and enforce server-side ownership/coordinator permissions for DELETE on both Express and the Worker. Cloud backups may retain historical recoverable copies for their configured retention period even after a row is deleted from the live database.
