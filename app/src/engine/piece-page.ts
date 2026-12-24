// The page a small working version on a card runs in. Its code comes from an agent and from the project, so the page is closed: it has no
// address of its own, loads nothing, reaches nothing, and gives nothing back. What the person picks, they pick outside it.

/** Nothing on the web, on this computer or in Cairvio. */
export const pieceRules = (nonce: string) => `default-src 'none'; script-src 'nonce-${nonce}' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;

/** Runs first. An app that remembers something finds a place for it that is gone with the page, and what goes wrong is said here. */
const FIRST = `for (const n of ['localStorage', 'sessionStorage']) { const m = new Map(); Object.defineProperty(window, n, { value: { getItem: (k) => m.get(String(k)) ?? null, setItem: (k, v) => void m.set(String(k), String(v)), removeItem: (k) => void m.delete(String(k)), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } }); }
for (const n of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) { try { delete window[n]; } catch {} }
addEventListener('error', (e) => { const el = document.getElementById('piece'); if (el && !el.childElementCount) { el.textContent = 'This version stopped: ' + (e.message || 'it gave no reason'); el.dataset.stopped = ''; } });`;

export const piecePage = ({ code, styles }: { code: string; styles: string }, nonce: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Try it</title><style>html,body{margin:0;height:100%}</style><style>${styles.replace(/<\/style/gi, '<\\/style')}</style><style>body{overflow:auto}#piece{box-sizing:border-box;min-height:100%;display:grid;place-items:center;padding:12px}#piece[data-stopped]{color:#a8a8b0;font:14px/1.5 system-ui,sans-serif;text-align:center}</style></head><body><div id="piece"></div><script nonce="${nonce}">${FIRST}</script><script nonce="${nonce}">${code.replace(/<\/script/gi, '<\\/script').replaceAll('<!--', '<\\!--')}</script></body></html>`;
