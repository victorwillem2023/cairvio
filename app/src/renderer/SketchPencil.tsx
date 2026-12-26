import { useEffect, useMemo, useRef, useState } from 'react';
import { outlineOf } from '../shared/outline';
import { Pencil } from './Pencil';

const FRAME = { wide: 320, tall: 200 }, NS = 'http://www.w3.org/2000/svg';
/** Not drawn by itself. */
const HIDDEN = 'defs, clipPath, mask, pattern, symbol, marker';
interface Way { d: string; turn: DOMMatrix | undefined }
/** The shape that came in last. The sketch is only read: nothing of it is put in the page. */
function newest(art: string): Way | null {
  const svg = new DOMParser().parseFromString(art, 'text/html').querySelector('svg');
  const last = [...(svg?.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, text') ?? [])].findLast((e) => !e.closest(HIDDEN));
  const d = last && outlineOf(last.localName, (trait) => last.getAttribute(trait));
  if (!d) return null;
  let turn: DOMMatrix | undefined;
  for (let e: Element | null = last; e && e !== svg; e = e.parentElement) {
    const own = e instanceof SVGGraphicsElement ? e.transform.baseVal.consolidate()?.matrix : undefined;
    if (own) { const m = new DOMMatrix([own.a, own.b, own.c, own.d, own.e, own.f]); turn = turn ? m.multiply(turn) : m; }
  }
  return { d, turn };
}
/** Once round a shape. */
const ROUND = 900;

/** The pencil of an agent on the sketch it is making: it follows the shape that came in last, until the next one is there. */
export function SketchPencil({ art, hue, zoom }: { art: string; hue: string; zoom: number }) {
  const way = useMemo(() => newest(art), [art]), [at, setAt] = useState<{ x: number; y: number }>(), hand = useRef<{ x: number; y: number } | undefined>(undefined);
  const key = way ? `${way.d} ${way.turn ?? ''}` : '';
  useEffect(() => {
    if (!way || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', way.d);
    const long = path.getTotalLength();
    if (!(long > 0)) return;
    let frame = 0, began = 0;
    const step = (now: number) => {
      began ||= now;
      const on = path.getPointAtLength((((now - began) / ROUND) % 1) * long), p = way.turn ? on.matrixTransform(way.turn) : on;
      // it doesn't leave the paper, and it glides over to the next shape
      const to = { x: Math.max(0, Math.min(FRAME.wide, p.x)), y: Math.max(0, Math.min(FRAME.tall, p.y)) }, was = hand.current ?? to;
      hand.current = { x: was.x + (to.x - was.x) * 0.3, y: was.y + (to.y - was.y) * 0.3 };
      setAt(hand.current);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return <svg className="sketch-pencil" viewBox={`0 0 ${FRAME.wide} ${FRAME.tall}`} aria-hidden="true"><Pencil at={at} hue={hue} zoom={zoom} /></svg>;
}
