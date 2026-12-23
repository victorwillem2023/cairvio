/**
 * The time of a game, in our hands. A playtester that thinks takes seconds for every move, and a game goes on meanwhile: it would only
 * ever see itself lose. So its page gets a clock that stands still while it thinks and runs at normal speed while it plays.
 *
 * It travels as text into the page before the game's own code, so everything it uses must stand inside it. Until `hold` it runs like any
 * other clock, or a game that waits a second at its start would never get there. Sound and workers keep their own time.
 */
export interface GameClock { hold(): void; go(): void; run(ms: number): Promise<number>; now(): number; drawn(): Promise<void> }
export const CLOCK = '__cairvioClock';

export function clockPage(name: string): void {
  type Any = Record<string, any>;
  const w = globalThis as unknown as Any;
  if (w[name]) return;
  const FRAME = 1000 / 60, realFrame = requestAnimationFrame.bind(w), realWait = setTimeout.bind(w), realNow = performance.now.bind(performance), RealDate = Date;
  const start = realNow(), day = RealDate.now();
  let t = 0, last = start, held = false, left = 0, done: (() => void) | null = null, ids = 1;
  const frames = new Map<number, (at: number) => void>(), waits = new Map<number, { at: number; every: number | null; run: () => void }>();

  const fault = (e: unknown) => { if (typeof reportError === 'function') reportError(e); else console.error(e); };
  /** One picture further: first what was waiting, in its own order, then what draws. */
  const step = (ms: number) => {
    const to = t + ms;
    for (let many = 0; many < 2000; many++) {
      let next: [number, { at: number; every: number | null; run: () => void }] | null = null;
      for (const one of waits) if (one[1].at <= to && (!next || one[1].at < next[1].at)) next = one;
      if (!next) break;
      const [id, it] = next;
      t = Math.max(t, it.at);
      if (it.every === null) waits.delete(id); else it.at = t + Math.max(it.every, 1);
      try { it.run(); } catch (e) { fault(e); }
    }
    t = to;
    const now = [...frames.values()];
    frames.clear();
    for (const f of now) try { f(start + t); } catch (e) { fault(e); }
  };
  const pump = () => {
    const now = realNow(), gone = Math.min(now - last, 100);
    // one picture of the game for each sixtieth of a second, however fast the screen is
    if (gone >= FRAME - 1) {
      last = now;
      let more = held ? Math.min(gone, left) : gone;
      if (held) left -= more;
      while (more > 0.01) { const one = Math.min(more, FRAME); step(one); more -= one; }
      if (held && left <= 0.01 && done) { const d = done; done = null; left = 0; d(); }
    }
    // a page nobody looks at is not drawn, and then its frames never come
    let went = false;
    const once = () => { if (!went) { went = true; pump(); } };
    realFrame(once);
    realWait(once, 60);
  };

  const call = (f: unknown, args: unknown[]) => (typeof f === 'function' ? () => { (f as (...a: unknown[]) => void)(...args); } : () => { (0, eval)(String(f)); });
  w.requestAnimationFrame = (f: (at: number) => void) => { frames.set(ids, f); return ids++; };
  w.cancelAnimationFrame = (id: number) => { frames.delete(id); };
  w.setTimeout = (f: unknown, ms?: number, ...a: unknown[]) => { waits.set(ids, { at: t + Math.max(0, Number(ms) || 0), every: null, run: call(f, a) }); return ids++; };
  w.setInterval = (f: unknown, ms?: number, ...a: unknown[]) => { const every = Math.max(1, Number(ms) || 0); waits.set(ids, { at: t + every, every, run: call(f, a) }); return ids++; };
  w.clearTimeout = w.clearInterval = (id: number) => { waits.delete(id); };
  performance.now = () => start + t;
  const wall = () => Math.floor(day + t);
  w.Date = new Proxy(RealDate, {
    construct: (D, a, n) => Reflect.construct(D, a.length ? a : [wall()], n),
    apply: () => new RealDate(wall()).toString(),
    get: (D, k) => (k === 'now' ? wall : Reflect.get(D, k)),
  });
  RealDate.prototype.constructor = w.Date;

  const mine: GameClock = {
    hold: () => { held = true; left = 0; },
    go: () => { held = false; done?.(); done = null; },
    run: (ms) => new Promise((r) => { done?.(); left = ms; done = () => r(t); if (!held || ms <= 0) { done = null; left = 0; r(t); } }),
    now: () => t,
    // the picture of the last step stands on the screen only after the browser drew twice
    drawn: () => new Promise((r) => { const end = () => r(); realFrame(() => realFrame(end)); realWait(end, 120); }),
  };
  Object.defineProperty(w, name, { value: mine });
  pump();
}
export const clockSource = () => `(${clockPage.toString()})(${JSON.stringify(CLOCK)})`;
