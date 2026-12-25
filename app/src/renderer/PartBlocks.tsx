import { useState, type ReactNode } from 'react';
import { STEP_NAMES, stepName, type Block, type BlockKey, type PartNow } from '../shared/partmap';
import { isBack, usedBy, type Piece } from '../shared/rounds';
import { StepDot } from './PartFace';
import { AddLine, Words } from './PartWords';
import type { PartMapNow } from './usePartMap';

export interface BlockProps { map: PartMapNow; now: PartNow; onOpen: (key: string) => void }
const day = (at: string) => { const d = new Date(at.replace(' ', 'T')); return Number.isNaN(+d) ? at : d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
export const BLOCK_NAMES: Record<BlockKey, string> = { is: 'What it is', inside: 'Inside it', asks: 'Still open', needs: 'What it needs', versions: 'Versions', tests: 'Who tried it', days: 'What happened', near: 'What it touches' };
export const blockName = (b: Block) => (b.b.startsWith('own:') ? b.b.slice(4) : BLOCK_NAMES[b.b as BlockKey] ?? b.b);

const Chip = ({ p, onOpen }: { p: Piece; onOpen: (key: string) => void }) => <button className="pm-chip" onClick={() => onOpen(p.key)}><StepDot p={p} />{p.name}{p.step && !Object.hasOwn(STEP_NAMES, p.step) && <small>{p.step}</small>}</button>;

const SHOW: Record<BlockKey, (props: BlockProps) => ReactNode> = {
  is: ({ map, now: { piece: { key }, more } }) => (
    <>
      <Words className="large" text={more.is} label="What it is" empty="Say in one sentence what this is" onKeep={(text) => map.edit(key, { line: 'What it is', text, was: more.is })} />
      <h3>What it must not become</h3>
      <Words text={more.not} label="What it must not become" empty="One line is enough" onKeep={(text) => map.edit(key, { line: 'Must not become', text, was: more.not })} />
    </>
  ),
  inside: ({ map, now: { piece: { key, kind }, more }, onOpen }) => (
    <>
      <div className="pm-chips">{map.looked.in(key).map((p) => <Chip key={p.key} p={p} onOpen={onOpen} />)}</div>
      {more.made.length > 0 && <ul className="pm-ticks">{more.made.map((t, i) => <li key={`${t.text} ${i}`}><label><input type="checkbox" checked={t.done} onChange={() => void map.edit(key, { made: t.text, done: !t.done })} /><span>{t.text}</span></label><button className="link" title="It leaves this list, and becomes a part inside this one" onClick={() => void map.grow(key, t.text).then((p) => { if (p) onOpen(p.piece.key); })}>Give it a page</button></li>)}</ul>}
      <AddLine label="Add something small" button="Add" most={80} onAdd={(made) => map.edit(key, { made, done: false })} />
      <AddLine label="Or a part with a page of its own" button="Make it" most={60} onAdd={(name) => map.make({ kind: kind === 'character' ? 'other' : kind, name, within: key })} />
    </>
  ),
  asks: ({ map, now: { piece: { key }, more } }) => (
    <>
      <ul className="pm-asked">{more.questions.map((q, i) => <li key={`${q.text} ${i}`}><p className={q.done ? 'dim' : ''}>{q.text}</p>{q.done ? <p>{q.answer}</p> : <AddLine label="Your answer" button="Keep it" most={280} onAdd={(answer) => map.edit(key, { answer, to: q.text })} />}</li>)}</ul>
      <AddLine label="What don’t you know yet?" button="Add" onAdd={(ask) => map.edit(key, { ask })} />
    </>
  ),
  needs: ({ now: { more } }) => (more.needs.length ? <div className="pm-needs">{more.needs.map((n) => <section key={n.kind}><h3>{n.kind}<small>{n.all.filter((t) => t.done).length} of {n.all.length}</small></h3><ul>{n.all.map((t, i) => <li key={`${t.text} ${i}`} className={t.done ? 'done' : ''}>{t.text}</li>)}</ul></section>)}</div>
    : <p className="soft">Nothing is asked for yet. When your agent works on this part, its pictures, sounds and moves come here.</p>),
  versions: ({ now: { more } }) => (more.versions.length ? <ul className="pm-tries">{more.versions.map((v) => <li key={v.name} className={v.chosen ? 'chosen' : ''}><strong>{v.name}</strong>{v.chosen && <small className="green">This one</small>}<p className="soft">{v.why}</p></li>)}</ul>
    : <p className="soft">When your agent makes a few versions to compare, they stand here with the one you chose.</p>),
  tests: (props) => <Tests {...props} />,
  days: ({ now: { piece } }) => (piece.rounds.length ? <ol className="pm-days">{piece.rounds.map((r, i) => <li key={`${r.at} ${i}`}><time>{day(r.at)}</time><div><strong>{stepName(r.step)}</strong>{i > 0 && isBack(piece.rounds[i - 1]!.step, r.step) && <small className="amber">Opened again</small>}{r.why && <p className="soft">{r.why}</p>}</div></li>).reverse()}</ol>
    : <p className="soft">Every time it moves to another stage, the day and the reason stay here.</p>),
  near: ({ map, now: { piece }, onOpen }) => {
    const uses = piece.uses.flatMap((k) => map.looked.of.get(k) ?? []), by = usedBy(map.pieces, piece.key);
    return <div className="pm-touches"><section><h3>It uses</h3><div className="pm-chips">{uses.map((p) => <Chip key={p.key} p={p} onOpen={onOpen} />)}{!uses.length && <p className="soft">Nothing.</p>}</div></section><section><h3>{by.length === 1 ? 'One part uses it' : by.length ? `${by.length} parts use it` : 'What uses it'}</h3><div className="pm-chips">{by.slice(0, 40).map((p) => <Chip key={p.key} p={p} onOpen={onOpen} />)}{by.length > 40 && <span className="dim">and {by.length - 40} more</span>}{!by.length && <p className="soft">Nothing yet.</p>}</div></section></div>;
  },
};

function Tests({ map, now: { piece: { key }, more } }: BlockProps) {
  const [people, setPeople] = useState(1);
  return (
    <>
      {more.tests.length > 0 && <ol className="pm-days">{more.tests.map((t, i) => <li key={`${t.at} ${i}`}><time>{day(t.at)}</time><div><strong>{t.people === 1 ? 'One person' : `${t.people} people`}</strong><p className="soft">{t.what}</p></div></li>)}</ol>}
      <p className="soft">Give it to somebody who didn’t make it, explain nothing, and watch where they stop.</p>
      <div className="pm-tried"><label>People<input type="number" min={1} max={999} value={people} onChange={(e) => setPeople(Math.max(1, Math.min(999, Math.round(+e.target.value) || 1)))} /></label><AddLine label="What did you see?" button="Keep it" most={900} onAdd={(tried) => map.edit(key, { tried, people })} /></div>
    </>
  );
}

/** What stands in a block. One with a name of the person's own is a piece of the page they can write in. */
export function BlockBody({ b, ...props }: BlockProps & { b: Block }) {
  const { map, now } = props, show = SHOW[b.b as BlockKey];
  if (show) return <>{show(props)}</>;
  const head = b.b.slice(4), body = now.more.others.find((o) => o.head === head)?.body ?? '';
  return <Words lines most={20_000} text={body} label={head} empty="Write, or let your agent fill it" onKeep={(text) => map.edit(now.piece.key, { head, text, was: body })} />;
}
