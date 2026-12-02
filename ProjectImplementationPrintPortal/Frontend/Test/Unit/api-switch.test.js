/* Verify the lecturer API contract is bound to the current host. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const apiPromise = import('../../Public/Assets/JS/api-config.js');
const map = {
  cloudflareSite: 'https://cloudcomputing-printportal.pages.dev',
  cloudflareApi: 'https://printportal-worker.rikerhoch.workers.dev',
  azureSite: 'https://printportal-dev-nz.azurewebsites.net',
  deploymentMode: 'auto',
};
const setConfig = async (overrides = {}) => {
  const api = await apiPromise;
  await api.loadPublicConfig(async () => ({ ok: true, json: async () => ({ ...map, ...overrides }) }));
  return api;
};
test('localhost always uses its own Express API, regardless of public cloud settings', async () => {
  const api = await setConfig({ deploymentMode: 'azure' });
  assert.equal(api.defaultApiMode('localhost'), 'local');
  assert.equal(api.apiOriginFor('cloud', 'http://localhost:3000'), 'http://localhost:3000');
  assert.equal(api.apiOriginFor('local', 'http://localhost:5173'), 'http://localhost:3000');
});
test('real Cloudflare and Azure hosts own the correct API; Azure never calls Worker', async () => {
  const api = await setConfig();
  assert.equal(api.defaultApiMode('cloudcomputing-printportal.pages.dev'), 'cloud');
  assert.equal(api.apiOriginFor('azure', map.cloudflareSite), map.cloudflareApi);
  assert.equal(api.defaultApiMode('printportal-dev-nz.azurewebsites.net'), 'azure');
  assert.equal(api.apiOriginFor('cloud', map.azureSite), map.azureSite);
  assert.equal(api.apiOriginFor('azure', 'https://preview-slot.azurewebsites.net'), 'https://preview-slot.azurewebsites.net');
});
test('provider change opens its own website and never transfers request IDs', async () => {
  const api = await setConfig();
  assert.equal(api.navigationTarget('azure', `${map.cloudflareSite}/index.html?view=all&status=Completed&id=42`),
    `${map.azureSite}/index.html?view=all&status=Completed`);
  assert.equal(api.navigationTarget('cloud', `${map.azureSite}/requestSubmission.html`), `${map.cloudflareSite}/requestSubmission.html`);
  assert.equal(api.navigationTarget('local', `${map.azureSite}/index.html`), '');
});
test('only the three supported providers are available', async () => {
  const api = await setConfig();
  assert.deepEqual(Object.keys(api.API_LABELS), ['local', 'cloud', 'azure']);
  assert.equal(api.canUseMode('azure-class', 'localhost'), false);
  assert.equal(api.navigationTarget('azure-class', map.cloudflareSite), '');
});
test('previews and explicitly selected custom hosts never silently select a cloud', async () => {
  const api = await setConfig();
  assert.equal(api.defaultApiMode('preview.cloudcomputing-printportal.pages.dev'), 'cloud');
  assert.equal(api.defaultApiMode('preview.azurewebsites.net'), 'azure');
  assert.equal(api.defaultApiMode('custom.example.org'), '');
  await setConfig({ deploymentMode: 'azure' });
  assert.equal(api.defaultApiMode('custom.example.org'), 'azure');
});
test('invalid URLs and failed public config do not leak credentials or route to guessed API', async () => {
  const api = await setConfig({ cloudflareApi: 'https://username:password@worker.example.net', azureSite: 'javascript:alert(1)' });
  assert.equal(api.apiOriginFor('cloud'), '');
  assert.equal(api.canUseMode('azure', 'localhost'), false);
  await api.loadPublicConfig(async () => { throw new Error('offline'); });
  assert.equal(api.apiOriginFor('cloud'), '');
  assert.equal(api.defaultApiMode('localhost'), 'local');
});
test('public config generator rejects old fourth provider and unsafe URLs', () => {
  const { generate } = require('../../../../scripts/generate-public-config.cjs');
  assert.deepEqual(generate(map), map);
  assert.throws(() => generate(map, {}, { PUBLIC_DEPLOYMENT_MODE: 'azure-class' }), /Invalid PUBLIC_DEPLOYMENT_MODE/);
  assert.throws(() => generate(map, {}, { PUBLIC_AZURE_SITE_URL: 'https://example.com/path' }), /HTTPS origin/);
});
test('API helper preserves request headers, timeout signal and lecturer JSON contract', async () => {
  const api = await setConfig();
  const signal = new AbortController().signal;
  let captured;
  const get = api.makeApiClient(() => 'http://localhost:3000', async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ items: [] }), {status: 200, headers: {'content-type':'application/json'}});
  });
  assert.deepEqual(await get('/requests', { headers: {'X-Demo':'yes'}, signal }), { items: [] });
  assert.equal(captured.url, 'http://localhost:3000/api/requests');
  assert.equal(captured.options.headers.get('X-Demo'), 'yes');
  assert.equal(captured.options.signal, signal);
});
test('API helper explains missing staff sign-in rather than calling HTML an API error', async () => {
  const api = await setConfig();
  const unauthorised = api.makeApiClient(() => map.azureSite, async () => new Response('Please login', { status: 401 }));
  await assert.rejects(unauthorised('/requests'), /Sign in with an approved staff account/);
  const denied = api.makeApiClient(() => map.azureSite, async () => new Response('Forbidden', { status: 403 }));
  await assert.rejects(denied('/requests'), /Access denied/);
  const redirect = api.makeApiClient(() => map.azureSite, async () => {
    const r = new Response('login', {status:200});
    Object.defineProperty(r, 'redirected', {value:true});
    return r;
  });
  await assert.rejects(redirect('/requests'), /Sign in with an approved staff account/);
});

test('custom Azure domain keeps same-origin API when deploymentMode is azure', async () => {
  const api = await setConfig({ deploymentMode: 'azure' });
  assert.equal(api.apiOriginFor('azure', 'https://printing.example.org'), 'https://printing.example.org');
});
