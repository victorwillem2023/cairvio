import { useEffect, useRef, type RefObject } from 'react';

/** Going into a picture and out of it again with the wheel, two fingers or Escape, so the window feels like one drawing you come closer to. */
export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FAR = 90, PAUSE = 260;
/** What lies over the page takes Escape for itself. */
const OVER = 'dialog[open], [role="dialog"], :popover-open';

/** Whether the wheel has something to scroll here. Then it scrolls, and only a pinch goes in or out. */
const scrolls = (el: Element | null): boolean => Boolean(el && ((el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) || scrolls(el.parentElement)));

/**
 * `into` gets what lies under the pointer, the nearest thing with `data-zoom`. `view`: which picture stands there now. Each time it
 * changes the new one comes from where the person pressed, or falls back to it.
 */
export function useZoom<T extends HTMLElement>(view: { key: string; deep: number }, into: ((zoom: string) => void) | null, out: (() => void) | null): RefObject<T | null> {
  const room = useRef<T>(null);
  const now = useRef({ into, out });
  now.current = { into, out };
  const was = useRef(view), from = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const el = room.current;
    const before = was.current;
    was.current = view;
    if (!el || before.key === view.key) return;
    if (view.deep > before.deep) el.scrollTop = 0;
    if (before.deep === view.deep || still()) return;
    const box = el.getBoundingClientRect(), p = from.current;
    const origin = p ? `${p.x - box.left}px ${p.y - box.top}px` : '50% 30%';
    el.animate([{ transform: `scale(${view.deep > before.deep ? 0.55 : 1.35})`, opacity: 0, transformOrigin: origin }, { transform: 'none', opacity: 1, transformOrigin: origin }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }, [view.key, view.deep]);
  useEffect(() => {
    const el = room.current;
    if (!el) return;
    let sum = 0, last = 0, rest = 0;
    const wheel = (e: WheelEvent) => {
      // sideways is for a long line of code or a wide map
      if (!e.ctrlKey && (e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || scrolls(e.target as Element))) return;
      e.preventDefault();
      const t = e.timeStamp;
      // what is left of the push that brought them here doesn't take them further
      if (t < rest) { rest = Math.max(rest, t + 120); return; }
      if (t - last > PAUSE || Math.sign(sum) !== Math.sign(e.deltaY)) sum = 0;
      last = t;
      sum += e.deltaY * (e.ctrlKey ? 4 : 1);
      if (Math.abs(sum) < FAR) return;
      const zoom = (e.target as Element).closest('[data-zoom]')?.getAttribute('data-zoom');
      const go = sum < 0 ? (zoom !== null && zoom !== undefined && now.current.into ? () => now.current.into!(zoom) : null) : now.current.out;
      sum = 0;
      if (!go) return;
      from.current = { x: e.clientX, y: e.clientY };
      rest = t + 400;
      go();
    };
    const down = (e: PointerEvent) => { from.current = { x: e.clientX, y: e.clientY }; };
    const key = (e: KeyboardEvent) => {
      const t = e.target as Element;
      if (e.key !== 'Escape' || e.defaultPrevented || !now.current.out || t.closest('input, textarea') || document.querySelector(OVER)) return;
      if (t !== document.body && !el.parentElement!.contains(t)) return;
      from.current = null;
      now.current.out();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, []);
  return room;
}
