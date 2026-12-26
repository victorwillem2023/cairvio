import { useRef } from 'react';
import type { NewMark } from '../shared/mapink';
import type { Spot } from '../shared/partmap';
import type { Piece } from '../shared/rounds';
import { fitted, signLine } from '../shared/sign-lines';
import type { Way } from '../shared/spoken';
import { rolesNow, type Helper } from '../shared/roles';
import { drawItself, useHands, type Done } from './hands';
import { CARD } from './partlayout';
import type { useCamera } from './useCamera';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
interface Use { map: PartMapNow; here: readonly Piece[]; spots: Record<string, Spot>; layer: string; /** The card they picked. */ picked: string; camera: ReturnType<typeof useCamera>; onPick: (key: string) => void; /** Opens what is said on a mark. */ onOpen: (mark: string) => void }
const STEP: Record<Way, Spot> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** What can be said out loud on the map. Everything goes the way it goes by hand. */
export function useMapHands({ map, here, spots, layer, picked, camera, onPick, onOpen }: Use) {
  const { ink } = map, at = useRef(spots);
  at.current = spots;
  const name = (key: string) => `“${map.looked.of.get(key)?.name ?? ''}”`, names = (keys: string[]) => keys.map(name).join(' and ');
  const card = (key: string) => { const e = camera.box.current?.querySelector<HTMLElement>(`[data-part="${CSS.escape(key)}"]`); return { wide: e?.offsetWidth || CARD.wide, tall: e?.offsetHeight || CARD.high }; };
  /** The page says itself why something didn't work. */
  const sure = <T,>(v: T | undefined): T => { if (v === undefined || v === '') throw Error('That didn’t work.'); return v; };
  const put = async (m: Partial<NewMark>, says: string): Promise<Done & { id: string }> => { const id = sure(await ink.change({ put: { on: [], layer, at: [0, 0], near: [], ...m } })); onOpen('' /* or an open answer hides the pencil */); return { id, say: says, undo: () => ink.change({ drop: id }) }; };
  /** The middle of what is in sight. */
  const middle = (): Spot => { const { cam, size } = camera; return cam ? [Math.round((size.width / 2 - cam.x) / cam.k), Math.round((size.height / 2 - cam.y) / cam.k)] : [0, 0]; };
  const move = (key: string, to: Spot): Done => { const was = at.current[key]!; map.place({ [key]: to }); return { say: `Moved ${name(key)}`, undo: () => map.place({ [key]: was }) }; };

  useHands(!map.now ? null : {
    things: here.map((p) => ({ id: p.key, name: p.name })), picked: picked ? [picked] : [], kinds: map.kinds.map(([id, n]) => ({ id, name: n, also: [id] })), roles: rolesNow(map.game, map.team),
    can: {
      ring: (d) => put({ on: d.on, ring: true }, `Circled ${names(d.on)}`),
      tie: (d) => put({ on: [d.a, d.b] }, `Drew an arrow from ${name(d.a)} to ${name(d.b)}`),
      sign: (d) => put({ on: [d.on], line: drawItself(signLine(d.sign, card(d.on))) }, `Drew a ${d.sign} on ${name(d.on)}`),
      note: async (d) => { const n = await put({ on: [d.on] }, `Your note is on ${name(d.on)}`); await ink.change({ say: d.text, on: n.id }); return n; },
      idea: async (d) => { const n = await put({ at: middle() }, 'Your idea is on the map, as a note'); await ink.change({ say: d.text, on: n.id }); return n; },
      part: async (d) => { const { piece } = sure(await map.make({ kind: d.kind || map.kinds[0]![0], name: d.text, ...(layer ? { within: layer } : {}) })); return { say: `“${piece.name}” is a new part of your project`, undo: () => map.remove(piece) }; },
      draw: async (d) => {
        const line = await cairvio.hear.draw(map.project!, d.text), size = d.on ? card(d.on) : null, [x, y] = middle();
        return size ? put({ on: [d.on!], line: drawItself(fitted(line, size.wide - 70, size.tall - 60, 96)) }, `Drew it on ${name(d.on!)}`) : put({ at: [x, y], line: drawItself(fitted(line, x - 90, y - 90, 180)) }, 'Drew it on the map');
      },
      drop: async (d) => { const p = map.looked.of.get(d.on)!; if (!await map.remove(p)) throw Error('That didn’t work.'); return { say: `Threw ${name(d.on)} away`, undo: () => map.back(p.key).then(() => map.hush()) }; },
      move: (d) => { const s = at.current[d.on]!; if ('by' in d.to) { const o = at.current[d.to.by]!; return move(d.on, [o[0] + (s[0] < o[0] ? -1 : 1) * (CARD.wide + 30), o[1]]); } const [x, y] = STEP[d.to.way]; return move(d.on, [s[0] + x * (CARD.wide + 30), s[1] + y * (CARD.high + 34)]); },
      pick: (d) => { onPick(d.on[0]!); const s = at.current[d.on[0]!]; if (s) camera.to(s[0] + CARD.wide / 2, s[1] + CARD.high / 2); return { say: `This is ${name(d.on[0]!)}`, undo: () => onPick('') }; },
      zoom: (d) => { if (d.to === 'all') camera.all(); else camera.zoom(d.to === 'in' ? 1.5 : 1 / 1.5); return { say: d.to === 'all' ? 'This is all of it' : d.to === 'in' ? 'Closer' : 'Further away' }; },
      call: async (d) => { const role = d.role as Helper, id = sure(await ink.call({ role, words: d.text, on: d.on, layer })); onOpen(id); return { say: `${rolesNow(map.game, map.team).find((r) => r.id === role)!.name} is on ${d.on.length ? names(d.on) : 'it'}`, undo: () => { void ink.stop(); return ink.change({ drop: id }); } }; },
    },
  });
}
