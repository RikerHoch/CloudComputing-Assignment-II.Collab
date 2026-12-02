/* Cloudflare Worker: same JSON API as the lecturer's Express application. */
interface Env { DB: D1Database; }
type Row = { id: string; description: string; quantity: number;
  status: 'Pending' | 'Completed'; createdAt: string; };
const ORIGINS = new Set([
  'https://cloudcomputing-printportal.pages.dev',
  'http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:5173', 'http://127.0.0.1:5173'
]);
function headersFor(request: Request): Headers {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
  const origin = request.headers.get('Origin');
  if (origin && ORIGINS.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return headers;
}
function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: headersFor(req) });
}
function fail(req: Request, code: string, message: string, status: number,
  details: {field: string; message: string}[] = []): Response {
  return json(req, { error: { code, message, details } }, status);
}
function badField(req: Request, field: string, message: string): Response {
  return fail(req, 'VALIDATION_ERROR', 'Check the request values.', 422, [{field, message}]);
}
function exact(body: unknown, fields: string[]): body is Record<string, unknown> {
  return !!body && typeof body === 'object' && !Array.isArray(body) &&
    Object.keys(body).every(k => fields.includes(k));
}
async function readBody(request: Request): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || ''))
    throw {status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Use application/json.'};
  if (Number(request.headers.get('Content-Length') || 0) > 10240)
    throw {status: 413, code: 'BODY_TOO_LARGE', message: 'Request body too large.'};
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 10240)
    throw {status: 413, code: 'BODY_TOO_LARGE', message: 'Request body too large.'};
  try { return JSON.parse(raw); }
  catch { throw {status: 400, code: 'BAD_JSON', message: 'Invalid JSON.'}; }
}
async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const route = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') {
    const origin = req.headers.get('Origin');
    if (origin && !ORIGINS.has(origin)) return fail(req, 'FORBIDDEN_ORIGIN', 'Origin not allowed.', 403);
    return new Response(null, { status: 204, headers: headersFor(req) });
  }
  // Prevent cross-origin browser mutations from unapproved sites. This is not
  // user authentication: the public demo must still use synthetic data only.
  if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.get('Origin');
    if (origin && !ORIGINS.has(origin)) return fail(req, 'FORBIDDEN_ORIGIN', 'Origin not allowed.', 403);
  }
  if (route === '/api/health' && req.method === 'GET') return json(req, {status: 'ok'});
  if (route === '/api/ready' && req.method === 'GET') {
    try { await env.DB.prepare('SELECT id FROM PrintRequestSimple LIMIT 0').first(); return json(req, {status: 'ready'}); }
    catch { return fail(req, 'DATABASE_UNAVAILABLE', 'Database is not ready.', 503); }
  }
  if (route === '/api/requests' && req.method === 'GET') {
    const results = await env.DB.prepare('SELECT id, description, quantity, status, createdAt FROM PrintRequestSimple ORDER BY createdAt DESC, id ASC').all<Row>();
    return json(req, { items: results.results || [] });
  }
  if (route === '/api/requests' && req.method === 'POST') {
    const body = await readBody(req);
    if (!exact(body, ['description', 'quantity'])) return badField(req, 'body', 'Use only description and quantity.');
    if (typeof body.description !== 'string') return badField(req, 'description', 'Description must be text.');
    const description = body.description.trim();
    if (!description || [...description].length > 200) return badField(req, 'description', 'Use 1–200 characters.');
    if (typeof body.quantity !== 'number' || !Number.isSafeInteger(body.quantity) ||
      body.quantity < 1 || body.quantity > 2147483647)
      return badField(req, 'quantity', 'Use a positive whole number.');
    const row: Row = {id: crypto.randomUUID(), description, quantity: body.quantity,
      status: 'Pending', createdAt: new Date().toISOString()};
    await env.DB.prepare('INSERT INTO PrintRequestSimple (id, description, quantity, status, createdAt) VALUES (?, ?, ?, ?, ?)')
      .bind(row.id, row.description, row.quantity, row.status, row.createdAt).run();
    return json(req, row, 201);
  }
  const match = route.match(/^\/api\/requests\/([^/]+)\/status$/);
  if (match && req.method === 'PATCH') {
    const body = await readBody(req);
    if (!exact(body, ['status']) || body.status !== 'Completed')
      return badField(req, 'status', 'Use Completed.');
    const id = match[1];
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
      return badField(req, 'id', 'Use a valid UUID.');
    const row = await env.DB.prepare('UPDATE PrintRequestSimple SET status = ? WHERE id = ? RETURNING id, description, quantity, status, createdAt')
      .bind('Completed', id.toLowerCase()).first<Row>();
    if (!row) return fail(req, 'NOT_FOUND', 'Request not found.', 404);
    return json(req, row);
  }
  // The same permanent DELETE route as Express; D1 actually removes the row.
  const deleteMatch = route.match(/^\/api\/requests\/([^/]+)$/);
  if (deleteMatch && req.method === 'DELETE') {
    const id = deleteMatch[1];
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
      return badField(req, 'id', 'Use a valid UUID.');
    const deleted = await env.DB.prepare('DELETE FROM PrintRequestSimple WHERE id = ? RETURNING id')
      .bind(id.toLowerCase()).first<{id: string}>();
    if (!deleted) return fail(req, 'NOT_FOUND', 'Request not found.', 404);
    return new Response(null, { status: 204, headers: headersFor(req) });
  }
  return fail(req, 'NOT_FOUND', 'API route not found.', 404);
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try { return await handle(req, env); }
    catch (e: unknown) {
      if (e && typeof e === 'object' && 'status' in e && 'code' in e) {
        const error = e as {status: number; code: string; message: string};
        return fail(req, error.code, error.message, error.status);
      }
      console.error('Cloudflare Worker database error:', e);
      return fail(req, 'INTERNAL_ERROR', 'The database operation failed.', 500);
    }
  }
};
