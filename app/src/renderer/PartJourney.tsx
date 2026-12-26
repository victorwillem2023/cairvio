import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Look } from '../shared/cast';
import { byDoors, freeOf, isOn, landsAt, laneOf, LONGEST, newLevels, notesOf, reachedOf, sayWhen, UNITS, type Lane, type Note, type Plan, type Reached, type Unit } from '../shared/journey';
import { NOWHERE } from '../shared/world';
import type { Piece, When } from '../shared/rounds';
import type { SessionInfo } from '../shared/types';
import { Chip, PartFace, StepDot, workOn } from './PartFace';
import { useJourney, type JourneyMap } from './useJourney';
import type { PartMapNow } from './usePartMap';

interface Props { map: PartMapNow; find: string; sessions: SessionInfo[]; looks: Record<string, Look | null>; onOpen: (key: string) => void }
type OnLine = Piece & { when: When };
const LANES: [Lane, string][] = [['where', 'Where they are'], ['learn', 'What is new'], ['about', 'What it is about']];
/** So many of a list stand there at once. */
const FREE = 24, LEVELS = 12;
/** Narrower than this and nobody can press it. The line scrolls then. */
const SLOT = 44, HIGH: Record<Lane, number> = { where: 62, learn: 36, about: 36 };

/** The way through a game, along one line. The line is a plan, and what the game and its players say stands beside it. */
export function JourneyView({ map, find, sessions, looks, onOpen }: Props) {
  const j = useJourney(map), { pieces, plan } = j, world = map.content?.world ?? NOWHERE, [picked, setPicked] = useState(''), q = find.trim().toLowerCase();
  const on = useMemo(() => pieces.filter(isOn), [pieces]), reached = reachedOf(pieces, plan.unit, j.plays), cur = on.find((p) => p.key === picked);
  const notes = notesOf(pieces, plan, world, j.plays).filter((n) => map.kept.later[`journey ${n.id}`] !== n.print);
  if (!j.ready) return <p className="thinking soft hollow"><span className="spin" />Reading the journey</p>;
  const add = (p: Piece) => { j.put({ [p.key]: landsAt(p, pieces) }); setPicked(p.key); };
  return (
    <div className="scroll"><div className="column wide journey">
      <header className="jo-top">
        <p className="soft">{on.length ? 'This is your plan. Drag a part to move it, or pull its right side to make it longer.' : 'Put the place where it all begins on the line first. This line is your plan, and Cairvio lays what your game and your players say beside it.'}</p>
        <Long plan={plan} least={Math.max(1, ...on.map((p) => p.when[1]))} onKeep={(by) => void j.keep(by)} />
      </header>
      <Line j={j} on={on} reached={reached} dim={(p) => Boolean(q) && !p.name.toLowerCase().includes(q)} notes={notes} picked={picked} onPick={setPicked} onOpen={onOpen} face={(p) => <PartFace p={p} mine={workOn(p.key, map.kept, sessions).mine} look={looks[p.key]} />} />
      {cur && <Picked key={cur.key} p={cur} unit={plan.unit} onPut={(w) => j.put({ [cur.key]: w })} onOff={() => { j.put({ [cur.key]: null }, `“${cur.name}” is off the line. Its page is still there.`); setPicked(''); }} onOpen={() => onOpen(cur.key)} />}
      <div className="jo-below">
        <section><h2>What the line tells you</h2>
          {notes.length ? <ul className="jo-notes">{notes.map((n) => <li key={n.id} className={n.tone}><strong>{n.title}</strong><p className="soft">{n.why}</p><p className="jo-does">{n.part && <button className="link" onClick={() => setPicked(n.part!)}>Show it</button>}<button className="link" onClick={() => void map.keep({ later: { [`journey ${n.id}`]: n.print } })}>It’s meant so</button></p></li>)}</ul>
            : <p className="soft">{on.length > 2 ? 'Nothing comes too early, and nothing stands out.' : 'Put a few parts on the line, and you see here what comes too early, or where it stays quiet for long.'}</p>}
        </section>
        <Free j={j} map={map} q={q} onAdd={add} />
      </div>
    </div></div>
  );
}

