import type { BrowserWindow, NativeImage, WebContents } from 'electron';
import { differs } from './shoot';
import type { Did } from './trail';

const rest = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The copy the moves are done in. */
interface Moved { page: WebContents; gone(): boolean; shot(): Promise<NativeImage | null>; key(way: 'down' | 'up', key: string, text?: string): void; fit: Fit }

/** Gives the copy a size in the page's own measures, or without one its own size again. */
export type Fit = (w?: number, h?: number) => Promise<void>;
export function fitted(win: BrowserWindow, own: { width: number; height: number }, zoom: number): Fit {
  let now = own;
  // what a page says about its size is rounded: a pixel or two beside the real one is the real one
  const side = (css: number | undefined, real: number) => { const n = css === undefined ? real : Math.max(200, Math.round(css * zoom)); return Math.abs(n - real) <= 2 ? real : n; };
  return async (w, h) => {
    const to = { width: side(w, own.width), height: side(h, own.height) };
    if (win.isDestroyed() || (to.width === now.width && to.height === now.height)) return;
    now = to;
    win.setContentSize(to.width, to.height);
    await rest(300);
  };
}

/** How far a picture is from theirs. An app can need a moment to draw itself again after its size changed. */
export async function settled(off: () => Promise<number>, enough: number, signal: AbortSignal): Promise<number> {
  let best = await off();
  for (let i = 0; i < 8 && best >= enough && !signal.aborted; i++) { await rest(300); best = Math.min(best, await off()); }
  return best;
}

/** The person's own moves once more: the drags at their own pace, the waiting in between cut short. */
export async function replay(did: Did[], zoom: number, signal: AbortSignal, copy: Moved): Promise<void> {
  const c = copy.page, until = Date.now() + 20_000;
  let last = did[0]?.t ?? 0, held: 'left' | 'right' | 'middle' | null = null;
  for (const d of did) {
    if (signal.aborted || Date.now() > until || copy.gone()) return;
    const gap = Math.min(d.t - last, held ? 60 : 150);
    last = d.t;
    if (gap > 2) await rest(gap);
    if (d.is === 'size') { await still(signal, copy); await copy.fit(d.w, d.h); continue; }
    if ('key' in d) { copy.key(d.is === 'keydown' ? 'down' : 'up', d.key, d.text); continue; }
    const x = Math.round(d.x * zoom), y = Math.round(d.y * zoom);
    if ('dx' in d) { c.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: -d.dx * zoom, deltaY: -d.dy * zoom, canScroll: true }); continue; }
    const button = d.b === 2 ? 'right' as const : d.b === 1 ? 'middle' as const : 'left' as const;
    if (d.is === 'move') c.sendInputEvent({ type: 'mouseMove', x, y, ...(held ? { button: held, modifiers: [`${held}buttondown` as const] } : {}) });
    else { held = d.is === 'down' ? button : null; c.sendInputEvent({ type: d.is === 'down' ? 'mouseDown' : 'mouseUp', x, y, button, clickCount: 1 }); }
  }
  await still(signal, copy);
}

/** A view that was turned glides on for a while. */
async function still(signal: AbortSignal, copy: Moved) {
  let was = await copy.shot();
  for (let i = 0; i < 10 && was && !signal.aborted; i++) { await rest(300); const now = await copy.shot(); if (!now || differs(was, now) < 24) break; was = now; }
}
