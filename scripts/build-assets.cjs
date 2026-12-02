/* Build the small stylesheet without adding a CSS framework or npm dependency.
 * Source remains readable: edit Stylesheet.css, then run npm run build:assets.
 */
const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../ProjectImplementationPrintPortal/Frontend/Public/Assets/CSS');
const source = path.join(directory, 'Stylesheet.css');
const output = path.join(directory, 'Stylesheet.min.css');

// A conservative tokenizer: quoted content, escapes and calc() operators stay intact.
function minifyCss(input) {
  let result = '';
  let quote = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];
    if (quote) {
      result += ch;
      if (ch === '\\' && i + 1 < input.length) result += input[++i];
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; result += ch; continue; }
    if (ch === '/' && next === '*') {
      const end = input.indexOf('*/', i + 2);
      if (end < 0) throw new Error('CSS contains an unterminated comment');
      i = end + 1;
      continue;
    }
    if (/\s/.test(ch)) {
      while (i + 1 < input.length && /\s/.test(input[i + 1])) i++;
      const following = input[i + 1] || '';
      const before = result[result.length - 1] || '';
      if (before && following && !/[{};:,]/.test(before) && !/[{};:,]/.test(following)) result += ' ';
      continue;
    }
    if (/[{};:,]/.test(ch) && result.endsWith(' ')) result = result.slice(0, -1);
    if (ch === '}' && result.endsWith(';')) result = result.slice(0, -1);
    result += ch;
  }
  if (quote) throw new Error('CSS contains an unterminated string');
  return result.trim() + '\n';
}

const original = fs.readFileSync(source, 'utf8');
const minified = minifyCss(original);
fs.writeFileSync(output, minified);
// Assemble reusable components once at build time, avoiding extra browser
// network requests. This runs for both Azure/Express and Cloudflare Pages.
const publicDir = path.resolve(directory, '../..');
const components = [
  { name: 'NAV', source: 'Navigation.html', target: 'site-nav', tag: 'div' },
  { name: 'FOOTER', source: 'Footer.html', target: 'site-footer', tag: 'footer', cssClass: ' class="site-footer"' },
];
const { createHash } = require('node:crypto');
const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 12);
const version = {
  'Stylesheet.min.css': digest(minified),
  'App.js': digest(fs.readFileSync(path.join(publicDir, 'Assets/JS/App.js'))),
};
for (const page of ['index.html', 'requestSubmission.html']) {
  const pagePath = path.join(publicDir, page);
  let html = fs.readFileSync(pagePath, 'utf8');
  for (const { name, source, target, tag, cssClass = '' } of components) {
    const content = fs.readFileSync(path.join(publicDir, 'Assets/Components', source), 'utf8').trim();
    const replacement = `<!-- PRINTPORTAL_${name}_START -->\n<${tag} id="${target}"${cssClass}>\n${content}\n</${tag}>\n<!-- PRINTPORTAL_${name}_END -->`;
    const markers = new RegExp(`<!-- PRINTPORTAL_${name}_START -->[\\s\\S]*?<!-- PRINTPORTAL_${name}_END -->`);
    const empty = name === 'NAV' ? '<div id="site-nav"></div>' : '<footer id="site-footer" class="site-footer"></footer>';
    if (markers.test(html)) html = html.replace(markers, replacement);
    else if (html.includes(empty)) html = html.replace(empty, replacement);
    else throw new Error(`${page} is missing its ${target} component marker`);
  }
  html = html.replace(/Stylesheet\.min\.css(?:\?v=[^"']*)?/g, `Stylesheet.min.css?v=${version['Stylesheet.min.css']}`)
    .replace(/App\.js(?:\?v=[^"']*)?/g, `App.js?v=${version['App.js']}`);
  fs.writeFileSync(pagePath, html);
}

// Remove variants left by older builds; Express now compresses into RAM.
// This also prevents old .br/.gz assets being copied into a deployment ZIP.
const frontend = path.resolve(directory, '../..');
const assets = [
  'index.html', 'requestSubmission.html',
  'Assets/CSS/Stylesheet.min.css',
  'Assets/JS/App.js', 'Assets/JS/api-config.js',
  'Assets/Components/Navigation.html', 'Assets/Components/Footer.html',
];
for (const relative of assets) {
  const file = path.join(frontend, relative);
  for (const extension of ['.br', '.gz']) {
    const legacy = file + extension;
    if (fs.existsSync(legacy)) fs.unlinkSync(legacy);
  }
}
console.log(`CSS: ${Buffer.byteLength(original)} → ${Buffer.byteLength(minified)} bytes. Compression is handled in memory by Express; no .br/.gz files.`);
