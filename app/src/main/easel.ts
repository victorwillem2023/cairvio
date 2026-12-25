import { PIECES } from './pieces';
import { BARS } from './bars';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { BrowserWindow, nativeImage, protocol } from 'electron';
import { atNight, bySide, sizesOf, type Shot } from '../engine/draw';
import type { Fonts } from '../engine/fonts';
import { KINDS, NO_3D } from '../engine/studio';
import type { Film, OwnKind, Shape } from '../shared/types';
import { readSprite, spritePage } from '../shared/sprite';
import { touch } from './touch';
import { isLive, locked } from '../engine/own-script';
import reelPage from 'virtual:reel-page';
import { FRAMES, readReel, type Reel } from '../shared/reel';
import scenePage from 'virtual:scene-page';

export const DRAWING = 'cairvio-drawing';
/** The place in that address of what was kept from scenes, instead of a drawing. */
export const SHELF = 'shelf';
/** And of the windows on the parts of a project. */
export const PANES = 'window';
/** And of the small things to try that came out of an ideas board. */
export const CONCEPT = 'concept';
const MODEL_KINDS: Record<string, string> = { glb: 'model/gltf-binary', gltf: 'model/gltf+json', jpg: 'image/jpeg', png: 'image/png' };
/** Has to be said before the program is ready. */
export const declareDrawings = () => protocol.registerSchemesAsPrivileged([{ scheme: DRAWING, privileges: { standard: true, secure: true, corsEnabled: true, supportFetchAPI: true } }]);

/**
 * Shows drawings at an address of their own: cairvio-drawing://<drawing>/<version>. A drawing comes from an agent, so nothing in it
 * runs and nothing in it can reach the web. The only script is ours, and `?still` leaves that out too. With `?live` a script of the
 * drawing itself runs, in a place without an address that reaches nothing either. What stands beside a drawing is
 * under a/, and the letters of the app are under f/.
 */
