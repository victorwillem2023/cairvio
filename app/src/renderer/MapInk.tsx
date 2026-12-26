import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { pathOf, type Lying } from '../shared/ink';
import { drawnAt, isMine, isWaiting, markOf, marksOn, markSays, type Busy, type MapMark, type NewMark, type Suggested } from '../shared/mapink';
import { kindName, type Spot } from '../shared/partmap';
import { askedFirst, calledIn, here, helperDoes, helperIn, helperName, rolesNow, type Helper, type Team } from '../shared/roles';
import { boxOf } from '../shared/maproom';
import type { Piece } from '../shared/rounds';
import { drawsItself } from './hands';
import { Icon } from './Icon';
import { DrawnRow } from './DrawnRow';
import { MarkMenu, useFresh } from './MarkMenu';
import { Into } from './slots';
import { useLit } from './lights';
import { arrowTo, circleRound } from './map-lines';
import { mapPicture } from './map-picture';
import { recoloured, type Coloured } from '../shared/colours';
import { DrawnLine, GrowingLine, Pencil, Stretches } from './Pencil';
import { useSketches } from './sketch';
import { CARD, placed } from './partlayout';
import type { Camera } from './useCamera';
import { useLine } from './useLine';
import type { MapInkNow } from './useMapInk';
import type { PartMapNow } from './usePartMap';
import { hueOf } from './useTeam';
import './mapink.css';

const hue = (by: Helper | 'you', team: Team) => ({ '--hue': hueOf(by, team) }) as CSSProperties;
const BOX = { wide: 316, high: 440 };

interface Use { /** The mark that is open from the start. */ first?: string | undefined; map: PartMapNow; here: readonly Piece[]; spots: Record<string, Spot>; layer: string; cam: Camera | null; size: { width: number; height: number }; box: RefObject<HTMLDivElement | null>; /** The pen is taken, so nothing else goes on with the next press. */ onTake: () => void; /** The card they picked. */ picked: string }

/** Which marks don't have to draw themselves anymore: all that lay on any layer when the map opened, and what was shown since. */
function useSeenInk({ ink, ready }: PartMapNow['ink']) {
  const seen = useRef<Set<string> | null>(null);
  if (ready) seen.current ??= new Set(ink.marks.map((m) => m.id));
  return { has: (id: string) => seen.current?.has(id) ?? true, add: (id: string) => { seen.current?.add(id); } };
}

/** Drawing on the map, and what was drawn since the pen was taken. While it is on, the cards and the map under it don't move. */
function usePen({ map, spots, layer, cam, box, onTake }: Use, onPut: (id: string) => void, onDrawn: (id: string) => void) {
  const { change } = map.ink, [on, setOn] = useState(false), [did, setDid] = useState<string[]>([]);
  const line = useLine((e) => { const r = box.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - cam!.x) / cam!.k, y: (e.clientY - r.top - cam!.y) / cam!.k }; });
  /** How the cards really lie there, not how tall they are thought to be. */
  const lying = (): (Lying & { name: string })[] => [...(box.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])].flatMap((e) => { const id = e.dataset.part!, s = spots[id]; return s ? [{ id, x: s[0], y: s[1], wide: e.offsetWidth, tall: e.offsetHeight, name: map.looked.of.get(id)?.name ?? '' }] : []; });
  const put = async (m: NewMark) => { const id = await change({ put: m }); if (id) { onDrawn(id); onPut(id); setDid((d) => [...d, id]); } };
  const note = (key: string) => put({ on: [key], layer, at: [0, 0], near: [] });
  const off = () => { line.stop(); setOn(false); setDid([]); };
  /** Not for the pen: what stays still on the map, and what the map put in the bar, because React tells the map about that too. */
  const still = (e: { target: EventTarget }) => !box.current?.contains(e.target as Node) || (e.target as Element).closest('[data-still]') !== null;
  const hold = on && cam ? {
    onPointerDownCapture: (e: PointerEvent) => { if (e.button || still(e)) return; e.stopPropagation(); onPut(''); e.currentTarget.setPointerCapture(e.pointerId); line.down(e, (e.target as Element).closest<HTMLElement>('[data-part]')?.dataset.part ?? null); },
    onPointerMoveCapture: (e: PointerEvent) => { if (still(e)) return; e.stopPropagation(); line.move(e); },
    onPointerUpCapture: (e: PointerEvent) => { if (still(e)) return; e.stopPropagation(); const pressed = line.up((points) => put(markOf(points, lying(), layer))); if (pressed) void note(pressed); },
    onPointerCancelCapture: () => line.stop(),
    onClickCapture: (e: { target: EventTarget; stopPropagation: () => void }) => { if (!still(e)) e.stopPropagation(); },
  } : {};
  return { on, look: on ? `drawing with-pencil ${line.line.length > 1 ? 'draws' : ''}` : '', line, lying, note, off, hold, turn: () => { if (on) off(); else { onTake(); setOn(true); } }, last: did.findLast((id) => map.ink.ink.marks.some((m) => m.id === id)) };
}

