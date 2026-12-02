/* Isolated Worker contract test: TypeScript -> JS + SQLite-backed D1 mock. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync, writeFileSync, mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { DatabaseSync } = require('node:sqlite');

const source = readFileSync(join(__dirname, '../src/index.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022 } }).outputText;
// Load transpiled test code as a normal Node module, not via new Function/eval.
const temp = mkdtempSync(join(tmpdir(), 'printportal-worker-test-'));
const generatedModule = join(temp, 'worker.cjs');
let worker;
try {
  writeFileSync(generatedModule, js);
  worker = require(generatedModule).default;
} finally {
  rmSync(temp, { recursive: true, force: true });
}

function createDb() {
  const db = new DatabaseSync(':memory:');
  const schema = readFileSync(join(__dirname, '../schema.sql'), 'utf8');
  db.exec(schema);
  return {
    close: () => db.close(),
    prepare(sql) {
      let params = [];
      const statement = db.prepare(sql);
      return {
        bind(...values) { params = values; return this; },
        async first() { return statement.get(...params) || null; },
        async all() { return { results: statement.all(...params) }; },
        async run() { return statement.run(...params); },
      };
    },
  };
}
const origin = 'https://example.test';
const allowed = 'https://cloudcomputing-printportal.pages.dev';
function call(env, path, method = 'GET', body, headers = {}) {
  return worker.fetch(new Request(`${origin}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
}

test('Worker and lecturer contract: create, list, complete, persist in D1', async () => {
  const env = { DB: createDb() };
  try {
    assert.deepEqual(await (await call(env, '/api/health')).json(), { status: 'ok' });
    assert.deepEqual(await (await call(env, '/api/requests')).json(), { items: [] });
    const create = await call(env, '/api/requests', 'POST', {description: 'Wellington event flyers', quantity: 75});
    assert.equal(create.status, 201);
    const item = await create.json();
    assert.deepEqual(Object.keys(item).sort(), ['id', 'description', 'quantity', 'status', 'createdAt'].sort());
    assert.equal(item.status, 'Pending');
    const listed = await (await call(env, '/api/requests')).json();
    assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0].id, item.id);
    const done = await call(env, `/api/requests/${item.id}/status`, 'PATCH', {status:'Completed'});
    assert.equal(done.status, 200);
    assert.equal((await done.json()).status, 'Completed');
    assert.equal((await (await call(env, '/api/requests')).json()).items[0].status, 'Completed');
  } finally { env.DB.close(); }
});
test('Worker DELETE removes Pending and Completed records from D1, not only the UI', async () => {
  const env = { DB: createDb() };
  try {
    const a = await (await call(env, '/api/requests', 'POST', {description:'One', quantity:5})).json();
    const b = await (await call(env, '/api/requests', 'POST', {description:'Two', quantity:6})).json();
    assert.equal((await call(env, `/api/requests/${a.id}/status`, 'PATCH', {status:'Completed'})).status, 200);
    const deletion = await call(env, `/api/requests/${a.id}`, 'DELETE');
    assert.equal(deletion.status, 204);
    assert.equal(await deletion.text(), '');
    assert.deepEqual((await (await call(env, '/api/requests')).json()).items.map(row => row.id), [b.id]);
    assert.equal((await call(env, `/api/requests/${a.id}`, 'DELETE')).status, 404);
    assert.equal((await call(env, '/api/requests/not-a-uuid', 'DELETE')).status, 422);
    assert.equal((await call(env, `/api/requests/${b.id}`, 'DELETE')).status, 204);
    assert.deepEqual((await (await call(env, '/api/requests')).json()).items, []);
  } finally { env.DB.close(); }
});
test('Worker rejects extra priority, invalid quantities and invalid transitions', async () => {
  const env = { DB: createDb() };
  try {
    for (const invalid of [{description:'x',quantity:1,priority:'High'},
      {description:'  ',quantity:2},{description:'ok',quantity:1.5},{description:'ok',quantity:'10'}]) {
      const r = await call(env, '/api/requests', 'POST', invalid);
      assert.equal(r.status, 422);
    }
    const r = await call(env, '/api/requests', 'POST', {description:'Valid item',quantity:2});
    const {id} = await r.json();
    assert.equal((await call(env, `/api/requests/${id}/status`, 'PATCH', {status:'Pending'})).status, 422);
  } finally { env.DB.close(); }
});
test('Worker preflight permits Cloudflare Pages; rejects untrusted origins', async () => {
  const env = { DB: createDb() };
  try {
    const allow = await call(env, '/api/requests', 'OPTIONS', undefined, {Origin:allowed});
    assert.equal(allow.status, 204);
    assert.equal(allow.headers.get('Access-Control-Allow-Origin'), allowed);
    assert.match(allow.headers.get('Access-Control-Allow-Methods'), /DELETE/);
    const deny = await call(env, '/api/requests', 'OPTIONS', undefined, {Origin:'https://evil.example'});
    assert.equal(deny.status, 403);
  } finally { env.DB.close(); }
});

test('Worker denies cross-origin mutations and has no-store API responses', async () => {
  const env = { DB: createDb() };
  try {
    const blocked = await call(env, '/api/requests', 'POST', {description: 'Blocked', quantity: 1},
      {Origin: 'https://unapproved.example'});
    assert.equal(blocked.status, 403);
    assert.equal((await (await call(env, '/api/requests')).json()).items.length, 0);
    const allowedPost = await call(env, '/api/requests', 'POST', {description: 'Allowed', quantity: 1},
      {Origin: allowed});
    assert.equal(allowedPost.status, 201);
    assert.equal(allowedPost.headers.get('Access-Control-Allow-Origin'), allowed);
    assert.equal(allowedPost.headers.get('Cache-Control'), 'no-store');
    const item = await allowedPost.json();
    assert.equal((await call(env, `/api/requests/${item.id}`, 'DELETE', undefined,
      {Origin: 'https://unapproved.example'})).status, 403);
    assert.equal((await (await call(env, '/api/requests')).json()).items.length, 1);
    assert.equal((await call(env, `/api/requests/${item.id}`, 'DELETE', undefined,
      {Origin: allowed})).status, 204);
  } finally { env.DB.close(); }
});

test('Worker readiness checks D1 instead of reporting success unconditionally', async () => {
  const db = createDb();
  try {
    assert.deepEqual(await (await call({DB:db}, '/api/ready')).json(), {status:'ready'});
    const unavailable = await call({DB:{prepare(){throw new Error('D1 unavailable')}}}, '/api/ready');
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error.code, 'DATABASE_UNAVAILABLE');
  } finally { db.close(); }
});

test('Worker readiness detects a missing PrintRequestSimple table', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const env = { DB: { prepare(sql) { return { first: async () => db.prepare(sql).get() }; } } };
    const response = await call(env, '/api/ready');
    assert.equal(response.status, 503);
  } finally { db.close(); }
});
