import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './pencil.css';

// The one pencil of Cairvio: whoever draws, wherever it is, you see it move along the line. It stands in an svg, and its size is that of
// the screen, however far the map or the board is zoomed.

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
interface Point { x: number; y: number }
interface Held { /** The colour of whoever holds it. */ hue: string; /** How far what it draws on is zoomed. */ zoom?: number }

/** Its tip stands on (0, 0). The body has the facets and the rim of Cairvio's stones. */
const Shape = () => <g className="pencil-shape" transform="scale(1.25)">
  <circle className="pencil-glow" r="9" />
  <g className="pencil-body">
    <path d="M-7-17V-51a7 5 0 0 1 14 0V-17L0 0z" className="pencil-edge" />
    <path d="M-7-17L-3-7H3L7-17l-3.500 1.500L0-17l-3.500 1.500z" fill="#ecdcc0" />
    <path d="M-3-7L0 0 3-7z" fill="var(--hue)" />
    <path d="M-7-17V-46h4.500v30z" fill="#52616f" /><path d="M-2.500-16V-46h5v30L0-17z" fill="#3a4856" /><path d="M2.500-16V-46H7v29z" fill="#26323f" />
    <path d="M-7-46h14v-3.500h-14z" fill="#45d3bf" /><path d="M-7-49.500h14V-51a7 5 0 0 0-14 0z" fill="#cf8f48" />
    <path d="M-7-17V-46" stroke="#3cc4b4" strokeWidth="1.200" /><path d="M7-17V-46" stroke="#bd9358" strokeWidth="1.200" />
  </g>
  <g className="pencil-sparks"><circle r="1.800" /><circle r="1.400" /><circle r="1.600" /></g>
</g>;
const lies = ({ x, y }: Point, zoom: number) => `translate(${x} ${y}) scale(${1 / zoom})`;

/** The pencil in the hand of the person: its tip is where they draw now. */
export function Pencil({ at, hue, zoom = 1 }: Held & { at: Point | undefined }) {
  return at && !still() ? <g className="pencil writes" style={{ '--hue': hue } as CSSProperties} transform={lies(at, zoom)}><Shape /></g> : null;
}

/** So long it takes at least and at most, and this many milliseconds for each point of the line. */
const PACE = { least: 550, most: 1700, each: 1.7 };
/**
 * A line that draws itself, with the pencil at its end. For what nobody drew by hand here: an agent, or something that was said out loud.
 * It lies there at once for who wants no movement.
 */
export function DrawnLine({ d, hue, zoom = 1, className, onDone }: Held & { /** It is drawn. */ onDone?: () => void; d: string; className?: string | undefined }) {
  const line = useRef<SVGPathElement>(null), pencil = useRef<SVGGElement>(null), wide = useRef(zoom), [done, setDone] = useState(still);
  wide.current = zoom;
  useEffect(() => {
    const path = line.current;
    if (done || !path) { onDone?.(); return; }
    const long = path.getTotalLength(), lasts = Math.min(PACE.most, Math.max(PACE.least, long * PACE.each));
    let frame = 0, began = 0;
    const step = (now: number) => {
      began ||= now;
      const part = Math.min(1, (now - began) / lasts), far = long * (part < .5 ? 2 * part * part : 1 - 2 * (1 - part) ** 2);
      path.style.strokeDasharray = `${far} ${long + 1}`;
      pencil.current?.setAttribute('transform', lies(path.getPointAtLength(far), wide.current));
      if (part < 1) frame = requestAnimationFrame(step); else { path.style.strokeDasharray = ''; setDone(true); onDone?.(); }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <>
    <path ref={line} className={className} d={d} style={{ stroke: hue, ...(done ? {} : { strokeDasharray: '0 99999' }) }} />
    {!done && <g ref={pencil} className="pencil writes" style={{ '--hue': hue } as CSSProperties}><Shape /></g>}
  </>;
}