/** The pen on the map, what was marked with it, and what the agents say there. */
export function useInkOnMap(use: Use) {
  const { map, here, spots, layer, cam, size, picked } = use;
  const { ink, change, ask } = map.ink, { looked, game, kinds, team } = map;
  const [open, setOpen] = useState(use.first ?? ''), then = useRef(''), was = useRef(layer), seen = useSeenInk(map.ink), { fresh, setFresh, byHand } = useFresh(map.ink), pen = usePen(use, setOpen, (id) => { seen.add(id); byHand(id); });
  const name = (k: string) => looked.of.get(k)?.name;
  const marks = useMemo(() => marksOn(ink.marks, looked, layer), [ink.marks, looked, layer]), chosen = marks.find((m) => m.id === open);
  useEffect(() => { if (was.current === layer) return; was.current = layer; setOpen(then.current); then.current = ''; pen.line.stop(); }, [layer]);

  /** The places of the parts that agents suggest: near their own kind where nothing lies, or on the empty spot that was marked. */
  const offers = useMemo(() => {
    const all = marks.filter((m) => m.offer), at = all.length ? placed([...here, ...all.map((m) => ({ key: `~${m.id}`, kind: m.offer!.kind }))], spots, kinds.map(([k]) => k)) : null;
    return all.flatMap((m) => { const spot = m.on.length || m.whole ? at?.[`~${m.id}`] : m.at; return spot ? [{ m, offer: m.offer!, spot }] : []; });
  }, [marks, here, spots, kinds]);
  /** Where its pin stands: inside the top corner of its first part, where no name stands, and more of them beside each other. A loose drawing has it on its corner. */
  const pinAt = (m: MapMark): Spot | null => {
    if (!cam) return null;
    if (m.whole) { const n = marks.filter((x) => x.whole).indexOf(m); return [(size.width / 2 + n * 34 - cam.x) / cam.k, (84 - cam.y) / cam.k]; }
    if (!m.on[0]) { const b = m.line && boxOf(drawnAt(m, spots)); return b ? [b.right, b.top] : m.at; }
    const s = spots[m.on[0]];
    return s ? [s[0] + CARD.wide - (marks.filter((x) => x.on[0] === m.on[0]).indexOf(m) + 1) * 32 / cam.k, s[1] + 34 / cam.k] : null;
  };
  /** Who answers on a mark when nobody is called: the one that looks after that part. */
  const first = (id: string) => askedFirst(marks.find((m) => m.id === id)?.on ?? [], team);
  const send = (ids: string[], by: Helper) => {
    const cards = pen.lying(), seen = Object.fromEntries(marks.flatMap((m) => { const drawn = ids.includes(m.id) ? drawnAt(m, spots) : []; return drawn.length > 1 ? [[m.id, mapPicture(drawn, cards)]] : []; }));
    void ask(ids, by, seen);
  };
  const keep = async (m: MapMark, offer: Suggested) => {
    const spot = offers.find((o) => o.m.id === m.id)?.spot, made = await map.make({ kind: offer.kind, name: offer.name, is: offer.is, uses: offer.uses, ...(layer ? { within: layer } : {}) });
    if (!made) return;
    const { key } = made.piece;
    if (spot) map.place({ [key]: spot });
    await change({ kept: m.id, as: key });
    map.tell(`“${offer.name}” is part of your project now.`, () => { void map.remove(made.piece).then((gone) => { if (gone) void change({ again: m.id, offer }); }); });
  };

  const drawing = <>
    <InkLines team={team} here={new Set(here.map((p) => p.key))} marks={marks} spots={spots} zoom={cam?.k ?? 1} open={open} drawing={pen.line.line} writing={marks.flatMap((m) => { const busy = ink.busy[m.id], at = pinAt(m); return busy?.runs && at ? [{ id: m.id, by: busy.by, at }] : []; })} seen={seen} />
    {offers.map(({ m, offer, spot }) => <button key={m.id} className="offered" data-still style={{ left: spot[0], top: spot[1], ...hue(offer.by, team) }} onClick={() => setOpen(m.id)}><small>{helperName(offer.by, game, team)} suggests</small><strong>{offer.name}</strong></button>)}
  </>;
  const over = cam && <>
    {marks.map((m) => { const at = pinAt(m); return at && <Pin key={m.id} team={team} m={m} busy={ink.busy[m.id]} says={markSays(m, name)} game={game} open={m.id === open} at={{ left: at[0] * cam.k + cam.x, top: at[1] * cam.k + cam.y }} onPress={() => setOpen(m.id === open ? '' : m.id)} />; })}
    {chosen && <InkBox key={chosen.id} at={beside(chosen)} {...{ map, name }} m={chosen} onAsk={(by) => send([chosen.id], by)} onKeep={keep} onClose={() => setOpen('')} />}
  </>;
  /** Next to what it is about, and always whole inside the window. */
  function beside(m: MapMark): CSSProperties {
    const [x, y] = pinAt(m) ?? m.at, k = cam!.k, left = x * k + cam!.x, right = left + (m.on[0] ? CARD.wide * k : 20) + 12;
    return { left: Math.max(12, right + BOX.wide < size.width ? right : left - BOX.wide - 18), top: Math.max(12, Math.min(y * k + cam!.y, size.height - BOX.high - 12)) };
  }

  const waiting = marks.filter((m) => isWaiting(m, ink.busy)), marked = open ? undefined : waiting.find((m) => m.id === fresh);
  const askAll = (ids: string[]) => { setOpen(''); setFresh(''); for (const by of new Set(ids.map(first))) send(ids.filter((id) => first(id) === by), by); };
  const menu = marked && (marked.line || marked.ring || marked.on.length === 2) && <MarkMenu first={helperIn(first(marked.id), game, team)} others={waiting.length - 1} looking={ink.looking} name={markSays(marked, name)} onAsk={(all) => askAll(all ? waiting.map((m) => m.id) : [marked.id])} onLook={() => { setFresh(''); void map.ink.look(); }} onRemove={() => void change({ drop: marked.id })} />;

  return {
    /** The buttons beside a mark go away. */ rest: () => setFresh(''),
    /** The pen is put away. */ away: pen.off, look: pen.look, hold: pen.hold, drawing, over, bar: <>
      {pen.on && <div className="inkbar" data-still><p>Circle parts, draw a line between two, or press one to leave a note.</p>{pen.last && <button className="button" onClick={() => void change({ drop: pen.last! })}><Icon name="undo" size={14} />Take back</button>}</div>}
      <Into name="line">{menu}</Into>
    </>, pen: { on: pen.on, turn: pen.turn },
    note: (key: string) => void pen.note(key), show: setOpen, /** Opens it on the layer that the map goes to now. */ showThen: (id: string) => { then.current = id; },
    /** True: Escape was for this. */
    close: () => { if (open) setOpen(''); else if (pen.on) pen.off(); else return false; return true; },
  };
}

