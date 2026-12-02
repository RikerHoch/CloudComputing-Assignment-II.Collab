/* HTTP API matches the lecturer's exact request/response contract. */
const express = require('express');
const path = require('node:path');
const fs = require('node:fs/promises');
const { brotliCompress, gzip, constants } = require('node:zlib');
const { promisify } = require('node:util');
const { randomUUID, createHash } = require('node:crypto');
const { InputError, validateCreate, validateCompletion, validateRequestId } = require('./validation');

function failure(res, status, code, message, details = []) {
  return res.status(status).json({ error: { code, message, details } });
}
function record(row) {
  return { id: row.id, description: row.description, quantity: row.quantity, status: row.status, createdAt: new Date(row.createdAt).toISOString() };
}
function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  // Self-hosted modules and data need no string evaluation or inline scripts.
  // A browser extension may still report its own blocked eval attempt; never
  // add unsafe-eval to silence such a warning.
  app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'", "script-src 'self'", "style-src 'self'",
      "img-src 'self' data:", "font-src 'self'", "connect-src 'self'",
      "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Browser HSTS applies on deployed HTTPS sites, not plain localhost HTTP.
    if (process.env.APP_MODE === 'cloud') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  const site = path.resolve(__dirname, '../../Frontend/Public');
  app.use((req, res, next) => {
    if (['POST', 'PATCH'].includes(req.method) && !req.is('application/json')) return failure(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json.');
    next();
  });
  app.use(express.json({ strict: false, limit: '10kb' }));
  // Dynamic responses should not be cached by browsers or intermediaries.
  app.use('/api', (_, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.get('/api/health', (_, res) => res.json({ status: 'ok' }));
  // Health proves the process responds; readiness also tests its database.
  app.get('/api/ready', async (_, res) => {
    try { await db.query('SELECT id FROM "PrintRequest" LIMIT 0'); res.json({ status: 'ready' }); }
    catch { failure(res, 503, 'DATABASE_UNAVAILABLE', 'Database is not ready.'); }
  });

  app.get('/api/requests', async (req, res, next) => {
    try {
      const result = await db.query('SELECT * FROM "PrintRequest" ORDER BY "createdAt" DESC, id ASC');
      res.json({ items: result.rows.map(record) });
    } catch (e) {
      next(e);
    }
  });
  app.post('/api/requests', async (req, res, next) => {
    try {
      const { description, quantity } = validateCreate(req.body);
      const result = await db.query(
        `INSERT INTO "PrintRequest"
        (id, description, quantity, status, "createdAt")
        VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [randomUUID(), description, quantity, 'Pending', new Date().toISOString()],
      );
      res.status(201).json(record(result.rows[0]));
    } catch (e) {
      next(e);
    }
  });
  app.patch('/api/requests/:id/status', async (req, res, next) => {
    try {
      const id = validateCompletion(req.body, req.params.id);
      const result = await db.query('UPDATE "PrintRequest" SET status = $1 WHERE id = $2 RETURNING *', ['Completed', id]);
      if (!result.rows.length) return failure(res, 404, 'NOT_FOUND', 'Request not found.');
      res.json(record(result.rows[0]));
    } catch (e) {
      next(e);
    }
  });

  // Delete the database row, not just the card displayed in the browser.
  app.delete('/api/requests/:id', async (req, res, next) => {
    try {
      const id = validateRequestId(req.params.id);
      const result = await db.query('DELETE FROM "PrintRequest" WHERE id = $1 RETURNING id', [id]);
      if (!result.rows.length) return failure(res, 404, 'NOT_FOUND', 'Request not found.');
      return res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // Compress requested static files on demand and keep the encoded bytes in RAM.
  // This keeps .br/.gz files out of source control and Azure/Pages ZIPs while
  // avoiding repeated CPU work for unchanged files on this server instance.
  // Cloudflare Pages applies its own compression to its static assets.
  const compressBr = promisify(brotliCompress);
  const compressGzip = promisify(gzip);
  const staticAssets = new Set([
    'index.html', 'requestSubmission.html',
    'Assets/CSS/Stylesheet.min.css',
    'Assets/JS/App.js', 'Assets/JS/api-config.js',
    'Assets/Components/Navigation.html', 'Assets/Components/Footer.html',
  ]);
  const encodedCache = new Map();
  app.get(/^\/(?:index\.html|requestSubmission\.html|Assets\/(?:CSS\/Stylesheet\.min\.css|JS\/(?:App|api-config)\.js|Components\/(?:Navigation|Footer)\.html))?$/, async (req, res, next) => {
    const relative = req.path === '/' ? 'index.html' : req.path.slice(1);
    if (!staticAssets.has(relative)) return next();
    res.vary('Accept-Encoding');
    const encoding = req.acceptsEncodings('br', 'gzip');
    if (encoding !== 'br' && encoding !== 'gzip') return next();

    const file = path.join(site, relative);
    try {
      const info = await fs.stat(file);
      let entry = encodedCache.get(relative);
      if (!entry || entry.mtimeMs !== info.mtimeMs || entry.size !== info.size) {
        entry = { mtimeMs: info.mtimeMs, size: info.size, source: fs.readFile(file), variants: new Map() };
        entry.source.catch(() => encodedCache.delete(relative));
        encodedCache.set(relative, entry);
      }
      if (!entry.variants.has(encoding)) {
        const pending = entry.source.then(bytes => encoding === 'br'
          ? compressBr(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
          : compressGzip(bytes, { level: 6 }));
        entry.variants.set(encoding, pending);
        pending.catch(() => entry.variants.delete(encoding));
      }
      const bytes = await entry.variants.get(encoding);
      const raw = await entry.source;
      const fingerprint = createHash('sha256').update(raw).digest('hex').slice(0, 12);
      // Cache a year only when the build's content hash matches this file.
      // Otherwise revalidate so an old HTML/JS version never stays stale.
      const immutable = req.query.v === fingerprint && !relative.endsWith('.html');
      res.type(path.extname(file));
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Cache-Control', immutable
        ? 'public, max-age=31536000, immutable' : 'no-cache, must-revalidate');
      return res.send(bytes);
    } catch (error) {
      if (error.code === 'ENOENT') return next();
      return next(error);
    }
  });

  // Azure App Service serves the static frontend from the same host and port.
  app.use(
    express.static(site, {
      setHeaders(res, file) {
        if (file.endsWith('public-config.json')) res.setHeader('Cache-Control', 'no-store');
        else if (/\.(html|css|js)$/i.test(file)) res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      },
    }),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof InputError) return failure(res, 422, 'VALIDATION_ERROR', 'Check the request values.', err.details);
    if (err.type === 'entity.parse.failed') return failure(res, 400, 'BAD_JSON', 'Invalid JSON.');
    if (err.type === 'entity.too.large') return failure(res, 413, 'BODY_TOO_LARGE', 'JSON body too large.');
    console.error('API error:', err.message);
    return failure(res, 500, 'INTERNAL_ERROR', 'The database operation failed.');
  });
  app.use('/api', (_, res) => failure(res, 404, 'NOT_FOUND', 'API route not found.'));
  return app;
}
module.exports = { createApp };
