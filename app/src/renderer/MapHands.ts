import { drawingTo } from './drawn-said';
import { useRef } from 'react';
import { drawnAt, type MapMark, type NewMark } from '../shared/mapink';
import { arrowLine, boxOf, freeSpot, middleOf, over, scaled, shifted, type Box } from '../shared/maproom';
import { colouredMark } from '../shared/colour-mark';
import { kindName, type Spot } from '../shared/partmap';
import type { Piece } from '../shared/rounds';
import { helperName, rolesNow, type Helper } from '../shared/roles';
import { fitted, signLine } from '../shared/sign-lines';
import type { Named } from '../shared/sounds-like';
import type { Way } from '../shared/spoken';
import { drawItself, useHands, type Done } from './hands';
import { mineOf } from './MapInk';
import { sightOf } from './map-sight';
import { staffOf, teamCan } from './TeamHands';
import { areaOf, CARD } from './partlayout';
import { sketched } from './sketch';
import type { useCamera } from './useCamera';
import type { PartMapNow } from './usePartMap';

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
const pointsBox = (line: readonly number[]): Box => boxOf(Array.from({ length: line.length / 2 }, (_, i) => ({ x: line[i * 2]!, y: line[i * 2 + 1]! })))!;
const joined = (all: Box[]): Box => ({ left: Math.min(...all.map((b) => b.left)), top: Math.min(...all.map((b) => b.top)), right: Math.max(...all.map((b) => b.right)), bottom: Math.max(...all.map((b) => b.bottom)) });

