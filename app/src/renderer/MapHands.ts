import { useRef } from 'react';
import { drawnAt, type MapMark, type NewMark } from '../shared/mapink';
import { arrowLine, boxOf, freeSpot, middleOf, scaled, shifted, type Box } from '../shared/maproom';
import { kindName, type Spot } from '../shared/partmap';
import type { Piece } from '../shared/rounds';
import { helperName, rolesNow, type Helper } from '../shared/roles';
import { fitted, signLine } from '../shared/sign-lines';
import type { Named } from '../shared/sounds-like';
import type { Way } from '../shared/spoken';
import { drawItself, useHands, type Done } from './hands';
import { mineOf } from './MapInk';
import { areaOf, CARD } from './partlayout';
import type { useCamera } from './useCamera';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
interface Use {
  map: PartMapNow; here: readonly Piece[]; spots: Record<string, Spot>; layer: string; /** The card they picked. */ picked: string; camera: ReturnType<typeof useCamera>; onPick: (key: string) => void;
  /** Opens what is said on a mark. */ onOpen: (mark: string) => void; /** Opens the page of a part. */ onPage: (key: string) => void;
  /** To a part and what is inside, or one layer up. */ onLayer: (key: string) => void; onUp: () => boolean;
  /** Puts one part in another, and gives the way back. */ onNest: (key: string, into: string) => Promise<(() => unknown) | undefined>;
}
const STEP: Record<Way, Spot> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }, SIZE = 180;
/** What was drawn, by the word it was asked for with. A drawing that was made by hand has no name but “drawing”. */
const words = new Map<string, string>();
const GROUP = 'group ', MARK = 'mark ';

