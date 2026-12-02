/* Local-only launcher. Production npm start MUST set APP_MODE=cloud explicitly. */
process.env.APP_MODE = 'local';
process.env.NODE_ENV = 'development';
process.env.HOST = '127.0.0.1';
require('../ProjectImplementationPrintPortal/API/server').start().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
