// What goes wrong while a page loads, read from the browser itself (its DevTools events): a file the page asks for that comes back
// with an error or never arrives, a script that comes back as something else (a page in its place), an error in the console, an
// error the page throws. The "the app starts" check (starts.mjs) and the screen walks (walk.mjs) both listen through it, so the
// two never disagree on what a broken page is. pageProblem is pure; watchPage takes an open browser (workflow/scripts/browser.mjs).

// what a page is made of: one of these that fails is a broken page (a 401 from a data request on a signed-out start is not)
import { inMode } from './standalone.mjs';

const FILES = new Set(['Document', 'Script', 'Stylesheet', 'Image', 'Font', 'Manifest', 'Media']);
const SCRIPT_TYPES = /javascript|ecmascript|wasm/;
// asked for by the browser itself, not by the page
const BROWSER_OWN = /\/favicon\.ico(?:[?#]|$)/;
const short = (url) => { try { const u = new URL(url); return u.pathname + u.search; } catch { return String(url); } };
const firstLine = (t) => String(t ?? '').split('\n')[0].trim().slice(0, 200);

/**
 * The problem one browser event shows, in a few plain words, or null. `urls` maps a request's id to its address (filled from
 * Network.requestWillBeSent), for a failure event that names only the id.
 */
export function pageProblem(method, p, urls = new Map()) {
  if (method === 'Network.responseReceived') {
    const { url, status, mimeType } = p.response ?? {};
    if (BROWSER_OWN.test(url)) return null;
    if (status >= 400 && (FILES.has(p.type) || status >= 500)) return `${short(url)} came back with ${status}`;
    // the classic sign of a route that took a file's address: the script's address answers with a page
    if (p.type === 'Script' && status < 300 && mimeType && !SCRIPT_TYPES.test(mimeType)) return `${short(url)} came back as ${mimeType}, not a script`;
    return null;
  }
  if (method === 'Network.loadingFailed') {
    const url = urls.get(p.requestId);
    if (p.canceled || BROWSER_OWN.test(url ?? '')) return null;
    if (!FILES.has(p.type) && p.type !== 'Fetch' && p.type !== 'XHR') return null;
    return `${url ? short(url) : 'a file'} did not load (${p.blockedReason ? `blocked: ${p.blockedReason}` : p.errorText})`;
  }
  if (method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert')) {
    const text = (p.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ');
    return `the console shows an error: ${firstLine(text) || '(no text)'}`;
  }
  if (method === 'Runtime.exceptionThrown') {
    const d = p.exceptionDetails ?? {};
    return `the page threw: ${firstLine(d.exception?.description ?? d.text)}`;
  }
  // the browser's own error lines (a blocked script, a module that did not load); network failures are read above
  if (method === 'Log.entryAdded' && p.entry?.level === 'error' && p.entry.source !== 'network') {
    if (BROWSER_OWN.test(p.entry.url ?? '')) return null;
    return `the console shows an error: ${firstLine(p.entry.text)}`;
  }
  return null;
}

// this computer: the app under test, its dev server, its own websocket
const LOOPBACK = /^(?:localhost|127(?:\.\d+){3}|\[::1\]|0\.0\.0\.0)$/i;

/** The outside host an address reaches (another computer), or null: this computer, or a data:, blob: or file: address. */
export function outsideHost(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^(?:https?|wss?):$/.test(u.protocol)) return null;
  return LOOPBACK.test(u.hostname) || u.hostname.endsWith('.localhost') ? null : u.hostname;
}

const EVENTS = ['Network.responseReceived', 'Network.loadingFailed', 'Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Log.entryAdded'];

/**
 * Listens to the browser `b` from now on (before the page is opened, so its first files are seen too): { problems() (each said
 * once, in order), stop() }. `local`: the app's address; a request the page makes to another computer is a problem too (a
 * critical walk never reaches the network), but for the hosts `allow` names ("starts.outside").
 */
export async function watchPage(b, { local = '', allow = [] } = {}) {
  const urls = new Map();
  const seen = [];
  const own = local && outsideHost(local); // the app itself on another computer (--url, a staging site)
  const offs = [b.on('Network.requestWillBeSent', (p) => {
    urls.set(p.requestId, p.request?.url);
    const host = local && outsideHost(p.request?.url);
    if (host === own || allow.includes(host)) return;
    const x = host && inMode`the page reached ${host}, outside this computer: a critical walk never reaches the network, so the app answers it from recorded answers (workflow/guides/TESTING.md); a host the page cannot do without (a map's tiles, a font) goes in "starts.outside" in workflow/config/gate.json`;
    if (x && !seen.includes(x)) seen.push(x);
  })];
  for (const m of EVENTS) offs.push(b.on(m, (p) => { const x = pageProblem(m, p, urls); if (x && !seen.includes(x)) seen.push(x); }));
  await b.send('Network.enable');
  await b.send('Log.enable');
  return { problems: () => [...seen], stop: () => { for (const off of offs) off(); } };
}
