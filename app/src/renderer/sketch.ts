import { useSyncExternalStore } from 'react';
import type { Drawing } from '../shared/strokes';
import { changed } from './times';

// What is being drawn now by an agent, as it comes in. The window shows it at the pace the person picked, and never makes them wait for it.

export type Pace = 'now' | 'fast' | 'calm';
export const PACES: { id: Pace; name: string; also: string[] }[] = [{ id: 'now', name: 'At once', also: ['off', 'just show it', 'no pencil'] }, { id: 'fast', name: 'Fast', also: ['on', 'normal', 'quick', 'faster'] }, { id: 'calm', name: 'Calm', also: ['slow', 'slower'] }];
const KEY = 'draw-pace';
export const paceNow = (): Pace => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'now'; const p = localStorage.getItem(KEY); return p === 'now' || p === 'calm' ? p : 'fast'; };
/** What the person picked, also when their computer asks for less movement. */
export const pacePicked = (): Pace => { const p = localStorage.getItem(KEY); return p === 'now' || p === 'calm' ? p : 'fast'; };
export const setPace = (p: Pace) => { localStorage.setItem(KEY, p); window.dispatchEvent(new Event('settings-said')); };

/** One drawing on its way. `line`: on the page it is drawn on. */
export interface Sketch extends Drawing { n: number; /** All of it came in. `as`: how it is kept, so the kept one doesn't show beside it. */ as?: string }
let all: readonly Sketch[] = [], count = 0, hurry = 0;
const tells = new Set<() => void>(), put = (next: readonly Sketch[]) => { all = next; for (const f of tells) f(); };
export const useSketches = () => useSyncExternalStore((f) => { tells.add(f); return () => { tells.delete(f); }; }, () => all);
/** Goes up when the person goes on with something else: what is still being drawn is finished right away. */
export const hurried = () => hurry;
export const finishDrawing = () => { hurry++; };
export const gone = (n: number) => put(all.filter((s) => s.n !== n));

/** Lets something be drawn. `at`: where the line comes to lie. */
export async function sketched(words: string, at: (line: number[]) => number[], anew = false): Promise<Drawing & { keep: (as: number[]) => void; drop: () => void }> {
  const { hear } = window.cairvio, n = ++count, show = (d: Drawing) => { changed(); put([...all.filter((s) => s.n !== n), { ...d, n, line: at(d.line) }]); };
  const off = hear.onDrawn((now) => { if (now.n === n) show(now); });
  try {
    const d = await hear.draw(words, n, anew);
    show(d);
    return { ...d, keep: (as) => put(all.map((s) => (s.n === n ? { ...s, as: as.join() } : s))), drop: () => gone(n) };
  } catch (e) { gone(n); throw e; } finally { off(); }
}
