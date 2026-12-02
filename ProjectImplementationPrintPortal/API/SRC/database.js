/* Database adapter: SQLite locally; Azure PostgreSQL via managed identity in cloud. */
const fs = require('node:fs');
const path = require('node:path');

async function openDatabase({ env = process.env, migration = false } = {}) {
  // Like the lecturer's reference, refuse an unspecified backend. This prevents
  // Azure deployments from silently persisting requests to ephemeral SQLite.
  const mode = env.APP_MODE;
  if (!['local', 'cloud'].includes(mode)) {
    throw new Error('Set APP_MODE explicitly to local or cloud.');
  }
  if (mode === 'local' && (env.WEBSITE_SITE_NAME || env.WEBSITE_INSTANCE_ID)) {
    throw new Error('Azure App Service must use APP_MODE=cloud, not local SQLite.');
  }
  if (mode === 'local') {
    const { DatabaseSync } = require('node:sqlite');
    const file = env.SQLITE_PATH || path.join(__dirname, '../Data/local-data.db');
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 5000;');
    const query = async (sql, values = []) => ({
      rows: db.prepare(sql).all(Object.fromEntries(values.map((v, i) => [`$${i + 1}`, v])))
    });
    return {
      dialect: 'sqlite', query, exec: async sql => db.exec(sql),
      close: async () => db.close(),
      async transaction(action) {
        db.exec('BEGIN IMMEDIATE');
        try { const result = await action({ query, exec: async sql => db.exec(sql) });
          db.exec('COMMIT'); return result; }
        catch (error) { db.exec('ROLLBACK'); throw error; }
      }
    };
  }
  for (const key of ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGSSLROOTCERT']) {
    if (!env[key]) throw new Error(`Missing ${key} for cloud PostgreSQL.`);
  }
  const { Pool } = require('pg');
  const { ManagedIdentityCredential, AzureCliCredential } = require('@azure/identity');
  // The lecturer permits Azure CLI tokens for a guarded local developer session.
  // Production runtime always obtains tokens from Azure managed identity.
  const useCli = shouldUseAzureCli(env, migration);
  const credential = useCli ? new AzureCliCredential()
    : new ManagedIdentityCredential(env.AZURE_CLIENT_ID ? { clientId: env.AZURE_CLIENT_ID } : {});
  const pool = new Pool({
    host: env.PGHOST, database: env.PGDATABASE, user: env.PGUSER,
    port: Number(env.PGPORT || 5432), max: 5, connectionTimeoutMillis: 10000,
    ssl: { ca: fs.readFileSync(env.PGSSLROOTCERT, 'utf8'), rejectUnauthorized: true,
      servername: env.PGHOST },
    password: async () => (await credential.getToken(
      'https://ossrdbms-aad.database.windows.net/.default')).token
  });
  pool.on('error', error => console.error('PostgreSQL idle connection error:', error.message));
  return {
    dialect: 'postgres', query: (sql, values = []) => pool.query(sql, values),
    exec: sql => pool.query(sql), close: () => pool.end(),
    async transaction(action) {
      const client = await pool.connect();
      try { await client.query('BEGIN');
        const result = await action({ query: (sql, vals = []) => client.query(sql, vals),
          exec: sql => client.query(sql) });
        await client.query('COMMIT'); return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
  };
}
function shouldUseAzureCli(env, migration = false) {
  if (migration) return env.MIGRATION_AUTH === 'azure-cli';
  if (env.DEV_DB_AUTH !== 'azure-cli') return false;
  if (env.NODE_ENV !== 'development' || env.HOST !== '127.0.0.1' ||
      env.WEBSITE_SITE_NAME || env.WEBSITE_INSTANCE_ID || env.WEBSITE_HOSTNAME) {
    throw new Error('Developer Azure CLI database login is restricted to local development.');
  }
  return true;
}
module.exports = { openDatabase, shouldUseAzureCli };