/** What can be said out loud on the map. Everything goes the way it goes by hand. */
export function useMapHands({ map, here, spots, layer, picked, camera, onPick, onOpen, onPage, onLayer, onUp, onNest }: Use) {
  const { ink } = map, now = useRef({ spots, marks: ink.ink.marks });
  now.current = { spots, marks: ink.ink.marks };
  const lies = new Set(here.map((p) => p.key)), groups = map.kinds.map(([id, name]) => ({ id, name: kindName(id, map.kinds) || name, keys: here.filter((p) => p.kind === id).map((p) => p.key) })).filter((g) => g.keys.length);
  const onThis = (m: MapMark) => (m.on.length ? m.on.some((k) => lies.has(k)) : m.layer === layer), /** What it is, in one word, whoever made it. */
  kindOf = (m: MapMark) => (m.ring ? 'circle' : words.get(m.id) === 'arrow' || (!m.line && m.on.length === 2) ? 'arrow' : m.line ? 'drawing' : 'note'), wordOf = (m: MapMark) => m.name ?? words.get(m.id) ?? kindOf(m);
  /** With two boats, the last one is the new boat. */
  const which = (m: MapMark) => { const same = now.current.marks.filter((x) => onThis(x) && wordOf(x) === wordOf(m)); return same.length > 1 && same.at(-1) === m ? `new ${wordOf(m)}` : wordOf(m); };
  const partName = (key: string) => map.looked.of.get(key)?.name ?? '';
  const short = (t: string) => (t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t), maker = (m: MapMark) => m.by ?? m.said[0]?.by ?? 'you';
  /** How a mark is told from another one: whose it is, what it is, where it lies and what it says. */
  const shown = (m: MapMark) => { const by = maker(m), kind = kindOf(m), on = m.on.map(partName).filter(Boolean), text = kind === 'note' ? m.said[0]?.text : ''; return `${kind !== 'note' ? 'the' : by === 'you' ? 'your' : `${helperName(by, map.game, map.team)}’s`} ${wordOf(m)}${on.length ? ` ${m.ring ? 'around' : kind === 'arrow' && on.length > 1 ? 'between' : 'on'} “${on.join('” and “')}”` : ''}${text ? `: “${short(text)}”` : ''}`; };
  const marks: Named[] = ink.ink.marks.filter(onThis).map((m) => {
    const kind = kindOf(m), by = maker(m), on = m.on.map(partName).filter(Boolean), told = m.said.map((w) => w.text).join(' / ');
    return { id: MARK + m.id, name: kind === 'note' ? short(told || 'Empty note') : wordOf(m), sort: 'mark', kind, show: shown(m), about: [`by ${by === 'you' ? 'you' : helperName(by, map.game, map.team)}`, on.length ? `on ${on.join(' and ')}` : m.whole ? 'about the whole map' : 'loose on the map', ...(kind !== 'note' && told ? [`says “${short(told)}”`] : []), ...(m.parts ? [`parts: ${[...new Set(m.parts.map((p) => p.name))].join(' + ')}`] : []), ...(m.offer ? [`suggests “${m.offer.name}”`] : [])].join(', ') };
  });

  const keys = (id: string) => (id.startsWith(GROUP) ? groups.find((g) => GROUP + g.id === id)?.keys ?? [] : [id]), flat = (ids: string[]) => [...new Set(ids.flatMap(keys))];
  const markAt = (id: string) => { const m = now.current.marks.find((x) => MARK + x.id === id); if (!m) throw Error('That drawing isn’t there anymore.'); return m; };
  const name = (id: string) => (id.startsWith(MARK) ? kindOf(markAt(id)) === 'note' ? shown(markAt(id)) : `the ${which(markAt(id))}` : `“${id.startsWith(GROUP) ? groups.find((g) => GROUP + g.id === id)?.name : partName(id)}”`), names = (ids: string[]) => ids.map(name).join(' and ');
  const card = (key: string) => { const e = camera.box.current?.querySelector<HTMLElement>(`[data-part="${CSS.escape(key)}"]`); return { wide: e?.offsetWidth || CARD.wide, tall: e?.offsetHeight || CARD.high }; };
  const cards = (ids: string[]): Box | null => areaOf(ids.flatMap((k) => (now.current.spots[k] ? [now.current.spots[k]!] : [])));
  const boxOfMark = (m: MapMark): Box => (m.line ? boxOf(drawnAt(m, now.current.spots)) : cards(m.on)) ?? { left: m.at[0] - 20, top: m.at[1] - 34, right: m.at[0] + 34, bottom: m.at[1] + 20 };
  /** Where something lies: a part, a group with its frame, or a drawing. */
  const lying = (id: string): Box => {
    if (id.startsWith(MARK)) return boxOfMark(markAt(id));
    const a = cards(keys(id));
    if (!a) throw Error('That lies somewhere else.');
    return id.startsWith(GROUP) ? { left: a.left - 22, top: a.top - 48, right: a.right + 22, bottom: a.bottom + 22 } : a;
  };
  /** The page says itself why something didn't work. */
  const sure = <T,>(v: T | undefined): T => { if (v === undefined || v === '') throw Error('That didn’t work.'); return v; };
  const put = async (m: Partial<NewMark>, says: string, word?: string): Promise<Done & { id: string }> => {
    const mark = { on: [], layer, at: [0, 0] as Spot, near: [], ...m, ...(word ? { name: word } : {}) }, id = sure(await ink.change({ put: mark }));
    show(boxOfMark({ ...mark, id, said: [], no: [] }));
    if (word) words.set(id, word);
    onOpen('' /* or an open answer hides the pencil */);
    return { id, say: says, made: MARK + id, undo: () => ink.change({ drop: id }) };
  };
  /** A line that lies on the map itself, not on one part. */
  const loose = (line: number[], says: string, word: string, live?: Pick<NewMark, 'parts'>) => { const b = pointsBox(line); return put({ at: middleOf(b).map(Math.round) as unknown as Spot, line: live ? line : drawItself(line), ...live }, says, word); };
  /** Drawn while it comes in, and kept once it is whole. */
  const drawn = async (words: string, at: (l: number[]) => number[], keep: (l: number[], more: Pick<NewMark, 'parts'>) => Promise<Done>, as: (l: number[]) => number[]) => { const s = await sketched(words, at); try { s.keep(as(s.line)); return await keep(s.line, s.parts ? { parts: s.parts } : {}); } catch (e) { s.drop(); throw e; } };
  const { sight, show } = sightOf(camera);
  const middle = (): Spot => { const s = sight(); return s ? middleOf(s) : [0, 0]; };
  /** Everything that lies on this layer. `not`: the mark that is looking for a place itself. */
  /** What an agent suggests stands on the map too, though it is no mark with a place of its own: read from the page, in the measure of the map. */
  const suggested = (): Box[] => { const o = document.querySelector('.inklines')?.getBoundingClientRect(); return !o?.width ? [] : [...document.querySelectorAll('.offered')].map((e) => { const r = e.getBoundingClientRect(); return { left: (r.left - o.left) / o.width, top: (r.top - o.top) / o.width, right: (r.right - o.left) / o.width, bottom: (r.bottom - o.top) / o.width }; }); };
  /** A circle is drawn wider than what it goes around. */
  const wide = (b: Box, by: number): Box => ({ left: b.left - by, top: b.top - by, right: b.right + by, bottom: b.bottom + by });
  const taken = (not?: MapMark): Box[] => [...groups.map((g) => lying(GROUP + g.id)), ...now.current.marks.filter((m) => m !== not && onThis(m) && !m.whole).map((m) => (m.ring ? wide(boxOfMark(m), 46) : boxOfMark(m))), ...suggested()];
  const free = (near: Spot, size = SIZE, not?: MapMark) => freeSpot(size, near, taken(not), sight());
  /** The same mark with another line, or on another spot. What was said on it stays. */
  const redraw = async (m: MapMark, line: number[], says: string): Promise<Done> => {
    if (!m.line) throw Error(`${name(MARK + m.id).replace(/^./, (c) => c.toUpperCase())} goes along with its part, so it keeps its size and its place.`);
    sure(await ink.change({ lay: { ...m, line, ...(m.on.length ? {} : { at: middleOf(pointsBox(line)).map(Math.round) as unknown as Spot }) } }));
    return { say: says, made: MARK + m.id, undo: () => ink.change({ lay: m }) };
  };
  const place = (to: Record<string, Spot>, says: string): Done => { const was = Object.fromEntries(Object.keys(to).map((k) => [k, now.current.spots[k]!])); map.place(to); return { say: says, undo: () => map.place(was) }; };
  const shift = (id: string, dx: number, dy: number) => { const says = `Moved ${name(id)}`; if (id.startsWith(MARK)) { const m = markAt(id); if (!m.line && !m.on.length && !m.whole) return ink.change({ lay: { ...m, at: [Math.round(m.at[0] + dx), Math.round(m.at[1] + dy)] } }).then((): Done => ({ say: says, made: id, undo: () => ink.change({ lay: m }) })); return redraw(m, shifted(m.line ?? [], dx, dy), says); } return place(Object.fromEntries(keys(id).map((k) => { const s = now.current.spots[k]!; return [k, [Math.round(s[0] + dx), Math.round(s[1] + dy)] as Spot]; })), says); };
  const only = (id: string) => { if (id.startsWith(GROUP)) throw Error(`${name(id)} is a group. Name one part in it.`); return id; };

  useHands(!map.now ? null : {
    things: [...here.map((p) => ({ id: p.key, name: p.name })), ...groups.map((g): Named => ({ id: GROUP + g.id, name: g.name, also: [`${g.name} ${g.keys.length}`], sort: 'group' })), ...marks],
    show: (ids) => { const all = ids.flatMap((id) => { try { return [lying(id)]; } catch { return []; /* it lies on another layer */ } }); if (all.length) show(joined(all)); },
    picked: picked ? [picked] : [], kinds: map.kinds.map(([id, n]) => ({ id, name: n, also: [id] })), roles: rolesNow(map.game, map.team), staff: staffOf(map),
    can: {
      ...teamCan(map),
      ring: (d) => put({ on: flat(d.on), ring: true }, `Circled ${names(d.on)}`),
      tie: (d) => {
        const [a, b] = [d.a, d.b], inside = [[a, b], [b, a]].find(([x, y]) => y!.startsWith(GROUP) && lies.has(x!) && keys(y!).includes(x!));
        if (inside) throw Error(`${name(inside[0]!)} is in ${name(inside[1]!)} already. What else should it be connected with?`);
        const says = `Drew an arrow from ${name(a)} to ${name(b)}`;
        return lies.has(a) && lies.has(b) ? put({ on: [a, b] }, says) : loose(arrowLine(lying(a), lying(b), here.filter((p) => !keys(a).includes(p.key) && !keys(b).includes(p.key)).flatMap((p) => cards([p.key]) ?? [])), says, 'arrow');
      },
      sign: (d) => { const says = `Drew a ${d.sign} on ${name(d.on)}`; if (lies.has(d.on)) return put({ on: [d.on], line: drawItself(signLine(d.sign, card(d.on))) }, says, d.sign); const b = lying(d.on); return loose(shifted(signLine(d.sign, { wide: b.right - b.left, tall: b.bottom - b.top }), b.left, b.top), says, d.sign); },
      note: async (d) => { const n = await put({ on: keys(d.on) }, `Your note is on ${name(d.on)}`); await ink.change({ say: d.text, on: n.id }); return n; },
      idea: async (d) => { const [x, y] = free(middle()), n = await put({ at: [x + SIZE / 2, y + SIZE / 2] }, 'Your idea is on the map, as a note'); await ink.change({ say: d.text, on: n.id }); return n; },
      part: async (d) => { const { piece } = sure(await map.make({ kind: d.kind || map.kinds[0]![0], name: d.text, ...(layer ? { within: layer } : {}) })); return { say: `“${piece.name}” is a new part of your project`, made: piece.key, undo: () => map.remove(piece) }; },
      draw: async (d) => {
        const word = (d.name ?? d.text).toLowerCase().replace(/[.!?]+$/, '').replace(/^(?:a|an|the|another) /, '');
        if (d.on && lies.has(d.on)) {
          const size = card(d.on), [x, y] = now.current.spots[d.on]!, on = d.on, inside = (l: number[]) => fitted(l, size.wide - 70, size.tall - 60, 96);
          return drawn(d.text, (l) => shifted(inside(l), x, y), (l, more) => put({ on: [on], line: inside(l), ...more }, `Drew a ${word} on ${name(on)}`, word), inside);
        }
        const by = d.by ?? d.on, [x, y] = free(by ? middleOf(lying(by)) : middle()), there = (l: number[]) => fitted(l, x, y, SIZE);
        // the place is known before the first stroke, so the map can go there already
        show({ left: x, top: y, right: x + SIZE, bottom: y + SIZE });
        return drawn(d.text, there, (l, more) => loose(there(l), `Drew a ${word} ${by ? `next to ${name(by)}` : 'on the map'}`, word, more), there);
      },
      size: async (d) => {
        const m = markAt(d.on), line = scaled(m.line ?? [], d.to === 'bigger' ? 1.4 : 1 / 1.4), says = `Made ${name(d.on)} ${d.to}`;
        if (!m.line) return redraw(m, line, says);
        // on a part it belongs there; loose on the map it looks for room when it grows over something
        const b = pointsBox(line), high = b.bottom - b.top, big = Math.max(b.right - b.left, high), [x, y] = !m.on.length && taken(m).some((t) => over(t, b) > 0) ? free(middleOf(b), big, m) : [b.left, b.top], done = await redraw(m, shifted(line, x - b.left, y - b.top), says);
        show({ left: x, top: y, right: x + b.right - b.left, bottom: y + high });
        return done;
      },
      drawing: (d) => { const m = markAt(d.on); if (!m.line || !map.project) throw Error(`${name(d.on).replace(/^./, (c) => c.toUpperCase())} isn’t a drawing.`); return drawingTo(d.to, d.on, m, map.project, ink.change); },
      again: async (d) => {
        const m = markAt(d.on), what = m.name ?? words.get(m.id), called = name(d.on);
        if (!m.line || !what) throw Error(`${called.replace(/^./, (c) => c.toUpperCase())} wasn’t drawn from words, so say what it should be: “draw a …”.`);
        const lies = m.on.length ? now.current.spots[m.on[0]!] ?? [0, 0] : [0, 0], b = pointsBox(m.line), big = Math.max(b.right - b.left, b.bottom - b.top), there = (l: number[]) => fitted(l, b.left, b.top, big), seen = (l: number[]) => shifted(there(l), lies[0]!, lies[1]!);
        const hues = [...(m.hue ? [`all of it ${m.hue}`] : []), ...(m.parts ?? []).flatMap((p) => (p.hue ? [`${p.name} ${p.hue}`] : []))];
        const ask = `A ${what}.${hues.length ? ` Its colours: ${hues.join(', ')}.` : ''} They weren’t happy with the earlier drawing${d.text ? ` and said: ${JSON.stringify(d.text.slice(0, 240))}` : ''}.`;
        await ink.change({ drop: m.id });
        try {
          const s = await sketched(ask, seen, true), line = there(s.line), { parts: _p, hue: _h, ...rest } = m;
          try { s.keep(seen(s.line)); sure(await ink.change({ lay: { ...rest, line, ...(s.parts ? { parts: s.parts } : m.hue ? { hue: m.hue } : {}), ...(m.on.length ? {} : { at: middleOf(pointsBox(line)).map(Math.round) as unknown as Spot }) } })); } catch (e) { s.drop(); throw e; }
        } catch (e) { await ink.change({ lay: m }); throw e; }
        return { say: `Drew ${called} again`, made: d.on, undo: () => ink.change({ lay: m }) };
      },
      colour: async (d) => { const m = markAt(d.on), { mark, says } = colouredMark(m, d, name(d.on)); sure(await ink.change({ lay: mark })); return { say: says, made: d.on, undo: () => ink.change({ lay: m }) }; },
      drop: async (d) => {
        if (d.on.startsWith(MARK)) { const m = markAt(d.on), says = `Took ${name(d.on)} away`; await ink.change({ drop: m.id }); return { say: says, undo: () => ink.change({ lay: m }) }; }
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