function Long({ plan, least, onKeep }: { plan: Plan; least: number; onKeep: (by: Partial<Plan>) => void }) {
  const [text, setText] = useState(`${plan.long}`);
  useEffect(() => setText(`${plan.long}`), [plan.long]);
  const keep = () => { const n = Math.round(Number(text)); if (!(n >= 1)) { setText(`${plan.long}`); return; } const long = Math.min(LONGEST, Math.max(least, n)); setText(`${long}`); if (long !== plan.long) onKeep({ long, feel: plan.feel.slice(0, long) }); };
  return <p className="jo-long"><label htmlFor="jo-long">It takes</label><input id="jo-long" type="number" min={least} max={LONGEST} value={text} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter') keep(); }} /><select aria-label="Counted in" value={plan.unit} onChange={(e) => onKeep({ unit: e.target.value as Unit })}>{Object.entries(UNITS).map(([u, name]) => <option key={u} value={u}>{name}</option>)}</select></p>;
}

/** Which of them stand below each other, because they come at the same time. `wide`: how many steps a name takes. */
function rowsOf(on: readonly OnLine[], wide: (p: OnLine) => number): { rows: [OnLine, number][]; many: number } {
  const ends: number[] = [], rows = [...on].sort((a, b) => a.when[0] - b.when[0] || b.when[1] - a.when[1]).map((p): [OnLine, number] => {
    const free = ends.findIndex((e) => e <= p.when[0]), r = free < 0 ? ends.length : free;
    ends[r] = Math.max(p.when[1] + 1, p.when[0] + wide(p));
    return [p, r];
  });
  // the page keeps them in one order: a button that changes its place there lets go of the pointer that drags it
  rows.sort(([a], [b]) => (a.key < b.key ? -1 : 1));
  return { rows, many: Math.max(1, ends.length) };
}

interface LineProps { j: JourneyMap; on: OnLine[]; reached: Reached[]; dim: (p: Piece) => boolean; notes: Note[]; picked: string; onPick: (key: string) => void; onOpen: (key: string) => void; face: (p: Piece) => React.ReactNode }
function Line({ j, on, reached, dim, notes, picked, onPick, onOpen, face }: LineProps) {
  const { plan } = j, box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(900), [moved, setMoved] = useState<{ key: string; when: When } | null>(null);
  useEffect(() => { const el = box.current!, watch = new ResizeObserver(() => setWidth(el.clientWidth)); watch.observe(el); return () => watch.disconnect(); }, []);
  const slot = Math.max(SLOT, (width - 130) / plan.long), bad = new Set(notes.flatMap((n) => (n.tone === 'bad' && n.part) || [])), now = on.map((p) => (moved?.key === p.key ? { ...p, when: moved.when } : p));
  const lane = ([of, title]: [Lane, string]) => {
    const all = now.filter((p) => laneOf(p) === of), { rows, many } = rowsOf(all, (p) => (of === 'where' ? 1 : (p.name.length * 7.5 + 42) / slot)), high = HIGH[of];
    return <div key={of} className={`jo-lane of-${of}`}><h3>{title}</h3><div className="jo-in" style={{ minHeight: many * high + 8 }}>{rows.map(([p, r]) => <Event key={p.key} p={p} long={plan.long} slot={slot} top={r * high + 5} on={p.key === picked} bad={bad.has(p.key)} dim={dim(p)} face={of === 'where' ? face(p) : undefined} says={sayWhen(p.when, plan.unit)} onMove={(when) => setMoved(when && { key: p.key, when })} onPut={(when) => { setMoved(null); j.put({ [p.key]: when }); }} onPick={() => onPick(p.key === picked ? '' : p.key)} onOpen={() => onOpen(p.key)} />)}</div></div>;
  };
  return (
    <div className="jo-line" ref={box}><div style={{ width: 130 + slot * plan.long, '--slot': `${slot}px` } as React.CSSProperties}>
      <div className="jo-lane jo-count"><h3>{UNITS[plan.unit].charAt(0).toUpperCase() + UNITS[plan.unit].slice(1)}</h3><div>{Array.from({ length: plan.long }, (_, i) => <span key={i}>{i + 1}</span>)}</div></div>
      {lane(LANES[0]!)}
      {reached.length > 0 && <Real reached={reached} plays={j.plays} plan={plan} slot={slot} />}
      {LANES.slice(1).map(lane)}
      <Feel plan={plan} slot={slot} onKeep={(feel) => void j.keep({ feel })} />
    </div></div>
  );
}

