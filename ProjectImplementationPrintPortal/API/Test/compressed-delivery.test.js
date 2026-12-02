/* Integration checks for in-memory HTTP compression; no precompressed files. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { brotliDecompressSync, gunzipSync } = require('node:zlib');
const { createApp } = require('../SRC/app');
const site = path.resolve(__dirname, '../../Frontend/Public');

function request(port, url, encoding) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path: url,
      headers: { 'Accept-Encoding': encoding } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode,
        headers: response.headers, body: Buffer.concat(chunks) }));
      response.on('error', reject);
    }).on('error', reject);
  });
}

test('Brotli and gzip are generated in RAM for HTML, modules and components, with plain fallback', async () => {
  const server = createApp({ query: async () => ({ rows: [] }) }).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const port = server.address().port;
    const assets = [
      ['/', 'index.html', 'text/html'],
      ['/requestSubmission.html', 'requestSubmission.html', 'text/html'],
      ['/Assets/JS/App.js?v=optimized-v4', 'Assets/JS/App.js', 'javascript'],
      ['/Assets/JS/api-config.js', 'Assets/JS/api-config.js', 'javascript'],
      ['/Assets/Components/Navigation.html', 'Assets/Components/Navigation.html', 'text/html'],
    ];
    for (const [url, relative, mime] of assets) {
      const uncompressed = fs.readFileSync(path.join(site, relative));
      for (const [accept, expected, decode] of [
        ['br, gzip', 'br', brotliDecompressSync],
        ['gzip', 'gzip', gunzipSync],
      ]) {
        const response = await request(port, url, accept);
        assert.equal(response.status, 200, url);
        assert.equal(response.headers['content-encoding'], expected, url);
        assert.match(response.headers['content-type'], new RegExp(mime), url);
        assert.match(response.headers.vary, /accept-encoding/i, url);
        assert.deepEqual(decode(response.body), uncompressed, url);
      }
      const plain = await request(port, url, 'identity');
      assert.equal(plain.status, 200, url);
      assert.equal(plain.headers['content-encoding'], undefined, url);
      assert.deepEqual(plain.body, uncompressed, url);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('environment-specific public-config.json stays fresh and is not precompressed', async () => {
  const server = createApp({ query: async () => ({ rows: [] }) }).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const response = await request(server.address().port, '/Assets/JSON/public-config.json', 'br, gzip');
    assert.equal(response.status, 200);
    assert.equal(response.headers['content-encoding'], undefined);
    assert.match(response.headers['cache-control'], /no-store/i);
    assert.deepEqual(JSON.parse(response.body.toString()), JSON.parse(fs.readFileSync(path.join(site, 'Assets/JSON/public-config.json'))));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('build creates no .br or .gz artifacts, and source scripts avoid eval', () => {
  const build = fs.readFileSync(path.resolve(__dirname, '../../../scripts/build-assets.cjs'), 'utf8');
  assert.doesNotMatch(build, /writeFileSync\([^\n]*\.br|writeFileSync\([^\n]*\.gz/);
  const assets = [
    'index.html', 'requestSubmission.html', 'Assets/CSS/Stylesheet.min.css',
    'Assets/JS/App.js', 'Assets/JS/api-config.js',
    'Assets/Components/Navigation.html', 'Assets/Components/Footer.html',
  ];
  for (const asset of assets) for (const suffix of ['.br', '.gz']) {
    assert.equal(fs.existsSync(path.join(site, asset + suffix)), false, `${asset}${suffix}`);
  }
  for (const file of ['Assets/JS/App.js', 'Assets/JS/api-config.js']) {
    const source = fs.readFileSync(path.join(site, file), 'utf8');
    assert.doesNotMatch(source, /\beval\s*\(|new\s+Function\s*\(/);
  }
});

test('CSP keeps executable scripts local and forbids eval without breaking static pages', async () => {
  const server = createApp({ query: async () => ({ rows: [] }) }).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const page = await request(server.address().port, '/index.html', 'br, gzip');
    const policy = page.headers['content-security-policy'];
    assert.match(policy, /script-src 'self'/);
    assert.match(policy, /connect-src 'self'/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.doesNotMatch(policy, /unsafe-eval|unsafe-inline/);
    assert.equal(page.headers['x-content-type-options'], 'nosniff');
    assert.equal(page.headers['x-frame-options'], 'DENY');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
