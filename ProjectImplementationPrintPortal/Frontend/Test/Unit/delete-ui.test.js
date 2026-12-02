/* Test the real frontend API helper without requiring a live cloud provider. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const clientModule = import('../../Public/Assets/JS/api-config.js');
async function makeClient(fetchStub) {
  const { makeApiClient } = await clientModule;
  return makeApiClient(() => 'https://example.test', fetchStub);
}

test('frontend DELETE handles HTTP 204 without JSON or Content-Type', async () => {
  const api = await makeClient(async (url, options) => {
    assert.equal(url, 'https://example.test/api/requests/test-id');
    assert.equal(options.method, 'DELETE');
    return {
      status: 204, ok: true,
      headers: { get: () => null },
      json: () => { throw new Error('204 must not be parsed as JSON'); },
    };
  });
  assert.equal(await api('/requests/test-id', {method: 'DELETE'}), null);
});

test('frontend keeps JSON errors for unsuccessful deletion', async () => {
  const api = await makeClient(async () => ({
    status: 404, ok: false,
    headers: { get: () => 'application/json; charset=utf-8' },
    json: async () => ({error: {code: 'NOT_FOUND', message: 'Request not found.'}}),
  }));
  await assert.rejects(api('/requests/test-id', {method: 'DELETE'}), /Request not found/);
});

test('frontend preserves caller headers, abort signal and JSON content type', async () => {
  const signal = AbortSignal.timeout(5000);
  const api = await makeClient(async (url, options) => {
    assert.equal(url, 'https://example.test/api/requests');
    assert.equal(options.headers.get('Authorization'), 'Bearer synthetic');
    assert.equal(options.headers.get('Content-Type'), 'application/json');
    assert.equal(options.signal, signal);
    return { status: 201, ok: true, headers: { get: () => 'application/json' },
      json: async () => ({ ok: true }) };
  });
  assert.deepEqual(await api('/requests', {method: 'POST', body: '{}',
    headers: {Authorization: 'Bearer synthetic'}, signal}), {ok: true});
});
