/* Entry point: open DB, ensure schema exists, then listen once on PORT. */
const { openDatabase } = require('./SRC/database');
const { migrate } = require('./SRC/migrations');
const { createApp } = require('./SRC/app');
async function start() {
  const db = await openDatabase();
  try {
    // Local can create its own SQLite schema. Cloud schema is migrated separately
    // by a database administrator; the app identity only needs read/write access.
    if (process.env.APP_MODE === 'cloud') {
      await db.query('SELECT id FROM "PrintRequest" LIMIT 0');
    } else {
      await migrate(db);
    }
    const port = Number(process.env.PORT || 3000);
    const host = process.env.HOST || (process.env.APP_MODE === 'cloud' ? '0.0.0.0' : '127.0.0.1');
    const server = createApp(db).listen(port, host, () => {
      const localUrl = `http://localhost:${port}`;

      console.log('\n========================================');
      console.log('       PRINT PORTAL IS RUNNING');
      console.log('========================================');
      console.log(`Frontend:  ${localUrl}/`);
      console.log(`API:       ${localUrl}/api`);
      console.log(`Health:    ${localUrl}/api/health`);
      console.log('========================================\n');
    });
    for (const signal of ['SIGTERM', 'SIGINT']) {
      process.once(signal, () =>
        server.close(async () => {
          await db.close();
          process.exit(0);
        }),
      );
    }
  } catch (e) {
    await db.close();
    throw e;
  }
}
if (require.main === module)
  start().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { start };
