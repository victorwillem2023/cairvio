import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { drawnAt, type MapMark } from '../shared/mapink';
import { boxOf } from '../shared/maproom';
import type { Spot } from '../shared/partmap';
import { CARD } from './partlayout';
import type { Camera } from './useCamera';
import type { MapInkNow } from './useMapInk';

/** What the person marked last. It gets its buttons beside it, until they go on with something else. */
export function useFresh({ ink, ready }: MapInkNow) {
  const [fresh, setFresh] = useState(''), known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!ready) return;
    const was = known.current;
    known.current = new Set(ink.marks.map((m) => m.id));
    const added = was && ink.marks.findLast((m) => !was.has(m.id));
    if (added) setFresh(added.by ? '' : added.id);
  }, [ink.marks, ready]);
  return [fresh, setFresh] as const;
}
/** Under what was drawn, not over something else that was drawn, and always whole inside the window. */
export function underMark(m: MapMark, all: readonly MapMark[], spots: Record<string, Spot>, cam: Camera, size: { width: number; height: number }): CSSProperties {
  const cards = m.on.flatMap((k) => { const s = spots[k]; return s ? [{ x: s[0], y: s[1] }, { x: s[0] + CARD.wide, y: s[1] + CARD.high }] : []; });
  const b = boxOf(m.line ? drawnAt(m, spots) : cards) ?? { left: m.at[0], right: m.at[0], top: m.at[1], bottom: m.at[1] };
  let low = b.bottom;
  for (const o of all.flatMap((x) => (x !== m && x.line ? boxOf(drawnAt(x, spots)) ?? [] : [])).sort((x, y) => x.top - y.top)) if (o.left < b.right + 200 && o.right > b.left - 100 && o.top < low + 50 && o.bottom > low) low = o.bottom;
  return { left: Math.max(150, Math.min(size.width - 380, (b.left + b.right) / 2 * cam.k + cam.x)), top: Math.max(12, Math.min(size.height - 60, low * cam.k + cam.y + (m.ring ? 34 : 14))) };
}

/** What can be done with something that was just marked, right beside it. */
export function MarkMenu({ first, others, looking, name, at, onAsk, onLook, onRemove }: { /** Who looks after what is marked. */ first: string; /** Other marks that wait for an answer. */ others: number; looking: boolean; name: string; at: CSSProperties; onAsk: (all: boolean) => void; onLook: () => void; onRemove: () => void }) {
  return (
    <div className="markmenu" data-still style={at} role="group" aria-label={name}>
      <button className="main" onClick={() => onAsk(false)}>Ask {first}</button>
      {others > 0 && <button onClick={() => onAsk(true)}>Ask about all {others + 1} marks</button>}
      {!looking && <button title="It reads your project, and leaves a few marks where it sees something" onClick={onLook}>Let the maker look around</button>}
      <button onClick={onRemove}>Remove</button>
    </div>
  );
}