/** When players really got there. Nobody can drag this. */
function Real({ reached, plays, plan, slot }: { reached: Reached[]; plays: JourneyMap['plays']; plan: Plan; slot: number }) {
  const { rows, many } = rowsOf(reached.map((r) => ({ ...r.part, when: [Math.min(plan.long, r.at), Math.min(plan.long, r.at)] as When })), (p) => (p.name.length * 7 + 30) / slot), old = plays.filter((v) => v.older).length;
  const at = new Map(reached.map((r) => [r.part.key, r]));
  return <div className="jo-lane of-real"><h3>Where players were<small>{plays.length === 1 ? 'One player' : `${plays.length} players`}{old > 0 && `, ${old === plays.length ? '' : `${old} `}in an older version`}</small></h3><div className="jo-in" style={{ minHeight: many * 28 + 8 }}>{rows.map(([p, r]) => { const x = at.get(p.key)!; return <span key={p.key} className="jo-real" style={{ left: (p.when[0] - 1) * slot + 4, top: r * 28 + 4 }} title={`${x.people === 1 ? 'One player' : `${x.people} players`} got there, in ${plan.unit} ${x.at}`}>{p.name}{x.at > plan.long && <small>{plan.unit} {x.at}</small>}</span>; })}</div></div>;
}

interface EventProps { p: OnLine; long: number; slot: number; top: number; on: boolean; bad: boolean; dim: boolean; face: React.ReactNode; says: string; onMove: (when: When | null) => void; onPut: (when: When) => void; onPick: () => void; onOpen: () => void }
function Event({ p, long, slot, top, on, bad, dim, face, says, onMove, onPut, onPick, onOpen }: EventProps) {
  const drag = useRef<{ x: number; was: When; end: boolean; now: When } | null>(null), [from, to] = p.when, wide = to > from || face !== undefined;
  const by = ([a, b]: When, n: number, end: boolean): When => { if (end) return [a, Math.min(long, Math.max(a, b + n))]; const m = Math.min(long - b, Math.max(1 - a, n)); return [a + m, b + m]; };
  const down = (e: PointerEvent<HTMLButtonElement>) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, was: p.when, end: (e.target as HTMLElement).classList.contains('jo-pull'), now: p.when }; };
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; const now = by(d.was, Math.round((e.clientX - d.x) / slot), d.end); if (now.join() !== d.now.join()) { d.now = now; onMove(now); } };
  const up = (e: PointerEvent) => { const d = drag.current; drag.current = null; if (!d) return; if (d.now.join() !== d.was.join()) onPut(d.now); else { onMove(null); if (Math.abs(e.clientX - d.x) < 5) onPick(); } };
  const key = (e: KeyboardEvent) => {
    const n = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (n) { e.preventDefault(); const now = by(p.when, n, e.shiftKey); if (now.join() !== p.when.join()) onPut(now); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); }
  };
  return (
    <button className={`jo-part ${bad ? 'bad' : ''} ${dim ? 'dim-out' : ''}`} aria-pressed={on} aria-label={`${p.name}, ${says}`} title={`${says}. Press twice to open its page. With the arrow keys you move it too, and with Shift you make it longer`} style={{ left: (from - 1) * slot + 2, top, ...(wide ? { width: (to - from + 1) * slot - 4 } : { maxWidth: (long - from + 1) * slot - 4 }) }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; onMove(null); }} onLostPointerCapture={() => { if (drag.current) { drag.current = null; onMove(null); } }} onDoubleClick={onOpen} onKeyDown={key}>
      {face !== undefined ? <span className="jo-face">{face}</span> : <StepDot p={p} />}<strong>{p.name}</strong><i className="jo-pull" aria-hidden="true" />
    </button>
  );
}

/** A number that is kept once they stopped typing: "1" on the way to "12" moves nothing. */
function Step({ label, value, onKeep }: { label: string; value: number; onKeep: (n: number) => void }) {
  const [text, setText] = useState(`${value}`), wait = useRef(0), n = Math.round(Number(text));
  useEffect(() => { setText(`${value}`); }, [value]);
  useEffect(() => () => clearTimeout(wait.current), []);
  const keep = (to: number) => { clearTimeout(wait.current); if (to >= 1 && to <= LONGEST) { if (to !== value) onKeep(to); } else setText(`${value}`); };
  return <label>{label}<input type="number" min={1} max={LONGEST} value={text} onChange={(e) => { setText(e.target.value); clearTimeout(wait.current); const to = Math.round(Number(e.target.value)); if (to >= 1) wait.current = window.setTimeout(() => keep(to), 700); }} onBlur={() => keep(n)} onKeyDown={(e) => { if (e.key === 'Enter') keep(n); }} /></label>;
}
function Picked({ p, unit, onPut, onOff, onOpen }: { p: OnLine; unit: Unit; onPut: (w: When) => void; onOff: () => void; onOpen: () => void }) {
  const [from, to] = p.when;
  return <section className="jo-picked"><strong><StepDot p={p} />{p.name}</strong><Step label={`From ${unit}`} value={from} onKeep={(n) => onPut([n, Math.min(LONGEST, n + to - from)])} /><Step label="to" value={to} onKeep={(n) => onPut([Math.min(from, n), n])} /><span className="grow" /><button className="button small" onClick={onOpen}>Open its page</button><button className="button small quiet" onClick={onOff}>Take it off the line</button></section>;
}

