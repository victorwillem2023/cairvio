import { useState } from 'react';
import { isOld, STEP_NAMES, stepName } from '../shared/partmap';
import { sayMany, standing, TARGETS, toBegin, withPart, without, type Standing } from '../shared/nextversion';
import { changedBelow, codeMoved, leaning, names, type NextVersion, type Piece } from '../shared/rounds';
import { Chip } from './PartBlocks';
import { AddLine, Words } from './PartWords';
import type { PartMapNow } from './usePartMap';

interface Props { map: PartMapNow; find: string; onOpen: (key: string) => void }
const EMPTY: NextVersion = { name: '', why: '', parts: [] };
const HELP: Record<string, string> = { dream: 'Nobody made it yet.', try: 'It is a rough version. Is it good enough to keep?', shape: 'It is being made.', test: 'Somebody has to try it.' };
/** Why a part isn't ready, in one line. */
function whyNot(all: readonly Piece[], { p }: Standing): string {
  const old = changedBelow(all, p);
  return old.length ? `${names(old)} changed after somebody last tried it.` : codeMoved(p) ? 'Its code changed after somebody last looked at it.' : HELP[p.step ?? ''] ?? (p.step ? 'You gave it a stage of your own, so you say when it is ready.' : 'Nobody said yet how far it is.');
}

/** The few parts that have to be ready together. Only the choice is kept: how far each is comes from the part itself. */
export function NextView({ map, find, onOpen }: Props) {
  const { pieces, next } = map, now = standing(pieces, next), v = next ?? EMPTY, [sure, setSure] = useState(false);
  const inIt = new Set(v.parts.map((p) => p.key)), q = find.trim().toLowerCase(), hit = (p: Piece) => !q || p.name.toLowerCase().includes(q);
  const todo = now.rows.filter((r) => !r.ready).sort((a, b) => leaning(pieces, b.p.key).length - leaning(pieces, a.p.key).length), ready = now.rows.filter((r) => r.ready), later = pieces.filter((p) => !inIt.has(p.key) && hit(p));
  const keep = (to: NextVersion, says?: string) => map.choose(to, says), add = (p: Piece) => void keep(withPart(next, p.key));
  const many = sayMany(now), all = now.rows.length, begin = toBegin(pieces);
  return (
    <div className="scroll"><div className="column nextview">
      <header className="nv-goal">
        <Words className="nv-name" most={80} text={v.name} label="Name of the next version" empty="Give the next version a name" onKeep={(name) => keep({ ...v, name })} />
        <Words most={400} text={v.why} label="What somebody can do in it" empty="What can somebody do in it, from beginning to end?" onKeep={(why) => keep({ ...v, why })} />
        {all > 0 && <div className="nv-far"><div className="nv-meter" role="img" aria-label={`${ready.length} of ${all} ready`}>{[...ready, ...todo].map((r) => <i key={r.p.key} className={r.ready ? 'nv-ok' : ''} />)}</div><p><b>{ready.length} of {all}</b> {all === 1 ? 'part is' : 'parts are'} ready. {pieces.length - all} can wait.</p></div>}
      </header>
      {many && <section className="nv-say amber"><p>{many}</p>{now.spare.length > 0 && <button className="button small" onClick={() => void keep(without(v, now.spare.slice(0, 3).map((p) => p.key)), `${names(now.spare.slice(0, 3))} can wait.`)}>Let {names(now.spare.slice(0, 3))} wait</button>}</section>}
      {now.missing.length > 0 && <section className="nv-say"><p>It also leans on {names(now.missing)}, and {now.missing.length === 1 ? 'that isn’t made yet' : 'those aren’t made yet'}.</p><button className="button small" onClick={() => void keep(now.missing.reduce<NextVersion>((n, p) => withPart(n, p.key), v))}>Take {now.missing.length === 1 ? 'it' : 'them'} in</button></section>}
      {now.gone.length > 0 && <section className="nv-say"><p>{now.gone.length === 1 ? 'One part of it was' : `${now.gone.length} parts of it were`} thrown away.</p><button className="button small" onClick={() => void keep(without(v, now.gone))}>Take {now.gone.length === 1 ? 'it' : 'them'} off the list</button></section>}
      {!all ? (
        <section className="nv-begin"><h2>Which few parts does somebody need for a good first time?</h2><p className="soft">Choose about five. The rest stays on the map, and waits.</p>
          <div className="pm-chips">{begin.map((p) => <Chip key={p.key} p={p} onOpen={() => add(p)} />)}</div>
          <button className="button main-one" onClick={() => void keep(begin.reduce<NextVersion>((n, p) => withPart(n, p.key), v), 'These are in the next version now.')}>Begin with these {begin.length}</button><p className="dim">{begin.some((p) => leaning(pieces, p.key).length) ? 'These are what most other parts lean on, and what is furthest already.' : 'These are what is furthest already.'}</p></section>
      ) : <>
        {todo.length > 0 && <section><h2>Still to do</h2><ul className="nv-rows">{todo.filter((r) => hit(r.p)).map((r) => <li key={r.p.key}><Chip p={r.p} onOpen={onOpen} /><div><strong>{stepName(r.p.step) || 'No stage yet'}{isOld(pieces, r.p) && <small className="amber">Look at it again</small>}</strong><p className="soft">{whyNot(pieces, r)}</p></div>
          <label>Ready at<select value={r.to} onChange={(e) => void keep({ ...v, parts: v.parts.map((x) => (x.key === r.p.key ? { ...x, step: e.target.value } : x)) })}>{[...new Set([...TARGETS, r.to])].map((s) => <option key={s} value={s}>{STEP_NAMES[s] ?? s}</option>)}</select></label>
          <button className="button small quiet" onClick={() => void keep(without(v, [r.p.key]), `“${r.p.name}” can wait.`)}>Let it wait</button></li>)}</ul></section>}
        {ready.length > 0 && <section><h2>Ready</h2><div className="pm-chips">{ready.filter((r) => hit(r.p)).map((r) => <Chip key={r.p.key} p={r.p} onOpen={onOpen} />)}</div></section>}
        {!todo.length && <section className="nv-say green"><p>Everything in it is ready. Let somebody try it, before you choose what comes after.</p>{sure ? <><button className="button small main-one" onClick={() => { setSure(false); void map.finish(); }}>Yes, choose the next one</button><button className="button small quiet" onClick={() => setSure(false)}>Not yet</button></> : <button className="button small" onClick={() => setSure(true)}>Somebody has it</button>}</section>}
      </>}
      {later.length > 0 && all > 0 && <section><h2>Can wait<small>{later.length}</small></h2><div className="pm-chips nv-later">{later.slice(0, 60).map((p) => <button key={p.key} className="pm-chip" title="Put it in the next version" onClick={() => add(p)}>{p.name}<span aria-hidden="true">+</span></button>)}{later.length > 60 && <span className="dim">and {later.length - 60} more. Search for one by its name.</span>}</div></section>}
      {all > 0 && <AddLine label="Or something that isn’t on the map yet" button="Make it" most={60} onAdd={async (name) => { const made = await map.make({ kind: map.kinds[0]![0], name }); return made && keep(withPart(v, made.piece.key)); }} />}
    </div></div>
  );
}
