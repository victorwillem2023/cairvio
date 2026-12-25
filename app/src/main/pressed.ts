import { BrowserWindow, nativeImage } from 'electron';
import { SIZES } from '../engine/draw';
import type { Pressed } from '../engine/press';
import { DRAWING } from './easel';

const PATIENCE = 25_000, SETTLE = 450, TALL = 3, MOST_WRONG = 6;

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

/** Opens a drawing out of sight with its own script running, presses parts of it, and takes a picture. */
export async function pressed(id: string, version: string, parts: string[], phone: boolean): Promise<Pressed> {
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
    await say('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await wait(win.loadURL(`${DRAWING}://${id}/${version}?live`));
    await rest(SETTLE);
    for (const part of parts) {
      const found = await wait(page.executeJavaScriptInIsolatedWorld(1208, [{ code: PRESS(part) }])) as boolean | 'covered';
      if (found !== true) wrong.push(found ? `“${part}” lies under something else, so nobody can press it.` : `“${part}” is not on the page now.`);
      await rest(SETTLE);
    }
    const { cssContentSize } = await say('Page.getLayoutMetrics') as { cssContentSize: { height: number; width: number } };
    if (cssContentSize.width > width + 1) wrong.push(`The page is ${Math.round(cssContentSize.width)} px wide in a window of ${width}, so it scrolls sideways.`);
    const { data } = await say('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(height * TALL, Math.max(height, Math.ceil(cssContentSize.height))), scale: 1 } }) as { data: string };
    const jpg = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
    return { shot: { data: (width > 1100 ? jpg.resize({ width: 1100 }) : jpg).toJPEG(80).toString('base64'), mimeType: 'image/jpeg' }, wrong };
  } finally { clearTimeout(late); win.destroy(); }
}
