import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { pathOf, type Lying } from '../shared/ink';
import { drawnAt, isMine, isWaiting, markOf, marksOn, markSays, type Busy, type MapMark, type NewMark, type Suggested } from '../shared/mapink';
import { kindName, type Spot } from '../shared/partmap';
import { askedFirst, calledIn, here, helperDoes, helperIn, helperName, rolesNow, type Helper, type Team } from '../shared/roles';
import type { Piece } from '../shared/rounds';
import { drawsItself } from './hands';
import { Icon } from './Icon';
import { arrowTo, circleRound } from './map-lines';
import { mapPicture } from './map-picture';
import { DrawnLine, Pencil } from './Pencil';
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
  const still = (e: { target: EventTarget }) => (e.target as Element).closest('[data-still]') !== null;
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
  const [open, setOpen] = useState(use.first ?? ''), was = useRef(layer), seen = useSeenInk(map.ink), pen = usePen(use, setOpen, seen.add);
  const name = (k: string) => looked.of.get(k)?.name;
  const marks = useMemo(() => marksOn(ink.marks, looked, layer), [ink.marks, looked, layer]), chosen = marks.find((m) => m.id === open);
  useEffect(() => { if (was.current === layer) return; was.current = layer; setOpen(''); pen.line.stop(); }, [layer]);

  /** The places of the parts that agents suggest: near their own kind where nothing lies, or on the empty spot that was marked. */
  const offers = useMemo(() => {
    const all = marks.filter((m) => m.offer), at = all.length ? placed([...here, ...all.map((m) => ({ key: `~${m.id}`, kind: m.offer!.kind }))], spots, kinds.map(([k]) => k)) : null;
    return all.flatMap((m) => { const spot = m.on.length || m.whole ? at?.[`~${m.id}`] : m.at; return spot ? [{ m, offer: m.offer!, spot }] : []; });
  }, [marks, here, spots, kinds]);
  /** Where its pin stands: on the corner of its first part, and more of them beside each other. */
  const pinAt = (m: MapMark): Spot | null => {
    if (!cam) return null;
    if (m.whole) { const n = marks.filter((x) => x.whole).indexOf(m); return [(size.width / 2 + n * 34 - cam.x) / cam.k, (84 - cam.y) / cam.k]; }
    const s = m.on[0] ? spots[m.on[0]] : m.at;
    return s ? (m.on[0] ? [s[0] + 4 + marks.filter((x) => x.on[0] === m.on[0]).indexOf(m) * 32 / Math.min(1, cam.k), s[1] - 6] : s) : null;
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

  return {
    /** The pen is put away. */ away: pen.off, look: pen.look, hold: pen.hold, drawing, over, bar: <InkBar first={askedFirst(picked ? [picked] : [], team)} map={map} marks={marks} pen={pen} empty={!here.length} onCall={async (role, words) => { const id = await map.ink.call({ role, words, on: picked ? [picked] : [], layer }); if (id) setOpen(id); }} about={picked ? name(picked) : undefined} onAsk={(ids) => { setOpen(''); for (const by of new Set(ids.map(first))) send(ids.filter((id) => first(id) === by), by); }} />,
    note: (key: string) => void pen.note(key), show: setOpen,
    /** True: Escape was for this. */
    close: () => { if (open) setOpen(''); else if (pen.on) pen.off(); else return false; return true; },
  };
}

/** How a mark looks on the map: as it was drawn, or as a script draws it. A plain note has only its pin. */
function lineOf(m: MapMark, all: Record<string, Spot>, here: ReadonlySet<string>): string {
  // a part that lies on another layer has a place there, not here
  const spots = Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k))), [a, b] = m.on.map((k) => spots[k]);
  return m.line ? pathOf(drawnAt(m, spots)) : m.ring ? m.on.flatMap((k) => (spots[k] ? [circleRound(spots[k])] : [])).join('') : a && b && m.on.length === 2 ? arrowTo(a, b) : '';
}
/** Everything that is drawn on this layer. What comes in while the person looks, and wasn't drawn by their own hand, draws itself. */
function InkLines({ team, marks, spots, zoom, here, open, drawing, writing, seen }: { team: Team; /** Those that lay there already, or were drawn by the person's own hand. */ seen: { has: (id: string) => boolean; add: (id: string) => void }; /** The parts that lie on this layer. */ here: ReadonlySet<string>; /** Where an agent is answering now. */ writing: { id: string; by: Helper; at: Spot }[]; marks: MapMark[]; spots: Record<string, Spot>; zoom: number; open: string; drawing: { x: number; y: number }[] }) {
  return (
    <svg className="inklines" aria-hidden="true">
      {marks.map((m) => {
        const d = lineOf(m, spots, here), hue = hueOf(m.by ?? 'you', team), look = m.id === open ? 'on' : undefined;
        return d && (seen.has(m.id) || (m.line && !drawsItself(m.line)) ? <path key={m.id} className={look} style={{ stroke: hue }} d={d} /> : <DrawnLine key={m.id} className={look} hue={hue} zoom={zoom} d={d} onDone={() => seen.add(m.id)} />);
      })}
      {writing.map(({ id, by, at: [x, y] }) => <Pencil key={id} at={{ x: x + 26 / zoom, y: y - 8 / zoom }} hue={hueOf(by, team)} zoom={zoom} />)}
      {drawing.length > 1 && <><path d={pathOf(drawing)} /><Pencil at={drawing.at(-1)} hue={hueOf('you', team)} zoom={zoom} /></>}
    </svg>
  );
}

