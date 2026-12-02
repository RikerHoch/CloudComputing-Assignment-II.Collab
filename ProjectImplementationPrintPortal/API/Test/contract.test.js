/* Contract integration tests use a fresh SQLite DB for each test. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { openDatabase, shouldUseAzureCli } = require('../SRC/database');
const { migrate } = require('../SRC/migrations');
const { createApp } = require('../SRC/app');
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'printportal-contract-'));
  const env = { APP_MODE: 'local', SQLITE_PATH: join(dir, 'requests.db') };
  let db = await openDatabase({ env });
  await migrate(db);
  let server;
  const listen = async () => {
    server = createApp(db).listen(0, '127.0.0.1');
    await once(server, 'listening');
    return `http://127.0.0.1:${server.address().port}`;
  };
  let url = await listen();
  const stop = () => new Promise(resolve => server.close(resolve));
  t.after(async () => { await stop(); await db.close(); rmSync(dir, {recursive:true,force:true}); });
  return {
    url: () => url,
    async call(path, body, method = 'GET', raw = false) {
      const response = await fetch(`${url}/api/requests${path}`, {
        method, headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body)
      });
      return { status: response.status, body: response.status === 204 ? null : await response.json() };
    },
    async reopen() { await stop(); await db.close();
      db = await openDatabase({ env });
      assert.equal((await migrate(db)).applied, false); url = await listen(); }
  };
}
const valid = { description: 'Wellington library posters', quantity: 50 };
test('lecturer contract: list, create, complete, list', async t => {
  const f = await fixture(t);
  assert.deepEqual((await f.call('')).body, { items: [] });
  const response = await f.call('', valid, 'POST');
  assert.equal(response.status, 201);
  const item = response.body;
  assert.deepEqual(Object.keys(item).sort(), ['id','description','quantity','status','createdAt'].sort());
  assert.equal(item.status, 'Pending');
  assert.equal(item.quantity, 50);
  assert.match(item.id, /^[\da-f-]{36}$/);
  const patch = await f.call(`/${item.id}/status`, {status: 'Completed'}, 'PATCH');
  assert.equal(patch.status, 200);
  assert.equal(patch.body.status, 'Completed');
  assert.equal((await f.call(`/${item.id}/status`, {status: 'Completed'}, 'PATCH')).status, 200);
  assert.equal((await f.call('')).body.items.length, 1);
  await f.reopen();
  assert.equal((await f.call('')).body.items[0].status, 'Completed');
});
test('DELETE permanently removes only the selected request, including after restart', async t => {
  const f = await fixture(t);
  const first = (await f.call('', valid, 'POST')).body;
  const second = (await f.call('', {description:'Another request',quantity:8}, 'POST')).body;
  const done = await f.call(`/${first.id}`, undefined, 'DELETE');
  assert.equal(done.status, 204);
  assert.equal(done.body, null);
  assert.deepEqual((await f.call('')).body.items.map(row => row.id), [second.id]);
  assert.equal((await f.call(`/${first.id}`, undefined, 'DELETE')).status, 404);
  assert.equal((await f.call('/not-a-uuid', undefined, 'DELETE')).status, 422);
  await f.reopen();
  assert.deepEqual((await f.call('')).body.items.map(row => row.id), [second.id]);
});
test('DELETE also removes Completed requests', async t => {
  const f = await fixture(t);
  const item = (await f.call('', valid, 'POST')).body;
  assert.equal((await f.call(`/${item.id}/status`, {status:'Completed'}, 'PATCH')).status, 200);
  assert.equal((await f.call(`/${item.id}`, undefined, 'DELETE')).status, 204);
  assert.deepEqual((await f.call('')).body.items, []);
});
test('rejects priority, campaign fields and extra fields', async t => {
  const f = await fixture(t);
  for (const key of ['priority', 'campaignReference', 'status', 'id']) {
    const result = await f.call('', {...valid, [key]: 'extra'}, 'POST');
    assert.equal(result.status, 422);
  }
  assert.deepEqual((await f.call('')).body.items, []);
});
test('rejects invalid descriptions and quantities', async t => {
  const f = await fixture(t);
  for (const description of ['', '   ', 'x'.repeat(201), 44])
    assert.equal((await f.call('', {...valid, description}, 'POST')).status, 422);
  for (const quantity of [0, -1, 1.5, '50', null, 2147483648])
    assert.equal((await f.call('', {...valid, quantity}, 'POST')).status, 422);
  assert.equal((await f.call('')).body.items.length, 0);
});
test('invalid completion does not alter data', async t => {
  const f = await fixture(t);
  const item = (await f.call('', valid, 'POST')).body;
  for (const update of [{status: 'Pending'}, {status: 'completed'}, {}, {status:'Completed', priority:'High'}])
    assert.equal((await f.call(`/${item.id}/status`, update, 'PATCH')).status, 422);
  assert.equal((await f.call('/bad-id/status', {status:'Completed'}, 'PATCH')).status, 422);
  assert.equal((await f.call(`/${randomUUID()}/status`, {status:'Completed'}, 'PATCH')).status, 404);
  assert.equal((await f.call('')).body.items[0].status, 'Pending');
});
test('malformed JSON, wrong content type and status endpoints', async t => {
  const f = await fixture(t);
  assert.equal((await f.call('', '{', 'POST', true)).status, 400);
  const media = await fetch(`${f.url()}/api/requests`, {method:'POST',body:'bad'});
  assert.equal(media.status, 415);
  const health = await fetch(`${f.url()}/api/health`);
  assert.deepEqual(await health.json(), {status: 'ok'});
});
test('server also serves the matching frontend pages', async t => {
  const f = await fixture(t);
  for (const page of ['/index.html', '/requestSubmission.html', '/Assets/JS/App.js', '/Assets/Components/Navigation.html']) {
    const r = await fetch(f.url()+page);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /html|javascript/);
  }
});
test('cloud DB refuses to run without required config', async () => {
  await assert.rejects(openDatabase({env:{APP_MODE:'cloud'}}), /Missing PGHOST/);
});

test('readiness reports database availability separately from basic health', async () => {
  const ready = createApp({ query: async () => ({rows:[{'1':1}]}) }).listen(0, '127.0.0.1');
  const down = createApp({ query: async () => { throw new Error('simulated DB outage'); } }).listen(0, '127.0.0.1');
  try {
    await Promise.all([once(ready, 'listening'), once(down, 'listening')]);
    const uri = server => `http://127.0.0.1:${server.address().port}`;
    assert.deepEqual(await (await fetch(uri(ready) + '/api/ready')).json(), {status:'ready'});
    const unavailable = await fetch(uri(down) + '/api/ready');
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error.code, 'DATABASE_UNAVAILABLE');
    assert.deepEqual(await (await fetch(uri(down) + '/api/health')).json(), {status:'ok'});
  } finally {
    await Promise.all([ready, down].map(s => new Promise(resolve => s.close(resolve))));
  }
});


test('cloud configuration fails closed and cannot silently create SQLite on Azure', async () => {
  await assert.rejects(openDatabase({ env: {} }), /Set APP_MODE explicitly/);
  await assert.rejects(openDatabase({ env: { APP_MODE: 'bogus' } }), /Set APP_MODE explicitly/);
  await assert.rejects(openDatabase({ env: { APP_MODE: 'local', WEBSITE_SITE_NAME: 'site' } }), /APP_MODE=cloud/);
});
test('lecturer developer Azure CLI login is permitted only on a local development host', () => {
  const dev = { NODE_ENV: 'development', HOST: '127.0.0.1', DEV_DB_AUTH: 'azure-cli' };
  assert.equal(shouldUseAzureCli(dev, false), true);
  assert.equal(shouldUseAzureCli({}, false), false);
  assert.equal(shouldUseAzureCli({ MIGRATION_AUTH: 'azure-cli' }, true), true);
  assert.throws(() => shouldUseAzureCli({ ...dev, NODE_ENV: 'production' }), /restricted to local development/);
  assert.throws(() => shouldUseAzureCli({ ...dev, WEBSITE_SITE_NAME: 'live-app' }), /restricted to local development/);
  assert.throws(() => shouldUseAzureCli({ ...dev, HOST: '0.0.0.0' }), /restricted to local development/);
});
test('ready checks PrintRequest table existence, not just SELECT 1', async () => {
  let query = '';
  const online = createApp({ query: async sql => { query = sql; return { rows: [] }; } }).listen(0,'127.0.0.1');
  const missingSchema = createApp({query: async () => { throw new Error('no such table: PrintRequest'); }}).listen(0,'127.0.0.1');
  try {
    await Promise.all([once(online,'listening'), once(missingSchema,'listening')]);
    const addr = s => `http://127.0.0.1:${s.address().port}`;
    assert.equal((await fetch(addr(online) + '/api/ready')).status, 200);
    assert.match(query, /FROM "PrintRequest"/);
    assert.equal((await fetch(addr(missingSchema) + '/api/ready')).status, 503);
  } finally {
    await Promise.all([online,missingSchema].map(s => new Promise(ok => s.close(ok))));
  }
});
