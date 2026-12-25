import { BrowserWindow, nativeImage } from 'electron';
import { SIZES } from '../engine/draw';
import type { Film, Pressed } from '../engine/press';
import { DRAWING } from './easel';

const PATIENCE = 25_000, SETTLE = 450, TALL = 3, MOST_WRONG = 6;
/** A film is shown as nine moments in one picture, three beside each other. */
const MOMENTS = 9, ACROSS = 3, BEAT = 160;

/** Finds a part by its name or its words, and presses it. Runs apart from the page's own scripts. */
const PRESS = (part: string) => `(() => {
  const want = ${JSON.stringify(part)}.replace(/\\s+/g, ' ').trim().toLowerCase();
  const said = (e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const can = [...document.querySelectorAll('button, a, label, summary, [role=button], [role=tab], [role=option], input, select, [tabindex], [data-part]')].filter(seen);
  const part = can.find((e) => (e.getAttribute('data-part') || '').toLowerCase() === want) || can.find((e) => said(e) === want) || can.filter((e) => said(e).includes(want)).sort((a, b) => said(a).length - said(b).length)[0];
  if (!part) return false;
  part.scrollIntoView({ block: 'nearest' });
  const r = part.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  // what lies over it gets the press, as it would for a person
  const at = document.elementFromPoint(x, y), hit = at && (part.contains(at) || at.contains(part)) ? at : null;
  if (!hit) return 'covered';
  const how = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, pointerId: 1, isPrimary: true };
  for (const t of ['pointerover', 'pointermove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup']) hit.dispatchEvent(t.startsWith('pointer') ? new PointerEvent(t, how) : new MouseEvent(t, how));
  if (hit instanceof HTMLElement) hit.click(); else hit.dispatchEvent(new MouseEvent('click', how));
  return true;
})()`;

/** Puts moments of the same size beside each other in one picture, the first at the top left. */
function sheet(moments: Electron.NativeImage[], wide: number) {
  const small = moments.map((m) => m.resize({ width: wide })), { width, height } = small[0]!.getSize(), line = width * 4;
  const all = Buffer.alloc(line * ACROSS * height * Math.ceil(small.length / ACROSS), 255);
  small.forEach((m, i) => {
    const from = m.toBitmap(), left = (i % ACROSS) * line, top = Math.floor(i / ACROSS) * height;
    for (let y = 0; y < height; y++) from.copy(all, (top + y) * line * ACROSS + left, y * line, (y + 1) * line);
  });
  return nativeImage.createFromBitmap(all, { width: width * ACROSS, height: height * Math.ceil(small.length / ACROSS) });
}

/** Opens a drawing out of sight with its own script running, presses parts of it, and takes a picture. */
export async function pressed(id: string, version: string, parts: string[], phone: boolean, film?: Film): Promise<Pressed> {
  const { width, height } = SIZES.screen[phone ? 1 : 0]!, wrong: string[] = [];
  const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true } });
  let late: ReturnType<typeof setTimeout> | undefined;
  const over = new Promise<never>((_, stop) => { late = setTimeout(() => stop(Error('The page hangs: its script never stops, or takes too long.')), PATIENCE); });
  over.catch(() => {});
  const wait = <T>(p: Promise<T>) => Promise.race([p, over]), rest = (ms: number) => wait(new Promise((r) => setTimeout(r, ms)));
  try {
    const page = win.webContents;
    page.on('will-navigate', (e) => { e.preventDefault(); wrong.push('It tried to go to another page.'); });
    page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    page.on('console-message', (e) => { if (e.level === 'error' && wrong.length < MOST_WRONG) wrong.push(e.message.replace(/\s+/g, ' ').slice(0, 300)); });
    await wait(win.loadURL('about:blank'));
    page.debugger.attach();
    const say = (what: string, more?: object) => wait(page.debugger.sendCommand(what, more));
    await say('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await say('Emulation.setScrollbarsHidden', { hidden: true });
    await say('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: film ? 'no-preference' : 'reduce' }] });
    const at = `${DRAWING}://${id}/${version}?live`, picture = async (more?: object) => nativeImage.createFromBuffer(Buffer.from((await say('Page.captureScreenshot', { format: 'jpeg', quality: 80, ...more }) as { data: string }).data, 'base64'));
    const moments: Electron.NativeImage[] = [];
    if (film === 'opening') {
      const ready = new Promise<void>((r) => page.once('dom-ready', () => r())), loaded = win.loadURL(at);
      loaded.catch(() => {});
      await wait(Promise.race([ready, loaded]));
      while (moments.length < MOMENTS) { moments.push(await picture()); await rest(BEAT); }
      await wait(loaded);
    } else await wait(win.loadURL(at));
    await rest(SETTLE);
    for (const part of parts) {
      const found = await wait(page.executeJavaScriptInIsolatedWorld(1208, [{ code: PRESS(part) }])) as boolean | 'covered';
      if (found !== true) wrong.push(found ? `“${part}” lies under something else, so nobody can press it.` : `“${part}” is not on the page now.`);
      await rest(SETTLE);
    }
    const { cssContentSize } = await say('Page.getLayoutMetrics') as { cssContentSize: { height: number; width: number } };
    if (cssContentSize.width > width + 1) wrong.push(`The page is ${Math.round(cssContentSize.width)} px wide in a window of ${width}, so it scrolls sideways.`);
    const whole = Math.ceil(cssContentSize.height);
    for (let i = 0; film && film !== 'opening' && i < MOMENTS; i++) {
      const far = i / (MOMENTS - 1);
      if (film === 'scroll') await wait(page.executeJavaScriptInIsolatedWorld(1208, [{ code: `window.scrollTo(0, ${Math.round((whole - height) * far)})` }]));
      else await say('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(width * (0.08 + 0.84 * far)), y: Math.round(height * (0.5 + 0.25 * Math.sin(i))) });
      await rest(BEAT * 2);
      moments.push(await picture());
    }
    const jpg = film ? sheet(moments, phone ? 260 : 480) : await picture({ captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(height * TALL, Math.max(height, whole)), scale: 1 } });
    return { shot: { data: (!film && width > 1100 ? jpg.resize({ width: 1100 }) : jpg).toJPEG(80).toString('base64'), mimeType: 'image/jpeg' }, wrong };
  } finally { clearTimeout(late); win.destroy(); }
}