/** One mark, in the colour of who spoke last. */
function Pin({ team, m, busy, says, game, open, at, onPress }: { team: Team; m: MapMark; busy: Busy | undefined; says: string; game: boolean; open: boolean; at: CSSProperties; onPress: () => void }) {
  const last = m.said.at(-1)?.by ?? 'you', who = busy ? `${helperName(busy.by, game, team)} answers` : last === 'you' ? 'Your mark' : helperName(last, game, team);
  return <button data-still className={`inkpin ${busy ? 'busy' : ''}`} aria-expanded={open} aria-label={`${says}. ${who}`} title={who} style={{ ...at, ...hue(busy?.by ?? last, team) }} onClick={onPress}><Icon name={m.made ? 'ok' : busy ? 'more' : 'talk'} size={13} /></button>;
}

/** The pen, and who is busy on the map now. */
function InkBar({ first, map, marks, pen, empty, about, onCall, onAsk }: { /** Who looks after what is picked. */ first: Helper; about: string | undefined; onCall: (role: Helper, words: string) => Promise<void>; map: PartMapNow; marks: MapMark[]; pen: ReturnType<typeof usePen>; empty: boolean; onAsk: (ids: string[]) => void }) {
  const [calls, setCalls] = useState(false), { ink: { ink, change, look, stop }, game, team } = map, waiting = marks.filter((m) => isWaiting(m, ink.busy)), who = [...new Set(Object.values(ink.busy).filter((b) => b.runs).map((b) => b.by))];
  const names = who.map((h, i) => (i ? helperIn(h, game, team) : helperName(h, game, team))).join(' and ');
  return (
    <div className="inkbar" data-still>
      {(who.length > 0 || ink.looking) && <p role="status"><span className="spin" />{who.length ? `${names} ${who.length > 1 ? 'are' : 'is'} answering` : 'The maker is looking at your map'}<button className="link" onClick={() => void stop()}>Stop</button></p>}
      {calls && <CallBox game={game} team={team} first={first} about={about} onCall={onCall} onClose={() => setCalls(false)} />}
      {pen.on && <p>Circle parts, draw a line between two, or press one to leave a note.</p>}
      <div>
        {waiting.length > 0 && <button className="button main-one" onClick={() => onAsk(waiting.map((m) => m.id))}>Ask about {waiting.length === 1 ? 'your mark' : `${waiting.length} marks`}</button>}
        {pen.on && pen.last && <button className="button" onClick={() => void change({ drop: pen.last! })}><Icon name="undo" size={14} />Take back</button>}
        {!ink.looking && <button className="button" disabled={empty} title="It reads your project, and leaves a few marks where it sees something" onClick={() => void look()}>Let the maker look</button>}
        <button className="button" aria-expanded={calls} disabled={empty} onClick={() => setCalls(!calls)}><Icon name="person" size={14} />Call an agent</button>
        <button className="button" aria-pressed={pen.on} disabled={empty} onClick={pen.turn}><Icon name="change" size={14} />Draw</button>
      </div>
    </div>
  );
}

/** Calls somebody by what they do: with a press, or with the name in front of the words. */
export function CallBox({ game, team, first, about, onCall, onClose }: { team: Team; first: Helper; game: boolean; about: string | undefined; onCall: (role: Helper, words: string) => Promise<void>; onClose: () => void }) {
  const [role, setRole] = useState<Helper>(first), [text, setText] = useState(''), [sent, setSent] = useState(false), named = calledIn(text, team), who = named?.role ?? role;
  const go = async () => { setSent(true); await onCall(who, named ? named.words : text.trim()); onClose(); };
  return (
    <form className="callbox" onSubmit={(e) => { e.preventDefault(); if (!sent) void go(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <h2>Who should look at {about ? `“${about}”` : 'the whole map'}?</h2>
      <div role="group" aria-label="Who">{rolesNow(game, team).map(({ id: h, name, does }) => <button key={h} type="button" aria-pressed={h === who} style={hue(h, team)} onClick={() => { setRole(h); if (named) setText(named.words); }}><i /><span>{name}<small>{does}</small></span></button>)}</div>
      <input autoFocus value={text} maxLength={800} placeholder={`${rolesNow(game, team).at(-1)!.name}, what do you think?`} aria-label="What do you ask?" onChange={(e) => setText(e.target.value)} />
      <button className="button main-one" disabled={sent}>Call {helperIn(who, game, team)}</button>
    </form>
  );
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