/** How a mark looks on the map: as it was drawn, or as a script draws it. A plain note has only its pin. */
function lineOf(m: MapMark, all: Record<string, Spot>, here: ReadonlySet<string>): string {
  // a part that lies on another layer has a place there, not here
  const spots = Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k))), [a, b] = m.on.map((k) => spots[k]);
  return m.line ? pathOf(drawnAt(m, spots)) : m.ring ? m.on.flatMap((k) => (spots[k] ? [circleRound(spots[k])] : [])).join('') : a && b && m.on.length === 2 ? arrowTo(a, b, Object.entries(spots).filter(([k]) => !m.on.includes(k)).map(([, s]) => s)) : '';
}
/** Everything that is drawn on this layer. What comes in while the person looks, and wasn't drawn by their own hand, draws itself. */
function InkLines({ team, marks, spots, zoom, here, open, drawing, writing, seen }: { team: Team; /** Those that lay there already, or were drawn by the person's own hand. */ seen: { has: (id: string) => boolean; add: (id: string) => void }; /** The parts that lie on this layer. */ here: ReadonlySet<string>; /** Where an agent is answering now. */ writing: { id: string; by: Helper; at: Spot }[]; marks: MapMark[]; spots: Record<string, Spot>; zoom: number; open: string; drawing: { x: number; y: number }[] }) {
  const lit = useLit(), coming = useSketches(), grows = (m: MapMark) => m.line && coming.some((s) => s.as === m.line!.join());
  return (
    <svg className="inklines" aria-hidden="true">
      {marks.map((m) => {
        if (grows(m)) return null;
        const d = lineOf(m, spots, here), hue = m.hue ?? hueOf(m.by ?? 'you', team), look = lit.ids.has(`mark ${m.id}`) ? lit.how : m.id === open ? 'on' : undefined;
        if (d && m.parts && m.line && (seen.has(m.id) || !drawsItself(m.line))) return <Stretches key={m.id} points={drawnAt(m, spots)} own={hue} look={look} {...m} />;
        return d && (seen.has(m.id) || (m.line && !drawsItself(m.line)) ? <path key={m.id} className={look} style={{ stroke: hue }} d={d} /> : <DrawnLine key={m.id} className={look} hue={hue} zoom={zoom} d={d} onDone={() => seen.add(m.id)} />);
      })}
      {coming.map((s) => <GrowingLine key={`grows ${s.n}`} sketch={s} hue={hueOf('you', team)} zoom={zoom} onDone={() => { const m = marks.find((x) => x.line?.join() === s.as); if (m) seen.add(m.id); }} />)}
      {writing.map(({ id, by, at: [x, y] }) => <Pencil key={id} at={{ x: x + 26 / zoom, y: y - 8 / zoom }} hue={hueOf(by, team)} zoom={zoom} />)}
      {drawing.length > 1 && <><path d={pathOf(drawing)} /><Pencil at={drawing.at(-1)} hue={hueOf('you', team)} zoom={zoom} /></>}
    </svg>
  );
}

