import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { BrowserWindow, nativeImage, protocol } from 'electron';
import { atNight, SIZES, type Shot } from '../engine/draw';
import type { Fonts } from '../engine/fonts';
import { KINDS } from '../engine/studio';
import type { Film, Shape } from '../shared/types';
import { touch } from './touch';

export const DRAWING = 'cairvio-drawing';
/** Has to be said before the program is ready. */
export const declareDrawings = () => protocol.registerSchemesAsPrivileged([{ scheme: DRAWING, privileges: { standard: true, secure: true, corsEnabled: true } }]);

/**
 * Shows drawings at an address of their own: cairvio-drawing://<drawing>/<version>. A drawing comes from an agent, so nothing in it
 * runs and nothing in it can reach the web. The only script is ours, and `?still` leaves that out too. What stands beside a drawing is
 * under a/, and the letters of the app are under f/.
 */
export function serveDrawings(from: { html: (id: string, version: string) => Promise<string>; kept: (id: string, name: string) => Promise<{ bytes: Buffer; kind: string }>; fonts: (id: string) => Promise<Fonts> }) {
  protocol.handle(DRAWING, async (request) => {
    const url = new URL(request.url);
    const [, folder, name] = /^\/([af])\/([\w.]+)$/.exec(url.pathname) ?? [];
    if (folder && name) {
      const file = await (folder === 'a' ? from.kept(url.hostname, name) : from.fonts(url.hostname).then(async (f) => ({ bytes: await readFile(f.files[parseInt(name, 10)]!), kind: KINDS[name.split('.')[1]!]! }))).catch(() => null);
      // a page in a sandbox has no address of its own, so its letters come from elsewhere in its eyes
      return file ? new Response(new Uint8Array(file.bytes), { headers: { 'content-type': file.kind, 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'max-age=3600' } }) : new Response('', { status: 404 });
    }
    const drawn = await from.html(url.hostname, url.pathname.slice(1)).catch(() => null);
    const { css } = drawn === null ? { css: '' } : await from.fonts(url.hostname).catch(() => ({ css: '' }));
    const page = drawn !== null && css ? drawn.replace(/<head\b[^>]*>/i, (h) => `${h}<style data-own-letters>${css}</style>`) : drawn;
    if (page === null) return new Response('', { status: 404 });
    const nonce = randomBytes(16).toString('base64');
    const still = url.searchParams.has('still');
    const shown = still && url.searchParams.has('dark') ? atNight(page) : page;
    return new Response(still ? shown : `${page}<script nonce="${nonce}">(${touch.toString()})()</script>`, {
      headers: {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${DRAWING}:; font-src data: ${DRAWING}:; script-src ${still ? `'none'` : `'nonce-${nonce}'`}; form-action 'none'; base-uri 'none'; sandbox${still ? '' : ' allow-scripts'}`,
      },
    });
  });
}

/** A long screen is pictured down to here, as a share of the window it is judged in. */
const LONG = 3;

/**
 * Draws one version out of sight and takes its picture, once for each size it has. The page gets its size from the emulation and not
 * from the window: Windows rounds a window to the scale of the screen, and cuts one that is higher than the screen, like a story.
 */
export async function photograph(id: string, version: string, shape: Shape, sizes = SIZES[shape], dark = false): Promise<Electron.NativeImage[]> {
  const out: Electron.NativeImage[] = [];
  for (const { width, height } of sizes) {
    const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      await win.loadURL(`${DRAWING}://${id}/${version}?still${dark ? '&dark' : ''}`);
      const page = win.webContents.debugger;
      page.attach();
      await page.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.sendCommand('Emulation.setScrollbarsHidden', { hidden: true });
      // a part that comes in late has to be there already; what moves anyway comes in first
      await page.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await new Promise((r) => setTimeout(r, 700));
      const { cssContentSize } = await page.sendCommand('Page.getLayoutMetrics') as { cssContentSize: { height: number } };
      const down = shape === 'screen' ? Math.min(Math.max(height, Math.ceil(cssContentSize.height)), height * LONG) : height;
      const { data } = await page.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: down, scale: 1 } }) as { data: string };
      out.push(nativeImage.createFromBuffer(Buffer.from(data, 'base64')));
    } finally { win.destroy(); }
  }
  return out;
}

/** What the agent sees of its drawing: each size by day, and the first one by night when it has a night look. */
export const shotsOf = async (id: string, version: string, shape: Shape, night: boolean): Promise<Shot[]> =>
  [...await photograph(id, version, shape), ...(night ? await photograph(id, version, shape, SIZES[shape].slice(0, 1), true) : [])].map((p) => ({ data: (p.getSize().width > 1100 ? p.resize({ width: 1100 }) : p).toJPEG(80).toString('base64'), mimeType: 'image/jpeg' }));

const PER_SECOND = 30, SHORTEST = 2, LONGEST = 12;

/** Plays a drawing out of sight, one picture at a time, so none is missed on a slow computer. */
export async function film(id: string, version: string, size: { width: number; height: number }, dark: boolean, doing: (done: number) => void): Promise<Film> {
  const { width, height } = size;
  const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadURL(`${DRAWING}://${id}/${version}`);
    const page = win.webContents.debugger;
    page.attach();
    await page.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await page.sendCommand('Emulation.setScrollbarsHidden', { hidden: true });
    const run = <T>(code: string) => win.webContents.executeJavaScriptInIsolatedWorld(1207, [{ code }]) as Promise<T>;
    const ends = await run<number>(`(() => {
      document.documentElement.setAttribute('data-theme', '${dark ? 'dark' : 'light'}');
      window.all = document.getAnimations();
      return Math.max(0, ...window.all.map((a) => { a.pause(); const t = a.effect.getComputedTiming(); return Number.isFinite(t.endTime) ? t.endTime : t.delay + t.duration; }));
    })()`);
    if (!ends) throw Error('Nothing in it moves yet. Click a part and choose how it appears.');
    const seconds = Math.min(LONGEST, Math.max(SHORTEST, ends / 1000 + 1));
    const pictures: Uint8Array[] = [];
    for (let i = 0; i < seconds * PER_SECOND; i++) {
      await run(`for (const a of window.all) a.currentTime = ${(i * 1000) / PER_SECOND}; 0`);
      const { data } = await page.sendCommand('Page.captureScreenshot', { format: 'jpeg', quality: 92 }) as { data: string };
      pictures.push(new Uint8Array(Buffer.from(data, 'base64')));
      doing((i + 1) / (seconds * PER_SECOND));
    }
    return { width, height, perSecond: PER_SECOND, pictures };
  } finally { win.destroy(); }
}
