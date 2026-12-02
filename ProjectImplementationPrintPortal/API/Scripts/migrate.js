/* Run npm run migrate before first start and after a new schema release. */
const { openDatabase } = require('../SRC/database');
const { migrate } = require('../SRC/migrations');
(async () => {
  const db = await openDatabase({ migration: true });
  try { const result = await migrate(db);
    console.log(`${result.version}: ${result.applied ? 'applied' : 'already applied'}`); }
  finally { await db.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
