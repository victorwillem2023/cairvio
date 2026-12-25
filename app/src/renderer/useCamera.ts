import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';

// Moving over something larger than the window: drag it, or come closer with the wheel. What lies on it stays ordinary page.

export interface Camera { x: number; y: number; k: number }
export interface Area { left: number; top: number; right: number; bottom: number }
/** What has to stay free at the sides of the window when everything is shown. */
export interface Free { left: number; top: number; right: number; bottom: number }
const FAR = .22, NEAR = 2;
const within = (k: number) => Math.min(NEAR, Math.max(FAR, k));
/** The camera that shows a whole area, never larger than it was made. */
export function showing(a: Area, width: number, height: number, free: Free): Camera {
  const w = Math.max(80, width - free.left - free.right), h = Math.max(80, height - free.top - free.bottom), k = Math.min(1.1, within(Math.min(w / (a.right - a.left), h / (a.bottom - a.top))));
  return { k, x: free.left + (w - (a.right - a.left) * k) / 2 - a.left * k, y: free.top + (h - (a.bottom - a.top) * k) / 2 - a.top * k };
}
/** Closer or further, with the point under the mouse staying where it is. */
export const zoomed = (c: Camera, by: number, x: number, y: number): Camera => { const k = within(c.k * by); return { k, x: x - (x - c.x) * k / c.k, y: y - (y - c.y) * k / c.k }; };
/** The piece of the world that is in sight, in steps, so a small move draws nothing again. */
export function inSight(c: Camera, width: number, height: number, step = 240): Area {
  const low = (v: number) => Math.floor(v / step) * step - step, high = (v: number) => Math.ceil(v / step) * step + step;
  return { left: low(-c.x / c.k), top: low(-c.y / c.k), right: high((width - c.x) / c.k), bottom: high((height - c.y) / c.k) };
}

/** Where each map was left, for as long as the program is open. */
const left = new Map<string, Camera>();
/** So long one turn of the wheel goes on; within it no second layer is entered. */
const TURN = 260;

/**
 * `name`: which map and layer this is, so it opens where it was left. `whole`: all that lies on it, null while there is nothing yet.
 * `onIn`: the wheel comes closer than close, over this place. `onOut`: it goes further than far.
 */
export function useCamera({ name, whole, free, onIn, onOut }: { name: string; whole: Area | null; free: Free; onIn?: (over: Element) => boolean; onOut?: () => boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [at, setAt] = useState<{ name: string; cam: Camera } | null>(null);
  const cam = at?.name === name ? at.cam : left.get(name) ?? (whole && size.width ? showing(whole, size.width, size.height, free) : null);
  const now = useRef({ name, cam, whole, free, onIn, onOut });
  now.current = { name, cam, whole, free, onIn, onOut };
  const go = useCallback((to: Camera) => { left.set(now.current.name, to); setAt({ name: now.current.name, cam: to }); }, []);
  useLayoutEffect(() => {
    const el = box.current!, measure = () => setSize({ width: el.clientWidth, height: el.clientHeight }), watch = new ResizeObserver(measure);
    measure(); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const el = box.current!;
    let last = 0, spent = false;
    const wheel = (e: WheelEvent) => {
      const { name: on, cam: c, onIn: into, onOut: out } = now.current, over = e.target as Element;
      if (!c || over.closest('[data-still]')) return;
      e.preventDefault();
      if (e.timeStamp - last > TURN) spent = false;
      last = e.timeStamp;
      if (spent) return;
      if ((e.deltaY < 0 && c.k > 1.5 && into?.(over)) || (e.deltaY > 0 && c.k < .34 && out?.())) { spent = true; left.delete(on); setAt(null); return; } // coming back to it shows all of it, not the piece it was left through
      const r = el.getBoundingClientRect();
      go(zoomed(c, Math.exp(-Math.max(-160, Math.min(160, e.deltaY * (e.deltaMode ? 24 : 1))) * .0014), e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [go]);
  const drag = useRef<{ x: number; y: number; cam: Camera; id: number } | null>(null);
  const hold = { // on the box itself, for a drag that begins beside everything that lies on it
    onPointerDown: (e: PointerEvent) => { const c = now.current.cam; if (e.button || !c || (e.target as Element).closest('button, input, textarea, [data-still]')) return; drag.current = { x: e.clientX, y: e.clientY, cam: c, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: (e: PointerEvent) => { const d = drag.current; if (d && d.id === e.pointerId) go({ ...d.cam, x: d.cam.x + e.clientX - d.x, y: d.cam.y + e.clientY - d.y }); },
    onPointerUp: () => { drag.current = null; }, onPointerCancel: () => { drag.current = null; },
  };
  return {
    box: box as RefObject<HTMLDivElement>, cam, size, hold, go,
    world: (cam ? { transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`, '--z': Math.min(1.35, Math.max(1, .82 / cam.k)) } : { visibility: 'hidden' }) as CSSProperties,
    zoom: (by: number) => { if (cam) go(zoomed(cam, by, size.width / 2, size.height / 2)); },
    all: () => { if (whole) go(showing(whole, size.width, size.height, free)); },
    /** Brings a place to the middle. */
    to: (x: number, y: number) => { const k = Math.max(.9, cam?.k ?? 1); go({ k, x: size.width / 2 - x * k, y: size.height / 2 - y * k }); },
  };
}
