/* Optimised CSS delivery has the correct content and never breaks plain clients. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { brotliDecompressSync } = require('node:zlib');
const { createApp } = require('../SRC/app');

const cssFolder = path.resolve(__dirname, '../../Frontend/Public/Assets/CSS');
const source = fs.readFileSync(path.join(cssFolder, 'Stylesheet.css'));
const compact = fs.readFileSync(path.join(cssFolder, 'Stylesheet.min.css'));

function get(port, acceptEncoding) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port,
      path: '/Assets/CSS/Stylesheet.min.css', headers: { 'Accept-Encoding': acceptEncoding } }, res => {
      const parts = [];
      res.on('data', chunk => parts.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers,
        body: Buffer.concat(parts) }));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

test('optimized CSS stays much smaller than the readable source', () => {
  assert.ok(compact.length < source.length, 'minified CSS should be smaller');
  assert.ok(compact.length < 30000, 'legacy dashboard styles should not return');
  assert.match(compact.toString(), /simple-request-card/);
  assert.match(compact.toString(), /u-cluster/);
});

test('Express sends valid Brotli CSS, with identity fallback', async () => {
  const db = { query: async () => ({ rows: [] }) };
  const server = createApp(db).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const port = server.address().port;
    const br = await get(port, 'br, gzip');
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.match(br.headers['content-type'], /^text\/css/);
    assert.match(br.headers.vary, /Accept-Encoding/i);
    assert.deepEqual(brotliDecompressSync(br.body), compact);
    assert.ok(br.body.length < compact.length / 2, 'Brotli payload should be smaller');

    const plain = await get(port, 'identity');
    assert.equal(plain.status, 200);
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.match(plain.headers['content-type'], /^text\/css/);
    assert.deepEqual(plain.body, compact);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
