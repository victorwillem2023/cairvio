import type { Storm, Spot } from '../shared/storm';
import { fitted, ringLine, signLine } from '../shared/sign-lines';
import { drawItself, useHands, type Done } from './hands';
import type { usePen } from './pen';

const { cairvio } = window;
interface Use { project: string; /** A board without a project. */ own: boolean; board: Storm | null; picked: string[]; pen: ReturnType<typeof usePen>; onPick: (ids: string[]) => void; onThink: (id: string) => void; onAll: () => void; onZoom: (by: number) => void; middle: () => Spot }
const STEP = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;

/** What can be said out loud on the ideas board. Nothing here asks an agent, unless the person says that. */
export function useStormHands({ project, own, board, picked, pen, onPick, onThink, onAll, onZoom, middle }: Use) {
  const { storm } = cairvio, all = board?.thoughts ?? [], of = (id: string) => all.find((t) => t.id === id)!;
  const name = (id: string) => `“${of(id).text}”`, names = (ids: string[]) => ids.map(name).join(' and ');
  const card = (id: string) => pen.lying().find((c) => c.id === id) ?? { ...of(id), wide: 200, tall: 120 };
  const mark = async (on: string, line: number[], round: string[] = []) => storm.mark(project, { line: drawItself(line), on, ...(round.length ? { ring: true as const } : {}) }, round);
  const rub = (ids: string[]) => () => storm.unmark(project, ids);
  const move = async (id: string, to: Spot): Promise<Done> => { const { x, y } = of(id); await storm.move(project, id, to); return { say: `Moved ${name(id)}`, undo: () => storm.move(project, id, { x, y }) }; };
  useHands(!board ? null : {
    things: all.map((t) => ({ id: t.id, name: t.text, ...(t.more ? { also: [t.more.split(' ').slice(0, 8).join(' ')] } : {}) })), picked,
    can: {
      ring: async (d) => { const ids = await Promise.all(d.on.map((id) => mark(id, ringLine(card(id)), [id]))); onPick(d.on); return { say: `Circled ${names(d.on)}`, undo: rub(ids) }; },
      tie: async (d) => { await storm.tie(project, d.a, d.b, true); return { say: `Connected ${name(d.a)} with ${name(d.b)}`, undo: () => storm.tie(project, d.a, d.b, false) }; },
      sign: async (d) => ({ say: `Drew a ${d.sign} on ${name(d.on)}`, undo: rub([await mark(d.on, signLine(d.sign, { wide: card(d.on).wide, tall: card(d.on).tall }))]) }),
      draw: async (d) => { const on = d.on ?? picked[0]; if (!on) throw Error('Say on which idea, like “draw a boat on the lantern”.'); if (own) throw Error('Drawing needs a project.'); const c = card(on), line = await cairvio.hear.draw(project, d.text); return { say: `Drew it on ${name(on)}`, undo: rub([await mark(on, fitted(line, c.wide - 100, c.tall - 90, 110))]) }; },
      note: async (d) => { await storm.note(project, d.on, d.text); return { say: `Your note is on ${name(d.on)}`, undo: () => storm.note(project, d.on, d.text) }; },
      idea: async (d) => { const id = await storm.add(project, d.text, middle()); return { say: 'It hangs on the board. Say “think about it” to let the three think along', undo: () => storm.drop(project, id) }; },
      keep: async (d) => { await storm.keep(project, d.on, true); return { say: `You keep ${name(d.on)}`, undo: () => storm.keep(project, d.on, false) }; },
      drop: async (d) => { const says = `Dropped ${name(d.on)}`; await storm.drop(project, d.on); return { say: says, undo: () => storm.undrop(project) }; },
      move: (d) => { const t = of(d.on); if ('by' in d.to) { const o = card(d.to.by); return move(d.on, { x: o.x + (t.x < o.x ? -1 : 1) * (o.wide + 30), y: o.y }); } const [x, y] = STEP[d.to.way]; return move(d.on, { x: t.x + x * 230, y: t.y + y * 170 }); },
      pick: (d) => { onPick(d.on); return { say: `This is ${names(d.on)}`, undo: () => onPick([]) }; },
      think: (d) => { onThink(d.on[0]!); return { say: `They think about ${name(d.on[0]!)}`, undo: () => storm.stop(project) }; },
      zoom: (d) => { if (d.to === 'all') onAll(); else onZoom(d.to === 'in' ? 1.4 : 1 / 1.4); return { say: d.to === 'all' ? 'This is all of it' : d.to === 'in' ? 'Closer' : 'Further away' }; },
    },
  });
}
