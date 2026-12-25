/** What the person did in a page since it opened, so a copy of it can be brought to the same place. It stays in the page and goes with it. */
export type Did = { t: number } & (
  | { is: 'down' | 'move' | 'up'; x: number; y: number; b: number }
  | { is: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { is: 'keydown' | 'keyup'; key: string; text?: string }
  | { is: 'size'; w: number; h: number }
);
/** `over`: too much happened to do it all again. The two stores are as they were when the page had just opened. */
export interface Trail { did: Did[]; over: boolean; local: [string, string][]; own: [string, string][]; /** How big it was then: the same drag turns a view further on a smaller screen. */ size: [number, number] }

/** Runs in the page, in a world of its own: only listens. What is typed in a field for a password is never kept. */
export function follow(most: number): void {
  const w = window as Window & { cairvioTrail?: Trail };
  if (w.cairvioTrail) return;
  const all = (s: Storage): [string, string][] => { try { return Object.entries(s); } catch { return []; } };
  const read = (get: () => Storage) => { try { return all(get()); } catch { return []; } };
  const trail: Trail = w.cairvioTrail = { did: [], over: false, local: read(() => localStorage), own: read(() => sessionStorage), size: [innerWidth, innerHeight] };
  let held = false;
  const add = (d: Did) => {
    if (trail.over) return;
    const last = trail.did.at(-1);
    // where the mouse only passed by counts little: the last place is enough
    if (d.is === 'size' && last?.is === 'size') trail.did.pop();
    if (d.is === 'move' && last?.is === 'move' && (!held || d.t - last.t < 12)) trail.did.pop();
    trail.did.push(d);
    if (trail.did.length > most) { trail.over = true; trail.did = []; }
  };
  const on = <K extends keyof WindowEventMap>(name: K, f: (e: WindowEventMap[K]) => void) => addEventListener(name, (e) => { if (e.isTrusted) f(e); }, { capture: true, passive: true });
  const mouse = (is: 'down' | 'move' | 'up') => (e: PointerEvent) => { if (is !== 'move') held = is === 'down'; add({ is, t: Date.now(), x: e.clientX, y: e.clientY, b: e.button }); };
  on('pointerdown', mouse('down')); on('pointermove', mouse('move')); on('pointerup', mouse('up'));
  on('resize', () => add({ is: 'size', t: Date.now(), w: innerWidth, h: innerHeight }));
  on('wheel', (e) => add({ is: 'wheel', t: Date.now(), x: e.clientX, y: e.clientY, dx: e.deltaX, dy: e.deltaY }));
  const key = (is: 'keydown' | 'keyup') => (e: KeyboardEvent) => {
    const at = e.composedPath()[0];
    if (at instanceof HTMLInputElement && (at.type === 'password' || /pass|cc-|one-time|otp|\bpin\b/i.test(`${at.autocomplete} ${at.name} ${at.id}`))) return;
    add({ is, t: Date.now(), key: e.key, ...(is === 'keydown' && e.key.length === 1 && !e.ctrlKey && !e.metaKey ? { text: e.key } : {}) });
  };
  on('keydown', key('keydown')); on('keyup', key('keyup'));
}
export const TRAIL = `(${follow.toString()})(3000)`;
