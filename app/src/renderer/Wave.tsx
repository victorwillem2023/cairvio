import { useEffect, useRef, useState } from 'react';
import { howFar, shapeOf, useNow, type Shape } from './hear';

/**
 * The real wave of a sound. It fills up in the colours of the logo while `id` plays; without one it never does. `secs`: the whole width stands for so many seconds,
 * so sounds beside each other can be compared; without it the sound fills the width.
 */
export function Wave({ id, mark, get, secs, loop }: { id: string; mark: string; get: () => Promise<Uint8Array>; secs?: number; loop?: boolean }) {
  const at = useRef<HTMLCanvasElement>(null), [shape, setShape] = useState<Shape | null>(null), [seen, setSeen] = useState(false), now = useNow(), on = id !== '' && now === id;
  // a game has hundreds of them, so each is read when it comes into view
  useEffect(() => { const eye = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { setSeen(true); eye.disconnect(); } }, { rootMargin: '200px' }); eye.observe(at.current!); return () => eye.disconnect(); }, []);
  useEffect(() => { if (!seen) return; let here = true; shapeOf(mark, get).then((s) => { if (here) setShape(s); }, () => { if (here) setShape(null); }); return () => { here = false; }; }, [mark, seen]);
  useEffect(() => {
    const c = at.current;
    if (!c || !shape) return;
    let next = 0;
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight, k = Math.min(2, window.devicePixelRatio), g = c.getContext('2d'), css = getComputedStyle(c);
      if (!w || !g) return;
      if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
      const wide = secs ?? shape.secs, step = h > 60 ? 5 : 4, far = on ? howFar() : -1, rim = g.createLinearGradient(0, 0, Math.min(w, w * shape.secs / wide), 0);
      ['--teal', '--sage', '--sand'].forEach((v, i) => rim.addColorStop(i / 2, css.getPropertyValue(v).trim()));
      for (let x = 0; x < w; x += step) {
        let t = x / w * wide / shape.secs;
        if (t >= 1) { if (!loop) break; t %= 1; }
        const high = Math.max(2, Math.min(1, shape.peaks[Math.floor(t * 400)]! / .9) ** .8 * (h - 4));
        g.fillStyle = t <= far ? rim : css.color; g.beginPath(); g.roundRect(x, (h - high) / 2, step - 2, high, 1.5); g.fill();
      }
    };
    const go = () => { draw(); if (on) next = requestAnimationFrame(go); };
    go();
    const sizes = new ResizeObserver(draw); sizes.observe(c);
    return () => { cancelAnimationFrame(next); sizes.disconnect(); };
  }, [shape, on, secs, loop]);
  return <canvas ref={at} className="wave" aria-hidden="true" />;
}
