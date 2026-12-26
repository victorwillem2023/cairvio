import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

const PLACE = 'how wide the talk is';
/** The same as in the styles: less than this and one of the two can't be used anymore. */
const TALK = 300, APP = 360;
const STEP = 24;

/** How wide the person made the talk beside the app. It is the same for every session. */
const kept = () => { try { return Number(localStorage.getItem(PLACE)) || 0; } catch { return 0; } };
const keep = (wide: number) => { try { if (wide) localStorage.setItem(PLACE, String(wide)); else localStorage.removeItem(PLACE); } catch { /* full: then it holds until the app is closed */ } };

export const talkWide = (): CSSProperties => { const wide = kept(); return (wide ? { '--talk': `${wide}px` } : {}) as CSSProperties; };

/** The line between the talk and the app beside it. Drag it, or use the arrow keys; a double click puts it back. */
export function Divider() {
  const line = useRef<HTMLDivElement>(null);
  /** From the pointer to the edge of the talk, while it is dragged. */
  const off = useRef<number | null>(null);
  const talk = () => line.current!.previousElementSibling!.getBoundingClientRect();
  const put = (wide: number) => {
    const both = line.current!.parentElement!;
    const to = Math.round(Math.max(TALK, Math.min(wide, both.clientWidth - APP)));
    both.style.setProperty('--talk', `${to}px`);
    return to;
  };
  const back = () => { line.current!.parentElement!.style.removeProperty('--talk'); keep(0); };
  const down = (e: PointerEvent<HTMLDivElement>) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); off.current = talk().right - e.clientX; };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (off.current !== null) put(e.clientX + off.current - talk().left); };
  const up = () => { if (off.current === null) return; off.current = null; if (line.current!.parentElement!.style.getPropertyValue('--talk')) keep(Math.round(talk().width)); };
  const key = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -STEP : e.key === 'ArrowRight' ? STEP : 0;
    if (e.key === 'Home') back(); else if (by) keep(put(talk().width + by)); else return;
    e.preventDefault();
  };
  return <div ref={line} className="divider" role="separator" aria-orientation="vertical" aria-label="How wide the talk is" title="Drag to make the talk or the app wider. Double-click puts it back." tabIndex={0} aria-keyshortcuts="ArrowLeft ArrowRight"
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onLostPointerCapture={up} onDoubleClick={back} onKeyDown={key} />;
}
