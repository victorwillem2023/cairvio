import { BrowserWindow, nativeImage } from 'electron';
import { coloursOf } from '../shared/like';
import { guard, INSIDE } from './peek';

const SIZE = { width: 1280, height: 800 }, TALL = 2000, PATIENCE = 20_000, SETTLE = 1500;
export const CANT_OPEN = 'This page can’t be opened from here. Make a picture of it, and paste that.';

/** The address someone typed or pasted, or null when it is none of the web. */
export function webAddress(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const url = new URL(/^[a-z][\w+.-]*:/i.test(t) && !/^[\w.-]+:\d+(?:\/|$)/.test(t) ? t.replace(/^http:/i, 'https:') : `https://${t}`);
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password && !INSIDE.test(url.hostname) ? url.href : null;
  } catch { return null; }
}

/** Runs apart from the page's own scripts. Takes away what lies over the page to ask about cookies, and reads its letters. */
const READ = `(() => {
  const about = /cookie|consent|gdpr|onetrust|didomi|usercentrics/i;
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e);
    if ((s.position === 'fixed' || s.position === 'sticky' || e.tagName === 'DIALOG' || e.getAttribute('role') === 'dialog') && about.test(e.id + ' ' + e.getAttribute('class') + ' ' + (e.innerText || '').slice(0, 600)) && !e.closest('nav, header') && !e.querySelector('main, h1, nav')) e.style.setProperty('display', 'none', 'important');
  }
  const font = (q) => { const e = document.querySelector(q); return e ? getComputedStyle(e).fontFamily.split(',')[0] : ''; };
  return { height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0), letters: [font('h1, h2'), font('p') || font('body')] };
})()`;

/** How a page of the web looks to a stranger, with nothing of the person in it. It opens out of sight, and closes again. */
export async function pageShot(link: string): Promise<{ name: string; jpg: Buffer; small: string; measured: string }> {
  guard('peek-web', true);
  const win = new BrowserWindow({ ...SIZE, show: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, partition: 'peek-web', sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, webgl: false } });
  const page = win.webContents;
  let late: ReturnType<typeof setTimeout> | undefined;
  const over = new Promise<never>((_, stop) => { late = setTimeout(() => stop(Error(CANT_OPEN)), PATIENCE); });
  over.catch(() => {});
  page.setAudioMuted(true);
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  const stay = (e: { preventDefault: () => void; url: string }) => { if (!/^https:/.test(e.url)) e.preventDefault(); };
  page.on('will-navigate', stay);
  page.on('will-redirect', stay);
  let answer = 200, broken = false;
  page.on('did-navigate', (_e, _url, code) => { answer = code; });
  // a page can still go somewhere that can't be opened, and then the browser's own error stands there
  page.on('did-fail-load', (_e, code, _why, _url, main) => { if (main && code !== -3) broken = true; });
  const good = () => { if (broken || answer >= 400 || !/^https:/.test(page.getURL())) throw Error(CANT_OPEN); };
  try {
    // a name on the web can still lead into the person's own network; behind a proxy there is nothing to look up
    const { endpoints } = await Promise.race([page.session.resolveHost(new URL(link).hostname).catch(() => ({ endpoints: [] })), over]);
    if (endpoints.some((e) => INSIDE.test(e.address.includes(':') ? `[${e.address}]` : e.address))) throw Error(CANT_OPEN);
    // a page that keeps loading is pictured as far as it is
    const slow = new Promise<'slow'>((r) => setTimeout(() => r('slow'), PATIENCE / 2));
    await Promise.race([page.loadURL(link).catch((e: { code?: string }) => { if (e.code !== 'ERR_ABORTED') throw Error(CANT_OPEN); }), slow]);
    good();
    await new Promise((r) => setTimeout(r, SETTLE));
    page.stop();
    good();
    const seen = await Promise.race([page.executeJavaScriptInIsolatedWorld(999, [{ code: READ }]), over]) as { height?: unknown; letters?: unknown } | null;
    page.debugger.attach();
    const height = Math.min(TALL, Math.max(SIZE.height, Math.round(Number(seen?.height)) || 0));
    await Promise.race([page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 1, mobile: false }), over]);
    const got = await Promise.race([page.debugger.sendCommand('Page.captureScreenshot', { format: 'jpeg', quality: 86, captureBeyondViewport: true, clip: { x: 0, y: 0, width: SIZE.width, height, scale: 1 } }), over]) as { data: string };
    good();
    const jpg = Buffer.from(got.data, 'base64'), image = nativeImage.createFromBuffer(jpg);
    if (image.isEmpty()) throw Error(CANT_OPEN);
    // a bitmap here stands as blue, green, red
    const dots = image.resize({ width: 96 }).toBitmap();
    for (let i = 0; i + 3 < dots.length; i += 4) { const b = dots[i]!; dots[i] = dots[i + 2]!; dots[i + 2] = b; }
    // the page chose these names, so only what can be the name of a font is passed on
    const letters = [...new Set((Array.isArray(seen?.letters) ? seen.letters : []).map((f) => String(f).replace(/["']/g, '').trim()).filter((f) => /^[A-Za-z][\w -]{1,30}$/.test(f)))];
    return {
      name: new URL(page.getURL()).hostname.replace(/^www\./, ''), jpg,
      small: `data:image/jpeg;base64,${image.crop({ x: 0, y: 0, width: SIZE.width, height: SIZE.height }).resize({ width: 240 }).toJPEG(80).toString('base64')}`,
      measured: [`most of it first, the colours ${coloursOf(dots).join(', ')}`, letters.length ? `letters: ${letters.join(' and ')}` : ''].filter(Boolean).join('; '),
    };
  } catch (e) { throw e instanceof Error && e.message === CANT_OPEN ? e : Error(CANT_OPEN); } finally { clearTimeout(late); win.destroy(); }
}
