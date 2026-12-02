/* Host-bound routing: one API contract on Local Express, Azure, and Cloudflare. */
const EMPTY_CONFIG = Object.freeze({
  cloudflareSite: '', cloudflareApi: '', azureSite: '', deploymentMode: 'auto',
});
export const API_ROUTING_VERSION = 'lecturer-aligned-v7';
export const API_LABELS = Object.freeze({
  local: 'Local Express', cloud: 'Cloudflare Worker', azure: 'Azure App Service',
});
let publicConfig = { ...EMPTY_CONFIG };
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const isLocal = host => LOCAL_HOSTS.has(String(host || '').toLowerCase());

function parseOrigin(input) {
  if (typeof input !== 'string' || !input.trim()) return '';
  try {
    const value = new URL(input);
    if ((value.protocol !== 'https:' && !(isLocal(value.hostname) && value.protocol === 'http:')) ||
        value.username || value.password || value.pathname !== '/' || value.search || value.hash) return '';
    return value.origin;
  } catch { return ''; }
}
function hostnameOf(origin) {
  try { return origin ? new URL(origin).hostname.toLowerCase() : ''; }
  catch { return ''; }
}
export async function loadPublicConfig(fetchImpl = fetch) {
  publicConfig = { ...EMPTY_CONFIG };
  try {
    const url = new URL('../JSON/public-config.json', import.meta.url);
    const response = await fetchImpl(url.href, { cache: 'no-store' });
    if (response.ok) {
      const values = await response.json();
      if (values && typeof values === 'object' && !Array.isArray(values)) {
        for (const key of ['cloudflareSite', 'cloudflareApi', 'azureSite']) {
          publicConfig[key] = parseOrigin(values[key]);
        }
        if (['auto', 'cloud', 'azure'].includes(values.deploymentMode)) {
          publicConfig.deploymentMode = values.deploymentMode;
        }
      }
    }
  } catch { /* Never guess a cloud endpoint when the public config is unavailable. */ }
  return getPublicConfig();
}
export function getPublicConfig() { return { ...publicConfig }; }
export function defaultApiMode(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (isLocal(host)) return 'local';
  if (host === hostnameOf(publicConfig.cloudflareSite)) return 'cloud';
  if (host === hostnameOf(publicConfig.azureSite)) return 'azure';
  if (host.endsWith('.pages.dev')) return 'cloud';
  if (host.endsWith('.azurewebsites.net')) return 'azure';
  if (publicConfig.deploymentMode !== 'auto' && canUseMode(publicConfig.deploymentMode, host)) {
    return publicConfig.deploymentMode;
  }
  return '';
}
export function canUseMode(mode, hostname) {
  if (mode === 'local') return isLocal(hostname);
  if (mode === 'cloud') return Boolean(publicConfig.cloudflareSite && publicConfig.cloudflareApi);
  if (mode === 'azure') return Boolean(publicConfig.azureSite);
  return false;
}
export function apiOriginFor(mode, currentOrigin = '') {
  const origin = parseOrigin(currentOrigin);
  const host = hostnameOf(origin);
  // App Service always uses SAME-ORIGIN /api. A stale selected provider
  // must never send credentials or requests to a different cloud.
  if (origin && isLocal(host)) {
    const url = new URL(origin);
    return url.port === '5173' ? `${url.protocol}//${host}:3000` : origin;
  }
  if (origin && host.endsWith('.azurewebsites.net')) return origin;
  if (origin && host === hostnameOf(publicConfig.azureSite)) return origin;
  if (origin && (host.endsWith('.pages.dev') || host === hostnameOf(publicConfig.cloudflareSite))) {
    return publicConfig.cloudflareApi;
  }
  // Custom Azure domains still call their own App Service /api, never a
  // second Azure site that might have a different sign-in or database.
  if (origin && publicConfig.deploymentMode === 'azure') return origin;
  // For explicitly configured custom domains only.
  if (mode === 'azure') return publicConfig.azureSite;
  if (mode === 'cloud') return publicConfig.cloudflareApi;
  if (mode === 'local') return 'http://localhost:3000';
  return '';
}
export function navigationTarget(mode, currentUrl) {
  const page = new URL(currentUrl);
  if (!canUseMode(mode, page.hostname)) return '';
  const site = mode === 'cloud' ? publicConfig.cloudflareSite
    : mode === 'azure' ? publicConfig.azureSite
    : `${page.protocol}//${page.hostname}:3000`;
  const destination = new URL(site);
  const currentPage = page.pathname.split('/').filter(Boolean).pop();
  destination.pathname = currentPage === 'requestSubmission.html' ? '/requestSubmission.html' : '/index.html';
  for (const [key, value] of page.searchParams) {
    if (['view', 'status'].includes(key)) destination.searchParams.append(key, value);
  }
  return destination.href;
}
export function makeApiClient(getBase, fetchImpl = fetch) {
  return async (path, options = {}) => {
    const base = getBase();
    if (!base) throw new Error('No API configured for this website.');
    const headers = new Headers(options.headers);
    if (options.body != null && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const response = await fetchImpl(`${base}/api${path}`, {
      ...options, headers, signal: options.signal ?? AbortSignal.timeout(15000),
    });
    if (response.redirected || response.status === 401) {
      const error = new Error('Sign in with an approved staff account, then retry.');
      error.status = response.status;
      throw error;
    }
    if (response.status === 204 && response.ok) return null;
    if (!response.headers.get('content-type')?.includes('json')) {
      const error = new Error(response.status === 403
        ? 'Access denied. Ask an administrator for staff access.'
        : 'The API did not return JSON. Check deployment and host settings.');
      error.status = response.status;
      throw error;
    }
    const body = await response.json();
    if (!response.ok) {
      const details = Array.isArray(body.error?.details)
        ? body.error.details.map(x => `${x.field}: ${x.message}`).join(' ') : '';
      const error = new Error(details || body.error?.message || `API failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return body;
  };
}
