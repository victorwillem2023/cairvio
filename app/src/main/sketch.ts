import type { Eyes } from './pick';

/** One thing under a mark, as the page knows it. */
export interface Under { label: string; tag: string; selector: string }
/** One line the person drew: where it is, what it lies around, and what is at both its ends, for an arrow. */
export interface Mark { x: number; y: number; box: Record<string, number>; around: Under | null; starts: Under | null; ends: Under | null }

/**
 * What happens on the sheet, one step at a time. `kept`: how many earlier views with lines on them count; the newest of them can be
 * taken back. `turn`: the person wants to move the app. It holds still until `free`, so a picture of the lines can be taken first.
 */
export type Step = { kept: number } & ({ is: 'turn'; marks: Mark[] } | { is: 'draw' | 'kept' | 'moved' | 'stop' } | { is: 'done'; marks: Mark[] });

const MOST = 12;

/**
 * Lays a sheet over the app's page to draw on, and leaves the page itself as it is. `next` gives what the person does. Lines belong to
 * the view they were drawn on: once the person moves the app under them, they leave the sheet and stay with the picture of that view.
 * Like `pick` it runs in the page, so everything it uses stands inside it or comes in with `eyes`.
 */
export function sketch(eyes: Eyes, most = 12): void {
  const w = window as Window & { cairvioPick?: { clear: () => void; stop: () => void; done?: () => void; undo?: () => void; turn?: () => void; free?: () => void; next?: () => Promise<Step> } };
  w.cairvioPick?.clear();
  const steps: Step[] = [];
  let waits: ((s: Step) => void) | null = null;
  const give = (s: Step) => { if (waits) { waits(s); waits = null; } else steps.push(s); };
  const sheet = document.createElement('canvas');
  sheet.style.cssText = 'all:initial;position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;display:block;cursor:crosshair;touch-action:none';
  /** On top of what the app shows now. A menu or a dialog can have opened or closed while the person moved it. */
  const lay = () => {
    sheet.remove();
    // a press outside an open menu of the app would close it
    ([...document.querySelectorAll('[popover]:popover-open')].at(-1) ?? document.documentElement).append(sheet);
    // above a dialog of the app too
    try { sheet.popover = 'manual'; sheet.showPopover(); } catch { /* then it lies over the page only */ }
  };
  lay();
  const pen = sheet.getContext('2d')!;
  let lines: [number, number][][] = [], now: [number, number][] | null = null;
  /** `asks`: the picture of the lines is being taken; `free`: the app gets the mouse and the keys. */
  let mode: 'draw' | 'asks' | 'free' = 'draw', kept = 0, over = false;
  /** The lines have their picture, and the app didn't move since. */
  let safe = false, byKey = false, back = false, pressed = false;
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
  /** The app moves now, so the lines on it stay behind with their picture. */
  const touched = () => { if (!safe) return; safe = false; lines = []; draw(); give({ is: 'kept', kept }); };
  const toDraw = () => {
    if (mode === 'draw') return;
    // the app hears first that the mouse was let go, or it would go on turning
    if (mode === 'asks' || pressed) { back = true; return; }
    mode = 'draw'; back = byKey = false;
    sheet.style.pointerEvents = 'auto';
    lay();
    // nothing moved: the lines still lie where they were
    if (safe) { safe = false; kept--; }
    give({ is: 'draw', kept });
  };
  const twice = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then));
  /** The app holds still until the lines have their picture. */
  const shoot = () => {
    mode = 'asks';
    sheet.style.pointerEvents = 'none';
    const marks = marksOf();
    twice(() => { if (!over) give({ is: 'turn', marks, kept }); });
  };
  const toTurn = () => { if (mode === 'draw' && !now) shoot(); };
  const free = () => {
    if (mode !== 'asks' || over) return;
    mode = 'free';
    if (lines.length) { safe = true; kept++; }
    // what happens inside a frame can't be seen from here, so it counts as moved
    if (!back && document.querySelectorAll('iframe').length) touched();
    if (back) toDraw();
  };
  const down = (e: Event) => { if (mode === 'free') { pressed = true; touched(); return; } eat(e); if (mode !== 'draw') return; if ((e as PointerEvent).button !== 0 || now) return; now = [at(e)]; lines.push(now); draw(); };
  // some apps look around with the bare mouse
  const move = (e: Event) => { if (mode === 'free') { touched(); return; } eat(e); if (!now) return; now.push(at(e)); draw(); };
  // the app still gets the click that comes after it
  const up = (e: Event) => { if (mode === 'free') { setTimeout(() => { pressed = false; if (back) toDraw(); }); return; } eat(e); now = null; };
  const wheel = (e: Event) => { if (mode === 'free') touched(); else eat(e); };
  const rest = (e: Event) => { if (mode !== 'free') eat(e); };
  /** Without lines on this view, the last view that was kept goes. */
  const undo = () => {
    if (mode === 'asks') return;
    if (safe) { safe = false; kept--; lines = lines.slice(0, -1); draw(); if (lines.length) shoot(); else give({ is: 'kept', kept }); return; }
    now = null;
    if (lines.length) { lines = lines.slice(0, -1); draw(); if (!lines.length) give({ is: 'kept', kept }); } else if (kept) { kept--; give({ is: 'kept', kept }); }
  };
  const stop = () => { if (over) return; over = true; off(); sheet.remove(); give({ is: 'stop', kept }); };
  const done = () => {
    if (over) return;
    over = true;
    off();
    // these lines have their picture already
    if (safe) lines = [];
    if (!lines.length) { sheet.remove(); give(kept ? { is: 'done', marks: [], kept } : { is: 'stop', kept }); return; }
    sheet.style.pointerEvents = 'none';
    const marks = marksOf();
    // the picture is taken after the page has drawn itself once more
    twice(() => give({ is: 'done', marks, kept }));
  };
  /** What lies under the lines. The sheet lets the mouse through while this looks. */
  const marksOf = (): Mark[] => {
    const under = (x: number, y: number): Under | null => { const el = eyes.at(x, y); return el && { label: eyes.label(el), tag: el.tagName.toLowerCase(), selector: eyes.selector(el) }; };
    return lines.slice(-most).map((l): Mark => {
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
  };
  const key = (e: Event) => {
    const { key: k, ctrlKey, metaKey, altKey, repeat } = e as KeyboardEvent;
    const combo = ctrlKey || metaKey || altKey;
    if (k === ' ' && !combo && (mode !== 'free' || byKey)) { eat(e); if (!repeat && mode === 'draw' && !now) { byKey = true; toTurn(); } return; }
    if (mode === 'free') {
      if (k === 'Escape') { eat(e); toDraw(); } else if (!/^(?:Shift|Control|Alt|Meta)$/.test(k)) touched();
      return;
    }
    if (k === 'Escape') { eat(e); stop(); } else if (k === 'Enter') { eat(e); done(); } else if ((ctrlKey || metaKey) && k.toLowerCase() === 'z') { eat(e); undo(); }
    // a key can walk or turn too, and then the lines would point at something else
    else if (!combo) eat(e);
  };
  const keyUp = (e: Event) => { if (byKey && (e as KeyboardEvent).key === ' ') { eat(e); toDraw(); } };
  // the space bar can be let go in another window
  const lost = () => {
    pressed = false;
    // a press in a frame of the app: they are turning that now, and the bar takes them back
    if (mode === 'free' && document.activeElement?.tagName === 'IFRAME') { byKey = false; return; }
    if (byKey || back) toDraw();
  };
  let size = `${window.innerWidth} ${window.innerHeight}`;
  const sized = () => {
    const is = `${window.innerWidth} ${window.innerHeight}`;
    if (is !== size) { size = is; if (safe) touched(); else if (lines.length) give({ is: 'moved', kept }); }
    draw();
  };
  const on: [string, (e: Event) => void][] = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['keydown', key], ['keyup', keyUp], ['wheel', wheel], ...['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend'].map((n): [string, (e: Event) => void] => [n, rest])];
  const off = () => { for (const [n, f] of on) window.removeEventListener(n, f, true); window.removeEventListener('resize', sized); window.removeEventListener('blur', lost); };
  for (const [n, f] of on) window.addEventListener(n, f, { capture: true, passive: false });
  window.addEventListener('resize', sized);
  window.addEventListener('blur', lost);
  draw();
  w.cairvioPick = {
    clear: () => { over = true; off(); sheet.remove(); }, stop, done, undo, free,
    turn: () => { if (mode === 'draw') toTurn(); else { byKey = false; toDraw(); } },
    next: () => new Promise((then) => { const s = steps.shift(); if (s) then(s); else waits = then; }),
  };
}

/** One view the person drew on. `picture`: the end of the name of its file, when there are more. */
export interface Drew { page?: string; picture?: string; marks: Mark[]; moved?: boolean }
const listed = ({ marks, page, picture, moved }: Drew) => ({
  ...(picture ? { picture } : {}), ...(page ? { page } : {}),
  marks: marks.map(({ x: _x, y: _y, ...m }) => m), ...(marks.length === MOST ? { note: 'There can be more lines in the picture than in this list.' } : {}),
  ...(moved ? { careful: 'The app changed size after I began to draw, so my lines can lie a little beside what I mean. Ask me when it isn’t clear.' } : {}),
});

/** What the agent reads about it. With more views, each has its own picture and its own lines. */
export const sketched = (views: Drew[]) => ({
  iDrewOnTheApp: 'My lines are red with a white edge in the picture, and they are not part of the app. A circle goes around what I mean, an arrow goes from one thing to another, and written words are what I want.',
  ...(views.length === 1 ? listed(views[0]!) : { iTurnedTheAppBetween: 'I drew on more than one view of it. Each view has its own picture, in this order, and lines belong only to the picture they are in.', views: views.map(listed) }),
});
