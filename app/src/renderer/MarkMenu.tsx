import { useEffect, useRef, useState } from 'react';
import type { MapInkNow } from './useMapInk';

/** What the person marked last with their own hand. It gets its buttons until they go on with something else. What was asked for out loud is done already, so it gets none. */
export function useFresh({ ink, ready }: MapInkNow) {
  const [fresh, setFresh] = useState(''), known = useRef<Set<string> | null>(null), drawn = useRef(new Set<string>());
  useEffect(() => {
    if (!ready) return;
    const was = known.current;
    known.current = new Set(ink.marks.map((m) => m.id));
    if (was && ink.marks.some((m) => !was.has(m.id) && !drawn.current.has(m.id))) setFresh('');
  }, [ink.marks, ready]);
  return { fresh, setFresh, byHand: (id: string) => { drawn.current.add(id); setFresh(id); } };
}

/** What can be done with something that was just marked. It stands in the line above the bar, so it never lies over the map. */
export function MarkMenu({ first, others, looking, name, onAsk, onLook, onRemove }: { /** Who looks after what is marked. */ first: string; /** Other marks that wait for an answer. */ others: number; looking: boolean; name: string; onAsk: (all: boolean) => void; onLook: () => void; onRemove: () => void }) {
  return (
    <div className="markmenu" role="group" aria-label={name}>
      <span>{name}</span>
      <button className="main" onClick={() => onAsk(false)}>Ask {first}</button>
      {others > 0 && <button onClick={() => onAsk(true)}>Ask about all {others + 1} marks</button>}
      {!looking && <button title="It reads your project, and leaves a few marks where it sees something" onClick={onLook}>Let the maker look around</button>}
      <button onClick={onRemove}>Remove</button>
    </div>
  );
}
