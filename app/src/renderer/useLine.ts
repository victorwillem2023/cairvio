import { useRef, useState, type PointerEvent } from 'react';

interface Spot { x: number; y: number }
/** One line drawn by hand, on the ideas board and on the map. `world`: where the pointer is on what they draw on. */
export function useLine(world: (e: { clientX: number; clientY: number }) => Spot) {
  const [line, setLine] = useState<Spot[]>([]), now = useRef<{ line: Spot[]; id: string | null } | null>(null);
  return {
    line,
    stop: () => { now.current = null; setLine([]); },
    down: (e: PointerEvent, id: string | null) => { now.current = { line: [world(e)], id }; },
    move: (e: PointerEvent) => {
      const h = now.current, p = world(e), last = h?.line.at(-1);
      if (!h || !last || Math.hypot(p.x - last.x, p.y - last.y) < 3) return;
      h.line.push(p);
      setLine([...h.line]);
    },
    /** Gives what was only pressed, or null when nothing lies there. Nothing when a line was drawn: that goes to `keep`, and stays in sight until it is kept. */
    up: (keep: (line: Spot[]) => Promise<unknown>): string | null | undefined => {
      const h = now.current;
      now.current = null;
      if (!h) return undefined;
      if (h.line.length < 4) { setLine([]); return h.id; }
      keep(h.line).catch(() => undefined).finally(() => { if (!now.current) setLine([]); });
      return undefined;
    },
  };
}
