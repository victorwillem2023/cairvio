import { BrowserWindow, nativeImage } from 'electron';
import { randomUUID } from 'node:crypto';
import { apart, evened, sheet } from '../engine/seen';
import type { TryRun, TryStep, TryTest } from '../shared/types';
import { drive } from './drive';
import { asksFew, OVERLAY, placeOf } from './live';

export const SIZE = { browser: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
export const small = (shot: Electron.NativeImage, width: number) => (shot.getSize().width > width ? shot.resize({ width }) : shot);
/** A window that isn't drawn never gives its picture. */
export const soon = (shot: Promise<Electron.NativeImage>) => Promise.race([shot.then((s) => (s.isEmpty() ? null : s), () => null), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);

/** Small enough to compare fast, and to leave out what saving a picture does to its colours. */
const points = (shot: Electron.NativeImage) => { const { width, height } = shot.getSize(); return shot.resize({ width: 640, height: Math.round((640 * height) / width) }).toBitmap(); };
export const differs = (a: Electron.NativeImage, b: Electron.NativeImage) => apart(...evened(points(a), points(b), 640 * 4));

/** More points than this in under half a second: something on the page moves, and not only a small wheel that turns. */
const MOVES = 500;
/** A clip: this many pictures, this far apart. */
const FRAMES = 6, BEAT = 330;

/** Runs in the page: a game out of Godot still shows its loading bar. Its page is in long before the game is. */
export const LOADING = `(() => { const bar = document.querySelector('#status #status-progress'); return Boolean(bar && bar.checkVisibility()); })()`;
/** How long a game may load before its picture is taken anyway. */
const LOADS = 25_000;

export interface Unseen { url: string; title: string; errors: string[]; shot: Electron.NativeImage | null; /** All pictures, when it moves. */ frames: Electron.NativeImage[]; why?: string | undefined; /** The app didn't answer. */ away: boolean }

const open = new Set<BrowserWindow>();
/** A window nobody sees, that goes with the program. */
export const hidden = (win: BrowserWindow) => { open.add(win); win.on('closed', () => open.delete(win)); };
/** The program closes: a window nobody sees would hold it open. */
export const closeUnseen = () => { for (const win of open) if (!win.isDestroyed()) win.destroy(); open.clear(); };

/** Goes through the app out of the person's sight, so what they look at stays where it is. `clip`: when something moves, it takes a few pictures more. */
export async function unseen(project: string, url: string, { steps = [], page = '', size = SIZE.browser, clip = false, signal, sessionId }: { steps?: TryStep[]; page?: string; size?: { width: number; height: number }; clip?: boolean; signal?: AbortSignal; sessionId?: string }): Promise<Unseen> {
  const home = new URL(url).origin, start = new URL(page || '/', url);
  if (start.origin !== home) throw Error('That page isn’t in this app.');
  const win = new BrowserWindow({ ...size, useContentSize: true, show: false, webPreferences: { offscreen: true, partition: placeOf(project, sessionId), sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true } });
  open.add(win);
  const c = win.webContents;
  const errors: string[] = [];
  c.setAudioMuted(true);
  c.setWindowOpenHandler(() => ({ action: 'deny' }));
  const stay = (e: { preventDefault: () => void; url: string }) => { let to = ''; try { to = new URL(e.url).origin; } catch { /* no address */ } if (to !== home) e.preventDefault(); };
  c.on('will-navigate', stay);
  c.on('will-redirect', stay);
  c.on('console-message', (e) => { if (e.level === 'error' && errors.length < 20) errors.push(e.message.slice(0, 1000)); });
  const late = new AbortController(), timer = setTimeout(() => late.abort('It took too long.'), 60_000);
  const stop = signal ? AbortSignal.any([signal, late.signal]) : late.signal;
  const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    const run = await drive({ name: 'look', page, steps }, {
      page: c, start: start.href, signal: stop, faults: () => errors, at: () => undefined, shot: async () => undefined,
      run: <T>(code: string) => c.executeJavaScriptInIsolatedWorld(1207, [{ code }]) as Promise<T>,
    });
    const away = run.state === 'stuck' && run.steps === 0 && !steps.length;
    if (!steps.length && !away) {
      const loads = () => Promise.race([(c.executeJavaScriptInIsolatedWorld(1207, [{ code: LOADING }]) as Promise<boolean>).catch(() => false), rest(3000).then(() => true)]);
      for (const from = Date.now(); Date.now() - from < LOADS && !stop.aborted && await loads();) await rest(250);
      await rest(900);
    }
    const over = await Promise.race([(c.executeJavaScriptInIsolatedWorld(1207, [{ code: OVERLAY }]) as Promise<string>).catch(() => ''), rest(1000).then(() => '')]);
    if (over && !errors.includes(over)) errors.push(over);
    let shot = await soon(c.capturePage());
    const frames = shot ? [shot] : [];
    if (clip && shot && !away) {
      await rest(BEAT);
      const next = await soon(c.capturePage());
      if (next && differs(shot, next) > MOVES) {
        frames.push(next);
        while (frames.length < FRAMES && !stop.aborted) { await rest(BEAT); const one = await soon(c.capturePage()); if (!one) break; frames.push(one); }
      } else if (next) frames[0] = next;
      shot = frames.at(-1)!;
    }
    return { url: c.getURL(), title: c.getTitle(), errors, shot, frames, why: run.why, away };
  } finally { clearTimeout(timer); open.delete(win); if (!win.isDestroyed()) win.destroy(); }
}

/** Does one test out of the person's sight, so their own app stays as they left it. `clean`: in an app that remembers nothing; else with what theirs remembers, like who is signed in. */
export async function tryUnseen(project: string, url: string, test: TryTest, clean: boolean, how: Pick<Parameters<typeof drive>[1], 'start' | 'shot' | 'at' | 'signal'>, sessionId?: string): Promise<TryRun> {
  const home = new URL(url).origin;
  const win = new BrowserWindow({ ...SIZE.browser, useContentSize: true, show: false, webPreferences: { offscreen: true, partition: clean ? `try-${randomUUID()}` : placeOf(project, sessionId), sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true } });
  open.add(win);
  const c = win.webContents, errors: string[] = [], own = c.session, { id } = c;
  // nobody is there to say yes to a camera, or to say where a file goes
  const refuse = (e: { preventDefault: () => void }, _item: unknown, from: { id: number } | undefined) => { if (from?.id === id) e.preventDefault(); };
  // The app can stand on real data, and no word on a link tells what it does. So nothing that hands something in leaves this window.
  if (clean) own.webRequest.onBeforeRequest((r, go) => go({ cancel: !/^(?:GET|HEAD|OPTIONS)$/.test(r.method) }));
  if (clean) own.setPermissionRequestHandler((_w, _permission, allow) => allow(false));
  else asksFew(own);
  own.on('will-download', refuse);
  c.setAudioMuted(true);
  c.setWindowOpenHandler(() => ({ action: 'deny' }));
  const stay = (e: { preventDefault: () => void; url: string }) => { if (!URL.canParse(e.url) || new URL(e.url).origin !== home) e.preventDefault(); };
  c.on('will-navigate', stay);
  c.on('will-redirect', stay);
  c.on('console-message', (e) => { if (e.level === 'error' && errors.length < 20) errors.push(e.message.slice(0, 1000)); });
  const late = new AbortController(), timer = setTimeout(() => late.abort('It took too long.'), 75_000);
  const signal = AbortSignal.any([how.signal, late.signal]);
  try {
    // a window without any page doesn't answer yet
    if (clean) { await c.loadURL('about:blank'); c.debugger.attach('1.3'); await c.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); }
    const run = await drive(test, { ...how, alone: true, signal, page: c, faults: () => errors, run: <T>(code: string) => c.executeJavaScriptInIsolatedWorld(1207, [{ code }]) as Promise<T> });
    return late.signal.aborted ? { ...run, silent: true } : run;
  } catch { return { state: 'stuck', steps: 0, why: 'Your app was closed halfway.', silent: true }; } finally { clearTimeout(timer); own.off('will-download', refuse); open.delete(win); if (!win.isDestroyed()) win.destroy(); }
}

/** The pictures of a clip in one, three in a row. */
export function clipSheet(frames: Electron.NativeImage[]): Electron.NativeImage {
  const { width, height } = frames[0]!.getSize(), to = { width: Math.min(480, width), height: 0 };
  to.height = Math.round((to.width * height) / width);
  const all = sheet(frames.map((f) => f.resize(to).toBitmap()), to.width, to.height, 3);
  return nativeImage.createFromBitmap(all.bytes, { width: all.width, height: all.height });
}
