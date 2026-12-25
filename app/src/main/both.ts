import { randomUUID } from 'node:crypto';
import { session, WebContentsView, type BrowserWindow, type WebContents } from 'electron';
import { linesIn } from '../engine/quick';
import { localAddress } from '../engine/live';
import type { BothSide, Place } from '../shared/types';
import { asksFew } from './live';

export type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
export interface Runs { win: () => BrowserWindow | null; /** Starts the app of a version, or says why not. */ start: (session: string) => Promise<{ url: string } | { why: string }>; folder: (session: string) => Promise<string> }

const HELD: ['alt' | 'control' | 'meta' | 'shift', number][] = [['alt', 1], ['control', 2], ['meta', 4], ['shift', 8]];
/** The keys by the number the page expects, for those that make no letter. */
const NUMBERS: Record<string, number> = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32, Enter: 13, Tab: 9, Backspace: 8, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, ControlRight: 17, AltLeft: 18, AltRight: 18 };
/** The same press for the other page, by its place on the keyboard: on a Belgian one the letters stand elsewhere. */
export const pressOf = (i: Pick<Electron.Input, 'type' | 'key' | 'code' | 'isAutoRepeat' | 'alt' | 'control' | 'meta' | 'shift'>) => ({
  type: i.type === 'keyUp' ? 'keyUp' : 'rawKeyDown', key: i.key, code: i.code, autoRepeat: i.isAutoRepeat,
  windowsVirtualKeyCode: NUMBERS[i.code] ?? (/^[a-z0-9]$/i.test(i.key) ? i.key.toUpperCase().charCodeAt(0) : 0),
  modifiers: HELD.reduce((n, [k, bit]) => (i[k] ? n | bit : n), 0),
});
/** A key that is for Cairvio: which of the two is shown, or back. */
export const ours = (i: Pick<Electron.Input, 'code' | 'alt' | 'control' | 'meta'>) => (i.alt || i.control || i.meta ? null : i.code === 'Escape' ? 'Escape' : /^(?:Digit|Numpad)([1-3])$/.exec(i.code)?.[1] ?? null);

/** Two versions of one app beside each other. They run closed off from what the person saved in either of them. */
export function handleBoth(handle: Handle, w: Runs) {
  let views: WebContentsView[] = [], at: string[] = [], places: (Place | null)[] = [], covered = false, nth = 0;
  const close = () => {
    nth++;
    for (const v of views) { const win = w.win(); if (win && !win.isDestroyed()) win.contentView.removeChildView(v); if (!v.webContents.isDestroyed()) v.webContents.close(); }
    views = []; at = []; places = [];
  };
  const lay = () => views.forEach((v, i) => {
    const p = places[i];
    if (!alive(v)) return;
    v.setVisible(Boolean(p) && !covered);
    if (p) v.setBounds({ x: Math.round(p.x), y: Math.round(p.y), width: Math.round(p.width), height: Math.round(p.height) });
  });
  const alive = (v: WebContentsView | undefined): WebContents | null => (v && !v.webContents.isDestroyed() ? v.webContents : null);
  function show(url: string, nth: number): WebContentsView {
    const partition = `both-${randomUUID()}`, win = w.win()!;
    asksFew(session.fromPartition(partition));
    const view = new WebContentsView({ webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false } }), page = view.webContents;
    const { origin } = new URL(url), stay = (e: { preventDefault: () => void }, to: string) => { if (!localAddress(to) || new URL(to).origin !== origin) e.preventDefault(); };
    page.on('will-navigate', (e) => stay(e, e.url));
    page.on('will-redirect', (e) => { if (e.isMainFrame) stay(e, e.url); });
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    page.on('before-input-event', (e, i) => {
      // only from the one the person is in: what is passed on to the other must not come back
      if (!page.isFocused()) return;
      const key = ours(i);
      if (key) { e.preventDefault(); if (i.type === 'keyDown' && !i.isAutoRepeat) win.webContents.send('both-key', key); return; }
      const other = alive(views[1 - nth]);
      if (other?.debugger.isAttached()) void other.debugger.sendCommand('Input.dispatchKeyEvent', pressOf(i)).catch(() => undefined);
    });
    // a game stands still in a page that isn't in use, and here both are
    try { page.debugger.attach('1.3'); void page.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined); } catch { /* then only the one they are in hears the keys */ }
    view.setVisible(false);
    win.contentView.addChildView(view);
    void page.loadURL(url).catch(() => undefined);
    return view;
  }
  handle('both-open', async (sessions: string[]): Promise<BothSide[]> => {
    close();
    const mine = nth, two = sessions.slice(0, 2).map(String);
    at = two;
    const [ready, lines] = await Promise.all([Promise.all(two.map((s) => w.start(s).catch((e: Error) => ({ why: e.message })))), Promise.all(two.map((s) => w.folder(s).then(linesIn).catch(() => 0)))]);
    // left again before they ran
    if (mine === nth && w.win() && ready.every((r) => 'url' in r)) views = ready.map((r, i) => show((r as { url: string }).url, i));
    return two.map((s, i) => { const r = ready[i]!; return { session: s, ok: 'url' in r, ...('why' in r ? { why: r.why } : {}), lines: lines[i]! }; });
  });
  handle('both-put', (to: (Place | null)[]) => {
    const keys = views.findIndex((v) => alive(v)?.isFocused());
    places = to;
    lay();
    // the one with the keys went away, so the one that is left gets them
    if (keys >= 0 && !places[keys] && places[1 - keys]) alive(views[1 - keys])?.focus();
  });
  handle('both-again', () => { for (const v of views) alive(v)?.reload(); alive(views[0])?.focus(); });
  handle('both-close', close);
  return {
    /** Someone plays this one now, so its app keeps running. */
    shows: (session: string) => at.includes(session),
    /** A dialog or a menu is open: the games lie on top of the page, so they step aside. */
    cover: (on: boolean) => { covered = on; lay(); },
  };
}
