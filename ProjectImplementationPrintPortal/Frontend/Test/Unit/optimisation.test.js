/* Keep safe DOM updates, shared styles and the production asset reference. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const publicFolder = path.resolve(__dirname, '../../Public');
const read = relative => readFileSync(path.join(publicFolder, relative), 'utf8');
const app = read('Assets/JS/App.js');

test('request list clones a reusable template safely and uses delegated actions', () => {
  const html = read('index.html');
  assert.match(html, /<template id="request-card-template">[\s\S]*?<\/template>/);
  assert.match(app, /cardTemplate\.content\.firstElementChild\.cloneNode\(true\)/);
  assert.match(app, /\[data-field="description"\]\'\)\.textContent = request\.description/);
  assert.match(app, /createDocumentFragment\(\)/);
  assert.match(app, /list\.replaceChildren\(fragment\)/);
  assert.match(app, /function setupRequestActions\(\)/);
  assert.match(app, /addEventListener\('click', event =>/);
  assert.doesNotMatch(app, /deleteButton\.addEventListener/);
  assert.doesNotMatch(app, /button\.addEventListener\('click', \(\) => complete/);
});

test('shared components are embedded at build time without overlay requests', () => {
  assert.doesNotMatch(app, /insertFragment\(|layoutReady/);
  assert.match(read('index.html'), /id="site-nav"[\s\S]*?id="api-environment-select"/);
  assert.match(read('requestSubmission.html'), /id="site-footer"[\s\S]*?footer-inner/);
  assert.doesNotMatch(app, /overlay\.js|showAbout/);
  assert.match(app, /const configReady = loadPublicConfig\(\)/);
  assert.match(app, /initialRequests = loadRequests\(\)/);
  assert.doesNotMatch(app, /^import \{ initMakerOverlay/um);
});

test('both pages load the optimized sheet and retain the lecturer fields', () => {
  const home = read('index.html');
  const form = read('requestSubmission.html');
  for (const html of [home, form]) {
    assert.match(html, /Stylesheet\.min\.css\?v=[0-9a-f]{12}/);
    assert.match(html, /App\.js\?v=[0-9a-f]{12}/);
  }
  assert.match(form, /name="description"/);
  assert.match(form, /name="quantity"/);
  assert.doesNotMatch(form, /name="priority"/);
});

test('accessible environment settings have a matching name', () => {
  const nav = read('Assets/Components/Navigation.html');
  assert.match(nav, /<summary class="settings-trigger" aria-label="API settings"/);
  assert.match(nav, />API settings<\/span>/);
});
