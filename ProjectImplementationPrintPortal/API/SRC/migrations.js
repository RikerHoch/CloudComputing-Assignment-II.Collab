/* Migrations are checksummed: deployed schemas cannot silently drift. */
const { readFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
async function migrate(db) {
  const version = '001_print_request';
  const filename = path.join(__dirname, `../Scripts/Migrations/${version}.${db.dialect}.sql`);
  const sql = (await readFile(filename, 'utf8')).replace(/\r\n/g, '\n');
  const checksum = createHash('sha256').update(sql).digest('hex');
  return db.transaction(async tx => {
    await tx.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(64) PRIMARY KEY, checksum VARCHAR(64) NOT NULL)');
    const previous = await tx.query('SELECT checksum FROM schema_migrations WHERE version = $1', [version]);
    if (previous.rows.length) {
      if (previous.rows[0].checksum !== checksum) throw new Error('Migration changed after being applied.');
      return { version, applied: false };
    }
    await tx.exec(sql);
    await tx.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2) RETURNING version', [version, checksum]);
    return { version, applied: true };
  });
}
module.exports = { migrate };
