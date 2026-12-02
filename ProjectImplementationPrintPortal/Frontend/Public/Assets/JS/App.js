/* ========================================================================== */
/* PrintPortal UI — lecturer contract, no framework or duplicate data models. */
/* ========================================================================== */
import { loadPublicConfig, defaultApiMode, apiOriginFor,
  navigationTarget, canUseMode, makeApiClient } from './api-config.js';

const $ = (selector) => document.querySelector(selector);
const page = document.body.dataset.page;
let provider = '';
let apiBase = '';
let busy = false;
let records = [];
const formatDate = new Intl.DateTimeFormat('en-NZ', { dateStyle: 'medium', timeStyle: 'short' });

// ---- API calls: list, create, complete, and permanently delete -----------
const api = makeApiClient(() => apiBase);
function validateRecord(row) {
  if (!row || typeof row.id !== 'string' || typeof row.description !== 'string' ||
      !Number.isInteger(row.quantity) || row.quantity < 1 ||
      !['Pending', 'Completed'].includes(row.status) ||
      typeof row.createdAt !== 'string') {
    throw new Error('API response does not match the agreed request contract.');
  }
  return row;
}
function feedback(message, problem = false) {
  const box = $('#message');
  box.hidden = !message;
  box.textContent = message;
  box.classList.toggle('is-error', problem);
}
function setBusy(value) {
  busy = value;
  document.querySelectorAll('button[data-action], #submit-button, #refresh-button')
    .forEach(button => { button.disabled = value; });
  $('#requests')?.setAttribute('aria-busy', String(value));
  $('#request-form')?.setAttribute('aria-busy', String(value));
}

// ---- Dynamic request cards: safe text, shared styles, one DOM update --------
function render() {
  const list = $('#requests');
  if (!list) return;
  const fragment = document.createDocumentFragment();
  let pending = 0;

  // Clone one reusable HTML component rather than building every element.
  const cardTemplate = $('#request-card-template');
  for (const request of records) {
    if (request.status === 'Pending') pending++;
    const item = cardTemplate.content.firstElementChild.cloneNode(true);
    item.dataset.requestId = request.id;
    item.querySelector('[data-field="description"]').textContent = request.description;
    const status = item.querySelector('[data-field="status"]');
    status.textContent = request.status;
    status.classList.toggle('is-complete', request.status === 'Completed');
    const date = new Date(request.createdAt);
    item.querySelector('[data-field="meta"]').textContent =
      `Quantity: ${request.quantity} · ${Number.isNaN(date.getTime()) ? request.createdAt : formatDate.format(date)}`;
    if (request.status === 'Completed') item.querySelector('[data-action="complete"]').remove();
    const deleteButton = item.querySelector('[data-action="delete"]');
    deleteButton.setAttribute('aria-label', `Delete request: ${request.description}`);
    item.querySelectorAll('[data-action]').forEach(button => { button.disabled = busy; });
    fragment.append(item);
  }

  // A single replacement limits DOM work even when the request list is longer.
  list.replaceChildren(fragment);
  $('#empty').hidden = records.length !== 0;
  $('#stat-total').textContent = records.length;
  $('#stat-pending').textContent = pending;
  $('#stat-done').textContent = records.length - pending;
  $('#result-count').textContent = records.length;
}