/** How tense it should feel. It is drawn by hand, and measures nothing. */
function Feel({ plan, slot, onKeep }: { plan: Plan; slot: number; onKeep: (feel: number[]) => void }) {
  const drawn = plan.feel.length > 0, [now, setNow] = useState(plan.feel), held = useRef(false), last = useRef(now);
  useEffect(() => { if (!held.current) { setNow(plan.feel); last.current = plan.feel; } }, [plan.feel.join()]);
  const all = Array.from({ length: plan.long }, (_, i) => now[i] ?? 2), set = (i: number, v: number) => { const to = all.map((x, n) => (n === i ? v : x)); last.current = to; setNow(to); };
  const paint = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), i = Math.min(plan.long - 1, Math.max(0, Math.floor((e.clientX - r.left) / slot))), v = Math.min(5, Math.max(1, 5 - Math.floor((e.clientY - r.top) / (r.height / 5))));
    if ((last.current[i] ?? 0) !== v || !last.current.length) set(i, v);
  };
  const done = () => { if (held.current) { held.current = false; if (last.current.join() !== plan.feel.join()) onKeep(last.current); } };
  return (
    <div className="jo-lane of-feel"><h3>How tense you want it<small>{drawn ? 'You drew this' : 'Draw it here'}</small>{drawn && <button className="link" onClick={() => onKeep([])}>Wipe it</button>}</h3>
      <div className="jo-in" onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); held.current = true; paint(e); }} onPointerMove={(e) => { if (held.current) paint(e); }} onPointerUp={done} onPointerCancel={done}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className={now.length ? '' : 'none'}><polyline points={all.map((v, i) => `${((i + 0.5) / plan.long) * 100},${100 - (v - 0.5) * 20}`).join(' ')} /></svg>
        {all.map((v, i) => <input key={i} type="range" min={1} max={5} value={v} aria-label={`How tense, ${plan.unit} ${i + 1}`} style={{ left: i * slot, width: slot }} onChange={(e) => { set(i, Number(e.target.value)); onKeep(last.current); }} />)}
      </div></div>
  );
}

/** What can still go on the line: parts, and levels of the game that are no part yet. */
function Free({ j, map, q, onAdd }: { j: JourneyMap; map: PartMapNow; q: string; onAdd: (p: Piece) => void }) {
  const { pieces } = j, world = map.content?.world ?? NOWHERE, hit = (name: string) => !q || name.toLowerCase().includes(q), free = freeOf(pieces).filter((p) => hit(p.name)), order = byDoors(pieces, world), many = Object.keys(order).length, levels = newLevels(pieces, world).filter((l) => hit(l.name));
  const [all, setAll] = useState(false), [busy, setBusy] = useState('');
  const fresh = async (name: string) => { setBusy(name); const made = await map.make({ kind: 'place', name }); setBusy(''); if (made) onAdd(made.piece); };
  if (!free.length && !levels.length) return null;
  return (
    <section>
      {free.length > 0 && <><h2>Not on the line yet<small>{free.length}</small></h2>
        {many > 1 && <p className="jo-doors"><span className="soft">The doors in your game say in which order somebody can reach {many} of these places.</span><button className="button small" onClick={() => j.put(order, `${many} places stand in the order of their doors.`)}>Put them in that order</button></p>}
        <div className="pm-chips">{(all ? free : free.slice(0, FREE)).map((p) => <Chip key={p.key} p={p} onOpen={() => onAdd(p)} />)}{!all && free.length > FREE && <button className="link" onClick={() => setAll(true)}>{free.length - FREE} more</button>}</div></>}
      {levels.length > 0 && <><h2>Levels in your game<small>{levels.length}</small></h2><p className="soft">These have no part yet. Press one to make it a part, and put it on the line.</p>
        <div className="pm-chips">{levels.slice(0, LEVELS).map((l) => <button key={l.id} className="pm-chip jo-new" disabled={Boolean(busy)} title={l.file} onClick={() => void fresh(l.name)}>{l.name}<span aria-hidden="true">+</span></button>)}{levels.length > LEVELS && <span className="dim">and {levels.length - LEVELS} more. Search for one by its name.</span>}</div></>}
    </section>
  );
}
