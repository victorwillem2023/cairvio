import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ClipFacts } from '../shared/clip';
import './clip.css';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Plays a film that a game engine made. `frame`: this picture and no other, set from outside; with `onFrame` the person turns through the
 * pictures by dragging, or with the arrow keys.
 */
export function Clip({ src, facts, alt, frame, onFrame }: { src: string; facts: ClipFacts; alt: string; frame?: number; onFrame?: (frame: number) => void }) {
  const { frames, columns, width, height, fps, poster = 0 } = facts;
  const [at, setAt] = useState(poster);
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; frame: number }>(undefined);
  const plays = frame === undefined;
  useEffect(() => {
    if (!plays) return;
    if (still()) { setAt(poster); return; }
    let timer: number | undefined;
    // what is out of sight stands still
    const see = new IntersectionObserver(([e]) => {
      clearInterval(timer);
      if (e!.isIntersecting) timer = window.setInterval(() => setAt((n) => (n + 1) % frames), 1000 / fps);
    });
    see.observe(box.current!);
    return () => { see.disconnect(); clearInterval(timer); };
  }, [src, plays, frames, fps, poster]);
  const now = Math.min(frames - 1, Math.max(0, frame ?? at)), rows = Math.ceil(frames / columns), part = (n: number, of: number) => (of > 1 ? (n / (of - 1)) * 100 : 0);
  const turn = (to: number) => onFrame?.(((to % frames) + frames) % frames);
  const hands = onFrame && {
    role: 'slider', tabIndex: 0, 'aria-label': alt, 'aria-valuemin': 1, 'aria-valuemax': frames, 'aria-valuenow': now + 1,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, frame: now }; },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => { if (from.current) turn(from.current.frame + Math.round(((e.clientX - from.current.x) / e.currentTarget.clientWidth) * frames)); },
    onPointerUp: () => { from.current = undefined; }, onPointerCancel: () => { from.current = undefined; },
    onKeyDown: (e: KeyboardEvent) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); turn(now + by); } },
  };
  return <div ref={box} className={`clip ${onFrame ? 'turns' : ''}`} {...(hands ?? { role: 'img', 'aria-label': alt })} style={{ aspectRatio: `${width} / ${height}`, backgroundImage: `url("${src}")`, backgroundSize: `${columns * 100}% ${rows * 100}%`, backgroundPosition: `${part(now % columns, columns)}% ${part(Math.floor(now / columns), rows)}%` }} />;
}
