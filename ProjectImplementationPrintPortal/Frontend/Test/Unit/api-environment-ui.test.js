/* Three visible environments: Local, Cloudflare, Azure. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../Public');
const nav = fs.readFileSync(path.join(root, 'Assets/Components/Navigation.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'Assets/JS/App.js'), 'utf8');
test('selector keeps the three supported providers, names and icons', () => {
  const select = nav.match(/<select id="api-environment-select"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select);
  const options = [...select[1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)];
  assert.deepEqual(options.map(x => x[1]), ['local','cloud','azure']);
  assert.match(options[0][2], /💻.*Local Express/);
  assert.match(options[1][2], /☁️.*Cloudflare Worker/);
  assert.match(options[2][2], /🔷.*Azure App Service/);
});
test('Removed credits feature and unused class provider are not loaded', () => {
  assert.doesNotMatch(app, /overlay\.js|showAbout|azure-class/);
  assert.doesNotMatch(nav, /About &amp; credits|about-button|mobile-about-button/);
  assert.match(app, /dropdown\.value = provider/);
});
