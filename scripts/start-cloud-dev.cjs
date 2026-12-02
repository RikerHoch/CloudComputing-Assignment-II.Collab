/* Explicit opt-in: use Azure CLI to test Azure PostgreSQL from this PC only. */
if (process.env.WEBSITE_SITE_NAME || process.env.WEBSITE_INSTANCE_ID || process.env.WEBSITE_HOSTNAME) {
  throw new Error('Cloud developer launcher must never run inside Azure App Service.');
}
process.env.APP_MODE = 'cloud';
process.env.NODE_ENV = 'development';
process.env.HOST = '127.0.0.1';
process.env.DEV_DB_AUTH = 'azure-cli';
require('../ProjectImplementationPrintPortal/API/server').start().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