/** What can be said out loud on the map. Everything goes the way it goes by hand. */
export function useMapHands({ map, here, spots, layer, picked, camera, onPick, onOpen, onPage, onLayer, onUp, onNest }: Use) {
  const { ink } = map, now = useRef({ spots, marks: ink.ink.marks });
  now.current = { spots, marks: ink.ink.marks };
  const lies = new Set(here.map((p) => p.key)), groups = map.kinds.map(([id, name]) => ({ id, name: kindName(id, map.kinds) || name, keys: here.filter((p) => p.kind === id).map((p) => p.key) })).filter((g) => g.keys.length);
  const onThis = (m: MapMark) => Boolean(m.line ?? m.ring) && (m.on.length ? m.on.some((k) => lies.has(k)) : m.layer === layer), wordOf = (m: MapMark) => words.get(m.id) ?? (m.ring ? 'circle' : 'drawing');
  /** With two boats, the last one is the new boat. */
  const which = (m: MapMark) => { const same = now.current.marks.filter((x) => onThis(x) && wordOf(x) === wordOf(m)); return same.length > 1 && same.at(-1) === m ? `new ${wordOf(m)}` : wordOf(m); };
  const partName = (key: string) => map.looked.of.get(key)?.name ?? '';
  const marks: Named[] = ink.ink.marks.filter(onThis).map((m) => { const word = wordOf(m), on = m.on.map(partName).filter(Boolean); return { id: MARK + m.id, name: word, sort: 'mark', show: `The ${word}${on.length ? ` ${m.ring ? 'around' : 'on'} “${on.join('” and “')}”` : ''}` }; });

  const keys = (id: string) => (id.startsWith(GROUP) ? groups.find((g) => GROUP + g.id === id)?.keys ?? [] : [id]), flat = (ids: string[]) => [...new Set(ids.flatMap(keys))];
  const markAt = (id: string) => { const m = now.current.marks.find((x) => MARK + x.id === id); if (!m) throw Error('That drawing isn’t there anymore.'); return m; };
  const name = (id: string) => (id.startsWith(MARK) ? `the ${which(markAt(id))}` : `“${id.startsWith(GROUP) ? groups.find((g) => GROUP + g.id === id)?.name : partName(id)}”`), names = (ids: string[]) => ids.map(name).join(' and ');
  const card = (key: string) => { const e = camera.box.current?.querySelector<HTMLElement>(`[data-part="${CSS.escape(key)}"]`); return { wide: e?.offsetWidth || CARD.wide, tall: e?.offsetHeight || CARD.high }; };
  const cards = (ids: string[]): Box | null => areaOf(ids.flatMap((k) => (now.current.spots[k] ? [now.current.spots[k]!] : [])));
  const boxOfMark = (m: MapMark) => (m.line ? boxOf(drawnAt(m, now.current.spots)) : cards(m.on));
  /** Where something lies: a part, a group with its frame, or a drawing. */
  const lying = (id: string): Box => {
    if (id.startsWith(MARK)) return boxOfMark(markAt(id))!;
    const a = cards(keys(id));
    if (!a) throw Error('That lies somewhere else.');
    return id.startsWith(GROUP) ? { left: a.left - 22, top: a.top - 48, right: a.right + 22, bottom: a.bottom + 22 } : a;
  };
  /** The page says itself why something didn't work. */
  const sure = <T,>(v: T | undefined): T => { if (v === undefined || v === '') throw Error('That didn’t work.'); return v; };
  const put = async (m: Partial<NewMark>, says: string, word?: string): Promise<Done & { id: string }> => {
    const id = sure(await ink.change({ put: { on: [], layer, at: [0, 0], near: [], ...m } }));
    if (word) words.set(id, word);
    onOpen('' /* or an open answer hides the pencil */);
    // a plain note has no line, so it can't be moved or named
    return { id, say: says, ...(m.line || m.ring ? { made: MARK + id } : {}), undo: () => ink.change({ drop: id }) };
  };
  /** A line that lies on the map itself, not on one part. */
  const loose = (line: number[], says: string, word: string) => { const b = boxOf(Array.from({ length: line.length / 2 }, (_, i) => ({ x: line[i * 2]!, y: line[i * 2 + 1]! })))!; return put({ at: middleOf(b).map(Math.round) as unknown as Spot, line: drawItself(line) }, says, word); };
  const sight = (): Box | null => { const { cam, size } = camera; return cam && { left: (20 - cam.x) / cam.k, top: (20 - cam.y) / cam.k, right: (size.width - 230 - cam.x) / cam.k, bottom: (size.height - 190 - cam.y) / cam.k }; };
  const middle = (): Spot => { const s = sight(); return s ? middleOf(s) : [0, 0]; };
  const free = (near: Spot) => freeSpot(SIZE, near, [...groups.map((g) => lying(GROUP + g.id)), ...now.current.marks.filter(onThis).flatMap((m) => boxOfMark(m) ?? [])], sight());
  /** The same mark with another line. It gets a new place in the list, so what the person said on it goes along. */
  const redraw = async (m: MapMark, line: number[], says: string): Promise<Done> => {
    if (!m.line) throw Error('A circle goes round its part by itself, so it keeps its size and its place.');
    if (m.offer || m.made || m.said.some((w) => w.by !== 'you')) throw Error('Somebody answered on that drawing, so it stays as it is.');
    const again = async (from: string, to: number[]) => {
      const { on, layer: on2, at, near, ring, whole, said } = m, id = sure(await ink.change({ put: { on, layer: on2, at: on.length ? at : middleOf(boxOf(Array.from({ length: to.length / 2 }, (_, i) => ({ x: to[i * 2]!, y: to[i * 2 + 1]! })))!).map(Math.round) as unknown as Spot, near, line: to, ...(ring ? { ring } : {}), ...(whole ? { whole } : {}) } }));
      for (const w of said) await ink.change({ say: w.text, on: id });
      const word = words.get(from); if (word) words.set(id, word);
      await ink.change({ drop: from });
      return id;
    };
    const was = m.line, id = await again(m.id, line);
    return { say: says, made: MARK + id, undo: () => again(id, was) };
  };
  const place = (to: Record<string, Spot>, says: string): Done => { const was = Object.fromEntries(Object.keys(to).map((k) => [k, now.current.spots[k]!])); map.place(to); return { say: says, undo: () => map.place(was) }; };
  const shift = (id: string, dx: number, dy: number) => { const says = `Moved ${name(id)}`; if (id.startsWith(MARK)) { const m = markAt(id); return redraw(m, shifted(m.line ?? [], dx, dy), says); } return place(Object.fromEntries(keys(id).map((k) => { const s = now.current.spots[k]!; return [k, [Math.round(s[0] + dx), Math.round(s[1] + dy)] as Spot]; })), says); };
  const only = (id: string) => { if (id.startsWith(GROUP)) throw Error(`${name(id)} is a group. Name one part in it.`); return id; };

  useHands(!map.now ? null : {
    things: [...here.map((p) => ({ id: p.key, name: p.name })), ...groups.map((g): Named => ({ id: GROUP + g.id, name: g.name, also: [`${g.name} ${g.keys.length}`], sort: 'group' })), ...marks],
    picked: picked ? [picked] : [], kinds: map.kinds.map(([id, n]) => ({ id, name: n, also: [id] })), roles: rolesNow(map.game, map.team),
    can: {
      ring: (d) => put({ on: flat(d.on), ring: true }, `Circled ${names(d.on)}`),
      tie: (d) => (lies.has(d.a) && lies.has(d.b) ? put({ on: [d.a, d.b] }, `Drew an arrow from ${name(d.a)} to ${name(d.b)}`) : loose(arrowLine(lying(d.a), lying(d.b)), `Drew an arrow from ${name(d.a)} to ${name(d.b)}`, 'arrow')),
      sign: (d) => { const says = `Drew a ${d.sign} on ${name(d.on)}`; if (lies.has(d.on)) return put({ on: [d.on], line: drawItself(signLine(d.sign, card(d.on))) }, says, d.sign); const b = lying(d.on); return loose(shifted(signLine(d.sign, { wide: b.right - b.left, tall: b.bottom - b.top }), b.left, b.top), says, d.sign); },
      note: async (d) => { const n = await put({ on: keys(d.on) }, `Your note is on ${name(d.on)}`); await ink.change({ say: d.text, on: n.id }); return n; },
      idea: async (d) => { const [x, y] = free(middle()), n = await put({ at: [x + SIZE / 2, y + SIZE / 2] }, 'Your idea is on the map, as a note'); await ink.change({ say: d.text, on: n.id }); return n; },
      part: async (d) => { const { piece } = sure(await map.make({ kind: d.kind || map.kinds[0]![0], name: d.text, ...(layer ? { within: layer } : {}) })); return { say: `“${piece.name}” is a new part of your project`, made: piece.key, undo: () => map.remove(piece) }; },
      draw: async (d) => {
        const line = await cairvio.hear.draw(map.project!, d.text), word = d.text.toLowerCase().replace(/[.!?]+$/, '');
        if (d.on && lies.has(d.on)) { const size = card(d.on); return put({ on: [d.on], line: drawItself(fitted(line, size.wide - 70, size.tall - 60, 96)) }, `Drew a ${word} on ${name(d.on)}`, word); }
        const by = d.by ?? d.on, [x, y] = free(by ? middleOf(lying(by)) : middle());
        return loose(fitted(line, x, y, SIZE), `Drew a ${word} ${by ? `next to ${name(by)}` : 'on the map'}`, word);
      },
      size: (d) => { const m = markAt(d.on); return redraw(m, scaled(m.line ?? [], d.to === 'bigger' ? 1.4 : 1 / 1.4), `Made ${name(d.on)} ${d.to}`); },
      drop: async (d) => {
        if (d.on.startsWith(MARK)) {
          const m = markAt(d.on), says = `Took ${name(d.on)} away`, word = words.get(m.id);
          if (m.offer || m.made || m.said.some((w) => w.by !== 'you')) throw Error('Somebody answered on that drawing. Open it to throw it away.');
          await ink.change({ drop: m.id });
          return { say: says, undo: async () => { const { on, layer: l, at, near, line, ring, whole } = m, id = sure(await ink.change({ put: { on, layer: l, at, near, ...(line ? { line } : {}), ...(ring ? { ring } : {}), ...(whole ? { whole } : {}) } })); if (word) words.set(id, word); for (const w of m.said) await ink.change({ say: w.text, on: id }); } };
        }
        const p = map.looked.of.get(only(d.on))!, says = `Threw ${name(d.on)} away`; if (!await map.remove(p)) throw Error('That didn’t work.'); return { say: says, undo: () => map.back(p.key).then(() => map.hush()) };
      },
      move: (d) => {
        const b = lying(d.on), wide = b.right - b.left, tall = b.bottom - b.top;
        if ('by' in d.to) { const o = lying(d.to.by), x = b.left < o.left ? o.left - wide - 30 : o.right + 30; return shift(d.on, x - b.left, o.top - b.top); }
        const [x, y] = STEP[d.to.way]; return shift(d.on, x * (Math.min(wide, 400) + 30), y * (Math.min(tall, 300) + 34));
      },
      into: async (d) => { const [a, b] = [only(d.on), only(d.to)], says = `${name(a)} is inside ${name(b)} now`, undo = await onNest(a, b); if (!undo) throw Error('That didn’t work.'); return { say: says, undo }; },
      uses: async (d) => { const a = map.looked.of.get(only(d.a))!, b = only(d.b), says = `${name(a.key)} uses ${name(b)} now`; if (a.uses.includes(b)) return { say: `${name(a.key)} uses ${name(b)} already` }; sure(await map.edit(a.key, { uses: [...a.uses, b] })); return { say: says, undo: () => map.edit(a.key, { uses: a.uses }) }; },
      mine: async (d) => { const p = map.looked.of.get(only(d.on))!; sure(await mineOf(map, p)); map.hush(); return { say: p.own.maker ? `Agents may work on ${name(d.on)} again` : `${name(d.on)} is yours. Agents leave it alone`, undo: () => map.back(p.key) }; },
      pick: (d) => { const id = d.on[0]!, [x, y] = middleOf(lying(id)); if (lies.has(id)) onPick(id); camera.to(x, y); return { say: `This is ${name(id)}`, undo: () => onPick('') }; },
      open: (d) => { onPage(only(d.on)); return { say: `Opened ${name(d.on)}` }; },
      enter: (d) => { const says = `You’re inside ${name(only(d.on))}`; onLayer(d.on); return { say: says, undo: () => onUp() }; },
      leave: () => { if (!onUp()) throw Error('This is the top of the map already.'); return { say: 'One layer up' }; },
      look: async () => { await ink.look(); return { say: 'The maker looks over the map', undo: () => ink.stop() }; },
      zoom: (d) => { if (d.to === 'all') camera.all(); else camera.zoom(d.to === 'in' ? 1.5 : 1 / 1.5); return { say: d.to === 'all' ? 'This is all of it' : d.to === 'in' ? 'Closer' : 'Further away' }; },
      call: async (d) => { const role = d.role as Helper, id = sure(await ink.call({ role, words: d.text, on: flat(d.on), layer })); onOpen(id); return { say: `${helperName(role, map.game, map.team)} is on ${d.on.length ? names(d.on) : 'it'}`, undo: () => { void ink.stop(); return ink.change({ drop: id }); } }; },
    },
  });
}
