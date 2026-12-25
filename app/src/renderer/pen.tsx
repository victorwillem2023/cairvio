import { useCallback, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { meant, pathOf, pointsOf, ringed, toLine, type Lying } from '../shared/ink';
import { WIDE, type Spot, type Storm as Board } from '../shared/storm';
import { Icon } from './Icon';
import { pictured } from './drawn-picture';
import { Thread } from './WallCard';

const { cairvio } = window;
interface Use { project: string; board: Board | null; stage: RefObject<HTMLDivElement | null>; world: (e: { clientX: number; clientY: number }) => Spot; run: (what: Promise<unknown>) => Promise<unknown>; /** They went round these. */ onRing: (ids: string[]) => void }

/** The pen on the ideas board: a circle, a line between two, or a drawing on one. What it means, meant() decides. */
export function usePen({ project, board, stage, world, run, onRing }: Use) {
  const [on, setOn] = useState(false), [line, setLine] = useState<Spot[]>([]);
  /** What was drawn since the pen was taken, so the last one can be taken back. */
  const [did, setDid] = useState<(() => Promise<unknown>)[]>([]);
  const now = useRef<{ line: Spot[]; id: string | null } | null>(null);
  const marks = board?.marks ?? [], ties = board?.ties ?? [], at = new Map((board?.thoughts ?? []).map((t) => [t.id, t]));
  /** How the cards really lie there, not how tall they are thought to be. */
  const lying = (): Lying[] => [...(stage.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].flatMap((e) => { const t = at.get(e.dataset.id!); return t ? [{ id: t.id, x: t.x, y: t.y, wide: e.offsetWidth, tall: e.offsetHeight }] : []; });
  const drawnOn = (id: string) => marks.some((m) => m.on === id && !m.ring);

  const stop = () => { now.current = null; setLine([]); };
  const down = (e: PointerEvent, id: string | null) => { now.current = { line: [world(e)], id }; };
  const move = (e: PointerEvent) => {
    const h = now.current, p = world(e), last = h?.line.at(-1);
    if (!h || !last || Math.hypot(p.x - last.x, p.y - last.y) < 3) return;
    h.line.push(p);
    setLine([...h.line]);
  };
  const draw = async (points: Spot[]) => {
    const cards = lying(), m = meant(points, cards);
    if (m.as === 'tie') {
      await cairvio.storm.tie(project, m.a, m.b, true);
      return setDid((d) => [...d, () => cairvio.storm.tie(project, m.a, m.b, false)]);
    }
    const ids = m.as === 'ring' ? m.ids : [], only = m.as === 'ink' ? m.on : ids.length === 1 ? ids[0] : undefined;
    const id = await cairvio.storm.mark(project, { line: toLine(points, only ? at.get(only) : undefined), ...(only ? { on: only } : {}), ...(ids.length ? { ring: true as const } : {}) }, ids);
    setDid((d) => [...d, () => cairvio.storm.unmark(project, [id])]);
    // a question isn't an idea to go on with, unless it is the only one
    const ideas = ids.filter((x) => !at.get(x)!.asks);
    if (ids.length || only) onRing(ideas.length ? ideas : [ids[0] ?? only!]);
  };
  /** Gives what was only pressed, or null for the board itself. Nothing when a line was drawn. */
  const up = (): string | null | undefined => {
    const h = now.current;
    now.current = null;
    if (!h) return undefined;
    if (h.line.length < 4) { setLine([]); return h.id; }
    // the line stays in sight until it is kept
    run(draw(h.line)).catch(() => undefined).finally(() => { if (!now.current) setLine([]); });
    return undefined;
  };
  const back = () => { const last = did.at(-1); if (!last) return; setDid((d) => d.slice(0, -1)); run(last()); };
  const rub = (id: string) => { run(cairvio.storm.unmark(project, marks.filter((m) => m.on === id && !m.ring).map((m) => m.id))); };
  /** These thoughts as they hang there with what was drawn on them. Nothing when nobody drew on them. */
  const seen = useCallback(async (ids: string[]) => {
    const drawn = ids.some(drawnOn);
    return drawn ? pictured(lying().filter((c) => ids.includes(c.id)), at, marks.filter((m) => m.on && !m.ring && ids.includes(m.on))) : undefined;
  }, [board]);
  const off = () => { stop(); setOn(false); setDid([]); };

  const cards = marks.some((m) => m.ring && !m.on) ? lying() : [];
  const layer = <svg className="pen" aria-hidden="true" width="1" height="1">
    {ties.map(([a, b]) => { const [x, y] = [at.get(a), at.get(b)]; return x && y && <Thread key={`${a} ${b}`} a={x} b={y} wide={WIDE} />; })}
    {/* a circle round nothing says nothing anymore */}
    {marks.filter((m) => (m.on ? at.has(m.on) : !m.ring || !cards.length || ringed(m, cards).length > 0)).map((m) => <path key={m.id} d={pathOf(pointsOf(m, m.on ? at.get(m.on) : undefined))} />)}
    {line.length > 1 && <path d={pathOf(line)} />}
  </svg>;
  const buttons = <>
    <button className="button quiet" aria-pressed={on} disabled={!at.size} onClick={() => (on ? off() : setOn(true))}><Icon name="change" size={14} />Draw</button>
    {on && did.length > 0 && <button className="button quiet" onClick={back}><Icon name="undo" size={14} />Take back</button>}
  </>;
  return { on, off, stop, down, move, up, rub, seen, drawnOn, layer, buttons };
}
