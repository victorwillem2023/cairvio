import type { Eyes } from './pick';

/** One thing under a mark, as the page knows it. */
export interface Under { label: string; tag: string; selector: string }
/** One line the person drew: where it is, what it lies around, and what is at both its ends, for an arrow. */
export interface Mark { x: number; y: number; box: Record<string, number>; around: Under | null; starts: Under | null; ends: Under | null }

const MOST = 12;

/**
 * Lays a sheet over the app's page to draw on, and leaves the page itself as it is. It gives the marks when they are done, and null
 * when they stop or drew nothing. Like `pick` it runs in the page, so everything it uses stands inside it or comes in with `eyes`.
 */
export function sketch(eyes: Eyes, most = 12): Promise<Mark[] | null> {
  const w = window as Window & { cairvioPick?: { clear: () => void; stop: () => void; done?: () => void; undo?: () => void } };
  w.cairvioPick?.clear();
  return new Promise((give) => {
    const sheet = document.createElement('canvas');
    sheet.style.cssText = 'all:initial;position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;display:block;cursor:crosshair;touch-action:none';
    // a press outside an open menu of the app would close it
    ([...document.querySelectorAll('[popover]:popover-open')].at(-1) ?? document.documentElement).append(sheet);
    // above a dialog of the app too
    try { sheet.popover = 'manual'; sheet.showPopover(); } catch { /* then it lies over the page only */ }
    const pen = sheet.getContext('2d')!;
    let lines: [number, number][][] = [], now: [number, number][] | null = null;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      sheet.width = Math.round(window.innerWidth * dpr); sheet.height = Math.round(window.innerHeight * dpr);
      pen.scale(dpr, dpr);
      pen.lineCap = pen.lineJoin = 'round';
      for (const [color, wide] of [['#fff', 7], ['#ff3b3b', 4]] as const) for (const l of lines) {
        pen.strokeStyle = color; pen.lineWidth = wide;
        pen.beginPath(); pen.moveTo(...l[0]!); for (const p of l) pen.lineTo(...p); pen.stroke();
      }
    };
    const eat = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const at = (e: Event): [number, number] => [(e as PointerEvent).clientX, (e as PointerEvent).clientY];
    const down = (e: Event) => { eat(e); if ((e as PointerEvent).button !== 0 || now) return; now = [at(e)]; lines.push(now); draw(); };
    const move = (e: Event) => { eat(e); if (!now) return; now.push(at(e)); draw(); };
    const up = (e: Event) => { eat(e); now = null; };
    const undo = () => { now = null; lines = lines.slice(0, -1); draw(); };
    const stop = () => { off(); sheet.remove(); give(null); };
    const done = () => {
      off();
      if (!lines.length) { sheet.remove(); give(null); return; }
      // it stays for the picture, and what lies under it can be found again
      sheet.style.pointerEvents = 'none';
      const under = (x: number, y: number): Under | null => { const el = eyes.at(x, y); return el && { label: eyes.label(el), tag: el.tagName.toLowerCase(), selector: eyes.selector(el) }; };
      const marks = lines.slice(-most).map((l): Mark => {
        const xs = l.map((p) => p[0]), ys = l.map((p) => p[1]);
        const left = Math.min(...xs), top = Math.min(...ys), width = Math.max(...xs) - left, height = Math.max(...ys) - top;
        const x = left + width / 2, y = top + height / 2;
        // of all that lies there, the one that fills the mark best is what was meant
        let best: Element | null = eyes.at(x, y), fit = -1;
        for (let el = best; el && el !== document.body; el = el.parentElement) {
          const r = el.getBoundingClientRect();
          const both = Math.max(0, Math.min(r.right, left + width) - Math.max(r.left, left)) * Math.max(0, Math.min(r.bottom, top + height) - Math.max(r.top, top));
          const how = both / (r.width * r.height + width * height - both || 1);
          if (how > fit) { fit = how; best = el; }
        }
        return { x, y, box: { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }, around: best && { label: eyes.label(best), tag: best.tagName.toLowerCase(), selector: eyes.selector(best) }, starts: under(...l[0]!), ends: under(...l.at(-1)!) };
      });
      // the picture is taken after the page has drawn itself once more
      requestAnimationFrame(() => requestAnimationFrame(() => give(marks)));
    };
    const key = (e: Event) => {
      const { key: k, ctrlKey, metaKey } = e as KeyboardEvent;
      if (k === 'Escape') { eat(e); stop(); } else if (k === 'Enter') { eat(e); done(); } else if ((ctrlKey || metaKey) && k.toLowerCase() === 'z') { eat(e); undo(); }
    };
    const on: [string, (e: Event) => void][] = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['keydown', key], ...['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'wheel'].map((n): [string, (e: Event) => void] => [n, eat])];
    const off = () => { for (const [n, f] of on) window.removeEventListener(n, f, true); window.removeEventListener('resize', draw); };
    for (const [n, f] of on) window.addEventListener(n, f, { capture: true, passive: false });
    window.addEventListener('resize', draw);
    draw();
    w.cairvioPick = { clear: () => { off(); sheet.remove(); }, stop, done, undo };
  });
}

/** What the agent reads about it. */
export const sketched = (marks: Mark[]) => ({
  iDrewOnTheApp: 'My lines are red with a white edge in the picture, and they are not part of the app. A circle goes around what I mean, an arrow goes from one thing to another, and written words are what I want.',
  marks: marks.map(({ x: _x, y: _y, ...m }) => m), ...(marks.length === MOST ? { note: 'There can be more lines in the picture than in this list.' } : {}),
});
