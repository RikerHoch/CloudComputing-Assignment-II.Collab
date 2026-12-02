# Security boundaries

This is a **staff demonstration**, not an authenticated production customer portal.
Anyone with access to the demo URL can create or complete requests. Do not use
real personal data until Microsoft Entra authentication/authorisation is added.

- Never commit `dev.env`, `.env`, publishing profiles, access tokens or databases.
- `Assets/JSON/public-config.json` contains public URLs only; it is not a secret store.
- Local SQLite uses a local file. Cloud PostgreSQL uses a managed identity and TLS.
- Cloudflare uses Worker/D1 bindings, not credentials in browser JavaScript.
- Azure CI uses GitHub OIDC. Cloudflare CI still requires a scoped API token;
  do not claim the whole multi-cloud pipeline is secret-less.
- No regional residency guarantee exists for the Japan East Azure demo or
  the current Cloudflare deployment. Obtain approval for NZ North production.
- Entra Easy Auth, private networking, encryption, alerts and recoverability
  must be configured and verified before claiming a secure production service.