export function serveDrawings(from: { piece: (path: string) => Response; pane: (path: string) => Response; concept: (path: string) => Response; model: (from: string, name: string, path: string) => Promise<Buffer>; shape: (id: string) => Shape; still: (id: string, version: string, dark: boolean) => Promise<Buffer>; html: (id: string, version: string) => Promise<string>; kept: (id: string, name: string) => Promise<{ bytes: Buffer; kind: string }>; fonts: (id: string) => Promise<Fonts> }) {
  protocol.handle(DRAWING, async (request) => {
    const url = new URL(request.url);
    if (url.hostname === PANES) return from.pane(url.pathname);
    if (url.hostname === CONCEPT) return from.concept(url.pathname);
    if (url.hostname === PIECES) return from.piece(url.pathname);
    // a ready-made model or surface of a 3D scene
    const [, maker, model, path] = /^\/m\/(\w+)\/([\w-]+)\/([\w./-]+)$/.exec(url.pathname) ?? [];
    if (maker && model && path) {
      const bytes = await from.model(maker, model, path).catch(() => null);
      return bytes ? new Response(new Uint8Array(bytes), { headers: { 'content-type': MODEL_KINDS[path.split('.').at(-1)!] ?? 'application/octet-stream', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': maker === 'own' ? 'no-store' : 'max-age=3600' } }) : new Response('', { status: 404, headers: { 'access-control-allow-origin': '*' } });
    }
    const [, folder, name] = /^\/([af])\/([\w.]+)$/.exec(url.pathname) ?? [];
    if (folder && name) {
      const file = await (folder === 'a' ? from.kept(url.hostname, name) : from.fonts(url.hostname).then(async (f) => ({ bytes: await readFile(f.files[parseInt(name, 10)]!), kind: KINDS[name.split('.')[1]!]! }))).catch(() => null);
      // a page in a sandbox has no address of its own, so its letters come from elsewhere in its eyes
      return file ? new Response(new Uint8Array(file.bytes), { headers: { 'content-type': file.kind, 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'max-age=3600' } }) : new Response('', { status: 404 });
    }
    if (url.searchParams.has('picture')) {
      const bytes = await from.still(url.hostname, url.pathname.slice(1), url.searchParams.has('dark')).catch(() => null);
      return bytes ? new Response(new Uint8Array(bytes), { headers: { 'content-type': 'image/jpeg', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'no-store' } }) : new Response('', { status: 404 });
    }
    const drawn = await from.html(url.hostname, url.pathname.slice(1)).catch(() => null);
    if (drawn !== null && from.shape(url.hostname) === 'scene') return sceneAnswer(drawn);
    if (drawn !== null && from.shape(url.hostname) === 'sprite') return spriteAnswer(drawn, url.searchParams.has('dark'));
    if (drawn !== null && url.searchParams.has('strip') && from.shape(url.hostname) === 'video') {
      const bytes = await shotsStrip(url.hostname, url.pathname.slice(1), readReel(drawn), url.searchParams.get('s') ?? '').catch(() => null);
      return bytes ? new Response(new Uint8Array(bytes), { headers: { 'content-type': 'image/jpeg', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'max-age=3600' } }) : new Response('', { status: 404 });
    }
    const { css } = drawn === null ? { css: '' } : await from.fonts(url.hostname).catch(() => ({ css: '' }));
    if (drawn !== null && ['video', 'music'].includes(from.shape(url.hostname))) return reelAnswer(drawn, css);
    // ahead of the page's own styles, so bars that it draws itself win
    const page = drawn === null ? null : drawn.replace(/<head\b[^>]*>/i, (h) => `${h}<style data-own-letters>${BARS}${css}</style>`);
    if (page === null) return new Response('', { status: 404 });
    const nonce = randomBytes(16).toString('base64');
    const live = url.searchParams.has('live') && isLive(page), still = live || url.searchParams.has('still') || url.searchParams.has('live');
    const shown = !still ? page : url.searchParams.has('dark') ? atNight(page) : bySide(page, false);
    const own = live ? locked(shown) : null;
    return new Response(own ? own.page : still ? shown : `${page}<script data-touch nonce="${nonce}">(${touch.toString()})()</script>`, {
      headers: {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${DRAWING}:; font-src data: ${DRAWING}:; ${own ? own.rule : `script-src ${still ? `'none'` : `'nonce-${nonce}'`}`}; form-action 'none'; base-uri 'none'; sandbox${still && !live ? '' : ' allow-scripts'}`,
      },
    });
  });
}

/** A 3D scene is data, and the page that draws it is ours. The data can't get out of its place in that page: it holds no "<". */
function sceneAnswer(scene: string): Response {
  const nonce = randomBytes(16).toString('base64');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>3D scene</title><style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #0a0a0c; } canvas, img { display: block; width: 100vw; height: 100vh; object-fit: cover; touch-action: none; }
i { position: fixed; top: 0; left: 0; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #e5ae52; color: #1a1408; font: 700 12px system-ui, sans-serif; pointer-events: none; }
p { margin: 0; height: 100%; display: grid; place-items: center; color: #b0b0b8; font: 14px system-ui, sans-serif; }
</style></head><body><script type="application/json" id="scene">${scene.replaceAll('<', '\\u003c')}</script><script nonce="${nonce}">${scenePage}</script></body></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data: blob: ${DRAWING}:; connect-src blob: ${DRAWING}:; script-src 'nonce-${nonce}'; form-action 'none'; base-uri 'none'; sandbox allow-scripts` },
  });
}

/** A sprite as a page without any script: it plays by itself. */
const spriteAnswer = (text: string, dark: boolean) => new Response(spritePage(readSprite(text), dark), {
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; sandbox" },
});
/** A video or music is data too, and it plays in a page of ours. It may fetch what stands beside it, and nothing else. */
function reelAnswer(reel: string, letters: string): Response {
  const nonce = randomBytes(16).toString('base64');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Video or music</title><style>${letters}</style><style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #09090b; } body { display: grid; place-content: center; } .sheet { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 8px; }
main { position: relative; overflow: hidden; contain: strict; container-type: size; background: #000; } .shot, .title { position: absolute; inset: 0; overflow: hidden; contain: strict; } .shot > :is(img, video) { width: 100%; height: 100%; object-fit: cover; display: block; }
.title p { position: absolute; left: 6%; right: 6%; margin: 0; transform: translateY(-50%); text-align: center; font-family: Inter, "Segoe UI", system-ui, sans-serif; font-weight: 700; line-height: 1.12; text-wrap: balance; text-shadow: 0 .04em .3em rgb(0 0 0 / 45%); }
b { position: absolute; z-index: 9999; left: 6px; top: 6px; padding: 2px 7px; border-radius: 5px; background: #000c; color: #fff; font: 600 13px system-ui, sans-serif; } .wrong { color: #b0b0b8; font: 14px system-ui, sans-serif; }
</style></head><body><script type="application/json" id="reel">${reel.replaceAll('<', '\\u003c')}</script><script nonce="${nonce}">${reelPage}</script></body></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${DRAWING}:; font-src data: ${DRAWING}:; media-src blob:; connect-src ${DRAWING}:; script-src 'nonce-${nonce}'; form-action 'none'; base-uri 'none'; sandbox allow-scripts` },
  });
}
const CANT_PLAY = 'One of your own films can’t be played here, or not to its end. Take it out, or save it as an MP4 first.';
/** Ends a wait that takes too long. */
async function within<T>(ms: number, wait: Promise<T>, why = 'This can’t be shown here.'): Promise<T> {
  let late: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([wait, new Promise<never>((_, stop) => { late = setTimeout(() => stop(Error(why)), ms); })]); } finally { clearTimeout(late); }
}
/** How long a page may take to open. */
const OPENS = 45_000;
/** A page of a reel out of sight, as big as asked. `on` waits until what it shows is there. A page can hang, so `close` never waits for it, and every wait ends with it. */
function reelWindow(address: string, { width, height }: { width: number; height: number }) {
  const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const gone = new Promise<never>((_, stop) => { win.once('closed', () => stop(Error('This was stopped.'))); });
  gone.catch(() => {});
  const close = () => { if (!win.isDestroyed()) win.destroy(); };
  const open = async () => {
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadURL('about:blank');
    const page = win.webContents.debugger;
    page.attach();
    await page.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await win.loadURL(address);
    const run = async (expression: string) => (await Promise.race([page.sendCommand('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), gone]) as { result: { value?: unknown } }).result.value;
    for (let state: unknown; (state = await run('document.documentElement.dataset.state')) !== 'ready';) {
      if (state === 'film') throw Error(CANT_PLAY);
      if (state === 'broken') throw Error('This can’t be shown here.');
      await new Promise((r) => setTimeout(r, 60));
    }
    const picture = async (how: { format: 'png' } | { format: 'jpeg'; quality: number }) => Buffer.from((await Promise.race([page.sendCommand('Page.captureScreenshot', { ...how }), gone]) as { data: string }).data, 'base64');
    return { run, picture };
  };
  const opened = open();
  opened.catch(() => {});
  const on = within(OPENS, Promise.race([opened, gone])).catch((e: unknown) => { close(); throw e; });
  on.catch(() => {});
  return { on, close };
}
/** One picture of such a page, which is closed again. */
async function pictureOf(address: string, size: { width: number; height: number }, how: { format: 'png' } | { format: 'jpeg'; quality: number } = { format: 'png' }): Promise<Buffer> {
  const w = reelWindow(address, size);
  try { return await within(PATIENCE, (await w.on).picture(how)); } finally { w.close(); }
}
/** `sheet`: so many moments beside each other. */
export const photographReel = async (id: string, version: string, how: { sheet?: number; at?: number } = {}, size = sizesOf({ shape: 'video' })[0]!): Promise<Electron.NativeImage> =>
  nativeImage.createFromBuffer(await pictureOf(`${DRAWING}://${id}/${version}?still${how.sheet ? `&sheet=${how.sheet}` : ''}${how.at === undefined ? '' : `&at=${how.at}`}`, size));
const SMALL = 120;
const strips = new Map<string, Promise<Buffer>>();
/** The shots of a video under each other in one picture. They are drawn out of sight, so one that is too heavy never holds up the window. `stamp`: another one is another picture. */
function shotsStrip(id: string, version: string, reel: Reel, stamp: string): Promise<Buffer> {
  const key = `${id} ${version} ${stamp}`, { width, height } = FRAMES[reel.frame ?? 'wide'], many = Object.keys(reel.shots).length;
  let strip = strips.get(key);
  if (!strip) {
    strip = many ? pictureOf(`${DRAWING}://${id}/${version}?shots`, { width: Math.round((SMALL * width) / height), height: SMALL * many }, { format: 'jpeg', quality: 85 }) : Promise.reject(Error('It has no shots.'));
    strips.set(key, strip);
    strip.catch(() => { if (strips.get(key) === strip) strips.delete(key); });
    if (strips.size > 6) strips.delete(strips.keys().next().value!);
  }
  return strip;
}
/** How long one picture of a video may take. */
const PATIENCE = 20_000;
export const isFilming = () => filming !== null;
let filming: { key: string; page: ReturnType<typeof reelWindow>; gone?: ReturnType<typeof setTimeout> } | null = null;
/** The pictures `from` up to `to` of a video. The page stays open between two calls, and goes when nothing is asked for a while. */
export async function reelFrames(id: string, version: string, size: { width: number; height: number }, from: number, to: number, perSecond: number): Promise<Uint8Array[]> {
  const key = `${id} ${version}`;
  const close = () => { const f = filming; filming = null; clearTimeout(f?.gone); f?.page.close(); };
  if (to === 0) { if (filming?.key === key) close(); return []; }
  if (filming && (filming.key !== key || from === 0)) throw Error('A video is being made already. Try again when it is done.');
  filming ??= { key, page: reelWindow(`${DRAWING}://${id}/${version}?film`, size) };
  clearTimeout(filming.gone);
  const mine = filming, out: Uint8Array[] = [];
  try {
    const w = await mine.page.on;
    for (let i = from; i < to; i++) {
      const one = async () => { if (await w.run(`reelAt(${i / perSecond})`) === false) throw Error(CANT_PLAY); return w.picture({ format: 'jpeg', quality: 92 }); };
      out.push(new Uint8Array(await within(PATIENCE, one(), 'The video stopped halfway. One of its pictures takes too long to draw. Ask for a simpler one, or try again.')));
    }
  } catch (e) { if (filming === mine) close(); throw e; }
  if (filming === mine) mine.gone = setTimeout(close, 60_000);
  return out;
}

/** A long screen is pictured down to here, as a share of the window it is judged in. */
const LONG = 3;

/**
 * Draws one version out of sight and takes its picture, once for each size it has. The page gets its size from the emulation and not
 * from the window: Windows rounds a window to the scale of the screen, and cuts one that is higher than the screen, like a story.
 */
export async function photograph(id: string, version: string, shape: Shape, sizes = sizesOf({ shape }), dark = false, view = ''): Promise<Electron.NativeImage[]> {
  if (shape === 'video' || shape === 'music') return [await photographReel(id, version)];
  const out: Electron.NativeImage[] = [];
  for (const { width, height } of sizes) {
    const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      const address = `${DRAWING}://${id}/${version}?still${dark ? '&dark' : ''}${view ? `&view=${view}` : ''}`;
      // a scene is drawn once, as it opens, so it has to know its size before that
      await win.loadURL(shape === 'scene' ? 'about:blank' : address);
      const page = win.webContents.debugger;
      page.attach();
      await page.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.sendCommand('Emulation.setScrollbarsHidden', { hidden: true });
      // a part that comes in late has to be there already; what moves anyway comes in first
      await page.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      if (shape === 'scene') {
        await win.loadURL(address);
        let drawn = false;
        for (let i = 0; i < 200 && !drawn; i++) {
          const { result } = await page.sendCommand('Runtime.evaluate', { expression: `document.querySelector('p')?.textContent ?? (document.querySelector('img')?.complete ? 'drawn' : '')` }) as { result: { value?: string } };
          drawn = result.value === 'drawn';
          if (!drawn && result.value) throw Error(result.value === NO_3D ? NO_3D : 'This scene couldn’t be drawn.');
          if (!drawn) await new Promise((r) => setTimeout(r, 150));
        }
        if (!drawn) throw Error('The scene took too long to draw. Try again.');
      }
      await new Promise((r) => setTimeout(r, shape === 'scene' ? 150 : 700));
      const { cssContentSize } = await page.sendCommand('Page.getLayoutMetrics') as { cssContentSize: { height: number } };
      const down = shape === 'screen' ? Math.min(Math.max(height, Math.ceil(cssContentSize.height)), height * LONG) : height;
      const { data } = await page.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: down, scale: 1 } }) as { data: string };
      out.push(nativeImage.createFromBuffer(Buffer.from(data, 'base64')));
    } finally { win.destroy(); }
  }
  return out;
}

/** A scene for the lists, no bigger than it is shown there. */
export const stillOf = async (id: string, version: string, dark: boolean): Promise<Buffer> => (await photograph(id, version, 'scene', undefined, dark))[0]!.resize({ width: 900, quality: 'best' }).toJPEG(85);

/** What the agent sees of its drawing: each size by day, and the first one by night when it has a night look. */
export const shotsOf = async (id: string, version: string, shape: Shape, night: boolean, own?: OwnKind): Promise<Shot[]> =>
  shape === 'music' ? [] : [...shape === 'video' ? [await photographReel(id, version, { sheet: 9 }, { width: 1280, height: 744 })] : await photograph(id, version, shape, sizesOf({ shape, ...(own ? { own } : {}) })), ...(night && shape !== 'video' ? await photograph(id, version, shape, sizesOf({ shape, ...(own ? { own } : {}) }).slice(0, 1), true) : [])].map((p) => ({ data: (p.getSize().width > 1100 ? p.resize({ width: 1100 }) : p).toJPEG(80).toString('base64'), mimeType: 'image/jpeg' }));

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
    // an app can follow the computer: it gets the side that was asked for
    await page.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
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
