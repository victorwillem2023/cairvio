import { createHash } from 'node:crypto';

// The page a small working version on a card runs in. Its code comes from an agent and from the project, so the page is closed: it has no
// address of its own, loads nothing, reaches nothing, and gives nothing back. What the person picks, they pick outside it.

/**
 * Nothing on the web, on this computer or in Cairvio. `script`: the whole of the one script that may run, by its own mark. A nonce would be
 * readable in the page: import() takes it along to any address, and a frame inside this one could run something else with it.
 */
const rules = (script: string) => `default-src 'none'; script-src 'sha256-${createHash('sha256').update(script).digest('base64')}' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;

/** Runs first, and always together with the code: a frame inside this one that runs the same script has no way out either. An app that remembers something finds a place for it that is gone with the page, and what goes wrong is said here. A small picture of a version never takes the keys from where the person types. */
const FIRST = `for (const n of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) { try { delete window[n]; } catch {} }
for (const n of ['localStorage', 'sessionStorage']) { const m = new Map(); Object.defineProperty(window, n, { value: { getItem: (k) => m.get(String(k)) ?? null, setItem: (k, v) => void m.set(String(k), String(v)), removeItem: (k) => void m.delete(String(k)), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } }); }
if (/^#\\d+[fs]$/.test(location.hash)) document.documentElement.className = 'whole';
if (location.hash.endsWith('s')) { HTMLElement.prototype.focus = () => {}; window.focus = () => {}; }
addEventListener('error', (e) => { const el = document.getElementById('piece'); if (el && !el.childElementCount) { el.textContent = 'This version stopped: ' + (e.message || 'it gave no reason'); el.dataset.stopped = ''; } });`;

/** The page, and the rules it is given with. */
export function piecePage({ code, styles }: { code: string; styles: string }): { page: string; rules: string } {
  // `<!--` in a pattern has to stay one, also as the start of a look behind. And as a page reads it: other line ends and an empty character would give another mark
  const script = `${FIRST}\n;${code}`.replace(/\r\n?/g, '\n').replaceAll('\0', '\\0').replace(/<\/script/gi, '<\\/script').replace(/(\(\?)?<!--/g, (_, behind) => (behind ? '(?<!\\x2D-' : '\\x3C!--')).replace(/[\uD800-\uDFFF]/gu, '\uFFFD');
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Try it</title><style>html,body{margin:0;height:100%}.whole body{background:#0e0e10;color:#ececee}</style><style>${styles.replace(/<\/style/gi, '<\\/style')}</style><style>body{overflow:auto}#piece{box-sizing:border-box;min-height:100%;display:grid;place-items:center;padding:12px}.whole #piece{height:100%;grid-template:100%/100%;padding:0}#piece[data-stopped]{padding:12px;color:#a8a8b0;font:14px/1.5 system-ui,sans-serif;text-align:center}</style></head><body><div id="piece"></div><script>${script}</script></body></html>`;
  return { page, rules: rules(script) };
}