/** One mark, in the colour of who spoke last. */
function Pin({ team, m, busy, says, game, open, at, onPress }: { team: Team; m: MapMark; busy: Busy | undefined; says: string; game: boolean; open: boolean; at: CSSProperties; onPress: () => void }) {
  const last = m.said.at(-1)?.by ?? 'you', lit = useLit(), who = busy ? `${helperName(busy.by, game, team)} answers` : last === 'you' ? 'Your mark' : helperName(last, game, team);
  return <button data-still className={`inkpin ${busy ? 'busy' : !m.said.length && !m.offer && !m.made && (m.line || m.ring || m.on.length === 2) ? 'bare' : ''} ${lit.ids.has(`mark ${m.id}`) ? lit.how : ''}`} aria-expanded={open} aria-label={`${says}. ${who}`} title={who} style={{ ...at, ...hue(busy?.by ?? last, team) }} onClick={onPress}><Icon name={m.made ? 'ok' : busy ? 'more' : 'talk'} size={13} /></button>;
}

/** What was said on one spot, and what can be done there. */
function InkBox({ map, m, name, at, onAsk, onKeep, onClose }: { map: PartMapNow; m: MapMark; name: (key: string) => string | undefined; at: CSSProperties; onAsk: (by: Helper) => void; onKeep: (m: MapMark, offer: Suggested) => Promise<void>; onClose: () => void }) {
  const { ink: { ink, change }, game, team, kinds, looked } = map, first = askedFirst(m.on, team), [text, setText] = useState(''), [sent, setSent] = useState(false), end = useRef<HTMLDivElement>(null);
  const busy = ink.busy[m.id], waits = isWaiting(m, ink.busy), failed = ink.failed[m.id], last = m.said.at(-1), offer = m.offer, one = m.on.length === 1 ? looked.of.get(m.on[0]!) : undefined;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [m.said.length, busy?.by, Boolean(offer)]);
  const say = async (words: string, then?: Helper, plain = false) => { if (!words.trim()) return; setSent(true); const called = plain ? null : calledIn(words, team), by = called?.role ?? then; if ((called && !called.words) || await change({ say: called?.words || words, on: m.id }) !== undefined) { setText(''); if (by) onAsk(by); } setSent(false); };
  /** What still stands in the field goes along. */
  const go = (by: Helper) => { if (text.trim()) void say(text, by); else onAsk(by); };
  return (
    <section className="inkbox" data-still onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }} style={at} aria-label={markSays(m, name)}>
      <header><h2>{markSays(m, name)}</h2><button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button></header>
      <div className="inksaid">
        {m.said.map((w, i) => <p key={i} style={hue(w.by, team)}><b>{w.by === 'you' ? 'You' : helperName(w.by, game, team)}</b>{w.text}</p>)}
        {last?.ask && !busy && <div className="inkpicks">{last.ask.map((a) => <button key={a} className="button" disabled={sent} onClick={() => void say(a, last.by === 'you' || !here(team).some((x) => x.id === last.by) ? first : last.by, true)}>{a}</button>)}</div>}
        {offer && <div className="inkoffer" style={hue(offer.by, team)}>
          <small>A new part, not in your project yet</small><strong>{offer.name}</strong><p className="soft">{offer.is}</p>
          <p className="dim">{kindName(offer.kind, kinds)}{offer.uses.some(name) && `. Uses ${offer.uses.flatMap((k) => name(k) ?? []).join(', ')}`}</p>
          <div><button className="button main-one" disabled={sent} onClick={() => { setSent(true); void onKeep(m, offer).finally(() => setSent(false)); }}>Keep it</button><button className="button" onClick={() => void change({ refuse: m.id })}>No</button></div>
        </div>}
        {m.made && looked.of.has(m.made) && <p className="green">“{name(m.made)}” came out of this.</p>}
        {(m.line || m.ring || m.on.length === 2) && !m.said.length && <InkColours m={m} onPick={(to) => void change({ lay: { ...m, ...to } })} />}
        {m.line && <DrawnRow map={map} m={m} />}
        {busy && <p className="soft"><span className="spin" />{helperName(busy.by, game, team)} {busy.runs ? 'reads and answers' : 'comes here next'}</p>}
        {failed && !busy && <p className="amber" role="alert">{failed}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void say(text); }}><input autoFocus value={text} maxLength={800} placeholder={m.said.length ? 'Say something back, or call somebody' : 'What do you think here?'} aria-label="Your note" onChange={(e) => setText(e.target.value)} /></form>
      {!busy && <div className="inkask">
        <button className={`button ${waits || text.trim() ? 'main-one' : ''}`} disabled={sent} title={helperDoes(first, team)} onClick={() => go(first)}>Ask {helperIn(calledIn(text, team)?.role ?? first, game, team)}</button>
        <span role="group" aria-label="Ask somebody else">{rolesNow(game, team).filter((r) => r.id !== first).map((r) => <button key={r.id} disabled={sent} title={r.does} style={hue(r.id, team)} onClick={() => go(r.id)}><i />{r.name}</button>)}</span>
      </div>}
      <footer>
        {one && <button className="link" onClick={() => void mineOf(map, one)}>{isMine(one) ? 'Let agents work on it again' : 'I’ll do this myself'}</button>}
        <button className="link" onClick={() => { onClose(); void change({ drop: m.id }); }}>Take it away</button>
      </footer>
    </section>
  );
}