// Event delegation: one handler instead of two listeners on every card.
function setupRequestActions() {
  $('#requests')?.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || busy) return;
    const requestId = button.closest('[data-request-id]')?.dataset.requestId;
    const request = records.find(item => item.id === requestId);
    if (!request) return;
    if (button.dataset.action === 'complete') complete(request.id);
    else if (button.dataset.action === 'delete') deleteRequest(request.id, request.description);
  });
}
async function loadRequests() {
  feedback(''); setBusy(true);
  try {
    const payload = await api('/requests');
    if (!Array.isArray(payload.items)) throw new Error('API must return an items array.');
    records = payload.items.map(validateRecord);
    render();
  } catch (e) { feedback(e.message, true); }
  finally { setBusy(false); }
}
async function complete(id) {
  if (busy) return;
  feedback(''); setBusy(true);
  try {
    const saved = validateRecord(await api(`/requests/${encodeURIComponent(id)}/status`, {
      method: 'PATCH', body: JSON.stringify({ status: 'Completed' })
    }));
    records = records.map(r => r.id === id ? saved : r);
    render(); feedback('Request marked completed.');
  } catch (e) { feedback(e.message, true); }
  finally { setBusy(false); }
}
async function deleteRequest(id, description) {
  if (busy) return;
  // The deletion is permanent in SQLite, Azure PostgreSQL, or Cloudflare D1.
  if (!window.confirm(`Permanently delete this request?\n\n${description}\n\nThis cannot be undone.`)) return;
  feedback(''); setBusy(true);
  try {
    await api(`/requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
    records = records.filter(row => row.id !== id);
    render(); feedback('Request permanently deleted.');
  } catch (error) {
    if (error.status === 404 && error.message === 'Request not found.') {
      // Another tab may have already deleted this record; keep the UI in sync.
      await loadRequests();
      feedback('This request was already removed. The list has been refreshed.');
    } else feedback(error.message, true);
  } finally { setBusy(false); }
}
function setupSubmit() {
  const form = $('#request-form');
  if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const description = $('#description').value.trim();
    const quantity = Number($('#quantity').value);
    if (!description || [...description].length > 200 ||
        !$('#quantity').value.trim() || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647) {
      feedback('Enter a description (1–200 characters) and a positive whole number.', true); return;
    }
    feedback(''); setBusy(true);
    try {
      validateRecord(await api('/requests', {
        method: 'POST', body: JSON.stringify({ description, quantity })
      }));
      window.location.assign('index.html');
    } catch (e) {
      feedback(`${e.message} Check the request list before resubmitting.`, true);
    } finally { setBusy(false); }
  });
}

// ---- Shared layout, navigation and host-bound API switch -------------------
function setupNavigation() {
  $('#topbar-section').textContent = page === 'submit' ? 'New request' : 'Overview';
  document.querySelector(`[data-nav="${page}"]`)?.classList.add('active');
  const dropdown = $('#api-environment-select');
  // Multiple Azure deployment targets share the same visible Azure option.
  dropdown.value = provider;
  for (const option of dropdown.options) option.disabled = !canUseMode(option.value, location.hostname);
  dropdown.addEventListener('change', () => {
    const next = navigationTarget(dropdown.value, location.href);
    if (!next) { dropdown.value = provider; feedback('This provider is not configured.', true); return; }
    if (new URL(next).origin === location.origin) { dropdown.value = provider; return; }
    window.location.assign(next);
  });
  const menu = $('#mobile-menu');
  const opener = $('#menu-toggle');
  opener.addEventListener('click', () => { menu.showModal(); opener.setAttribute('aria-expanded', 'true'); });
  const close = () => { menu.close(); opener.setAttribute('aria-expanded', 'false'); };
  $('#close-mobile-menu').addEventListener('click', close);
  menu.addEventListener('close', () => opener.setAttribute('aria-expanded', 'false'));
  $('#connection-text').textContent = provider ? `${providerLabel(provider)} API` : 'API not configured';
}
function providerLabel(mode) {
  return { local: 'Local', cloud: 'Cloudflare', azure: 'Azure' }[mode] || mode;
}
async function boot() {
  // Shared navigation and footer are built into both HTML pages at build time.
  // No extra runtime fetches, and the original component files remain reusable.
  const configReady = loadPublicConfig();

  // Local Express and Azure App Service own /api on this host. Their request
  // fetch can safely start immediately instead of waiting for public-config
  // and reusable HTML components. Cloudflare needs its Worker URL from config.
  const earlyMode = defaultApiMode(location.hostname);
  let initialRequests = null;
  if (page !== 'submit' && (earlyMode === 'local' || earlyMode === 'azure')) {
    apiBase = apiOriginFor(earlyMode, location.origin);
    if (apiBase) initialRequests = loadRequests();
  }

  await configReady;
  provider = defaultApiMode(location.hostname);
  apiBase = apiOriginFor(provider, location.origin);
  if (page !== 'submit' && !initialRequests) initialRequests = loadRequests();

  setupNavigation();
  if (page === 'submit') setupSubmit();
  else {
    setupRequestActions();
    $('#refresh-button').addEventListener('click', loadRequests);
    await initialRequests;
  }
  console.info('[PrintPortal lecturer-aligned-v7]', { provider, api: apiBase });
}
boot().catch(e => { console.error(e); feedback(`Frontend initialisation failed: ${e.message}`, true); });
