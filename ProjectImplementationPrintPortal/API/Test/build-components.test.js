/* Regression tests for reusable components, stable builds and safe HTTP caching. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createApp } = require('../SRC/app');

const publicDir = path.resolve(__dirname, '../../Frontend/Public');
const read = name => fs.readFileSync(path.join(publicDir, name), 'utf8');
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 12);

test('build inlines shared navigation and footer on both pages with no duplicate markers', () => {
  const nav = read('Assets/Components/Navigation.html').trim();
  const footer = read('Assets/Components/Footer.html').trim();
  for (const filename of ['index.html', 'requestSubmission.html']) {
    const page = read(filename);
    assert.equal(page.split('<!-- PRINTPORTAL_NAV_START -->').length, 2);
    assert.equal(page.split('<!-- PRINTPORTAL_FOOTER_START -->').length, 2);
    assert.ok(page.includes(nav), `${filename}: navigation built from its source component`);
    assert.ok(page.includes(footer), `${filename}: footer built from its source component`);
    assert.equal((page.match(/id="api-environment-select"/g) || []).length, 1);
  }
  assert.doesNotMatch(read('Assets/JS/App.js'), /insertFragment\(|layoutReady/);
});

test('both pages use content-fingerprinted scripts and styles', () => {
  const cssHash = hash(read('Assets/CSS/Stylesheet.min.css'));
  const jsHash = hash(read('Assets/JS/App.js'));
  for (const filename of ['index.html', 'requestSubmission.html']) {
    const page = read(filename);
    assert.match(page, new RegExp(`Stylesheet\\.min\\.css\\?v=${cssHash}`));
    assert.match(page, new RegExp(`App\\.js\\?v=${jsHash}`));
  }
});

test('Express caches only matching hashes, revalidates stale versions, never caches API data', async () => {
  const server = createApp({ query: async () => ({ rows: [] }) }).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const cssHash = hash(read('Assets/CSS/Stylesheet.min.css'));
    for (const [url, cache] of [
      [`/Assets/CSS/Stylesheet.min.css?v=${cssHash}`, 'immutable'],
      ['/Assets/CSS/Stylesheet.min.css?v=stale', 'no-cache'],
      ['/index.html', 'no-cache'],
      ['/api/requests', 'no-store'],
    ]) {
      const response = await fetch(origin + url, { headers: { 'Accept-Encoding': 'br' } });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('Cache-Control'), new RegExp(cache), url);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('browser scripts and test helpers do not use eval or new Function', () => {
  for (const file of [
    'Assets/JS/App.js', 'Assets/JS/api-config.js',
  ]) {
    assert.doesNotMatch(read(file), /\beval\s*\(|new\s+Function\s*\(/);
  }
  const uiTest = fs.readFileSync(path.resolve(__dirname, '../../Frontend/Test/Unit/delete-ui.test.js'), 'utf8');
  assert.doesNotMatch(uiTest, /new\s+Function\s*\(/);
});
