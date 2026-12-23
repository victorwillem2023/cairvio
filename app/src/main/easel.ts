import { randomBytes } from 'node:crypto';
import { BrowserWindow, nativeImage, protocol } from 'electron';
import { atNight, SIZES, type Shot } from '../engine/draw';
import type { Shape } from '../shared/types';
import { touch } from './touch';

export const DRAWING = 'cairvio-drawing';
/** Has to be said before the program is ready. */
export const declareDrawings = () => protocol.registerSchemesAsPrivileged([{ scheme: DRAWING, privileges: { standard: true, secure: true } }]);

/**
 * Shows drawings at an address of their own: cairvio-drawing://<drawing>/<version>. A drawing comes from an agent, so nothing in it
 * runs and nothing in it can reach the web. The only script is ours, and `?still` leaves that out too.
 */
export function serveDrawings(html: (id: string, version: string) => Promise<string>) {
  protocol.handle(DRAWING, async (request) => {
    const url = new URL(request.url);
    const page = await html(url.hostname, url.pathname.slice(1)).catch(() => null);
    if (page === null) return new Response('', { status: 404 });
    const nonce = randomBytes(16).toString('base64');
    const still = url.searchParams.has('still');
    const shown = still && url.searchParams.has('dark') ? atNight(page) : page;
    return new Response(still ? shown : `${page}<script nonce="${nonce}">(${touch.toString()})()</script>`, {
      headers: {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src ${still ? `'none'` : `'nonce-${nonce}'`}; form-action 'none'; base-uri 'none'; sandbox${still ? '' : ' allow-scripts'}`,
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