/** The person takes a part, or gives it back. It is written on the page of the part. */
export const mineOf = (map: PartMapNow, p: Piece) => map.edit(p.key, { mine: !isMine(p) }, isMine(p) ? `Agents may work on “${p.name}” again.` : `“${p.name}” is yours. Its page tells agents to leave it alone.`);

const PENS = [['Amber', '#e5ae52'], ['Red', '#e0645c'], ['Pink', '#e58ac0'], ['Purple', '#a98be0'], ['Blue', '#5b9be8'], ['Teal', '#45d3bf'], ['Green', '#6cc06f'], ['White', '#f2f2f4']] as const;
/** The colour of a drawing, or of one part of it. */
function InkColours({ m, onPick }: { m: MapMark; onPick: (to: Coloured) => void }) {
  const [part, setPart] = useState(''), names = [...new Set((m.parts ?? []).map((p) => p.name))], now = part ? m.parts?.find((p) => p.name === part)?.hue ?? m.hue : m.hue;
  return (
    <div className="inkhues">
      {names.length > 1 && <select aria-label="Which part gets the colour" value={part} onChange={(e) => setPart(e.target.value)}><option value="">All of it</option>{names.map((n) => <option key={n} value={n}>{n.replace(/^./, (c) => c.toUpperCase())}</option>)}</select>}
      <span role="group" aria-label="Colour">{PENS.map(([name, hue]) => <button key={hue} type="button" aria-label={name} title={name} aria-pressed={now === hue} style={{ background: hue }} onClick={() => { const to = recoloured(m, hue, part); if (to) onPick(to); }} />)}</span>
    </div>
  );
}
