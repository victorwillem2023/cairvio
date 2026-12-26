import { useMemo, useRef, useState } from 'react';
import type { Look } from '../shared/cast';
import { HOWS, names, type How, type Piece } from '../shared/rounds';
import { busiest, inOrder, kindOf, pairId, pairOf, pairsOf, type Pair, type Pairs } from '../shared/together';
import type { SessionInfo } from '../shared/types';
import { said } from './Notes';
import { Chip, PartFace, workOn } from './PartFace';
import { answer, HOW_NAMES, toneOf } from './PartMeets';
import { Words } from './PartWords';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
interface Props { map: PartMapNow; find: string; sessions: SessionInfo[]; looks: Record<string, Look | null>; onOpen: (key: string) => void; onStarted: (session: string) => void }
/** A bigger square has names nobody can read; the rest is in the list, and under "Any two". */
const SQUARE = 20, LIST = 8;
const KEY = [['good', 'Better together'], ['bad', 'In the way'], ['none', 'Nothing, on purpose'], ['said', 'Written down'], ['old', 'Look at it again'], ['open', 'They meet, and nobody said what happens']] as const;
const LABEL: Record<string, string> = { ...Object.fromEntries(KEY), '': 'nothing brings them together yet' };

/** What happens when two parts meet. Cairvio finds the pairs, and the person says what happens. */
export function TogetherView({ map, find, sessions, looks, onOpen, onStarted }: Props) {
  const { pieces, next, kept } = map, now = useMemo(() => pairsOf(pieces, kept.groups), [pieces, kept.groups]), order = useMemo(() => inOrder(now.pairs, next), [now, next]);
  const [id, setId] = useState(() => order[0]?.id ?? ''), [all, setAll] = useState(false), q = find.trim().toLowerCase();
  const [x, y] = id.split(' ').map((k) => map.looked.of.get(k)), first = order[0] ?? (now.rules.length > 1 ? pairOf(now, now.rules[0]!, now.rules[1]!) : undefined), cur = x && y ? pairOf(now, x, y) : first;
  if (!cur) return <div className="scroll"><p className="hollow soft">Make a second part that somebody does or that runs below, and you see here what happens when the two meet.</p></div>;
  const pick = (p: string) => { setId(p); document.querySelector('.togetherview')?.parentElement?.scrollTo({ top: 0, behavior: 'smooth' }); };
  const hit = order.filter((p) => !q || `${p.a.name} ${p.b.name}`.toLowerCase().includes(q)), list = hit.filter((p) => kindOf(p) !== 'done'), done = hit.filter((p) => kindOf(p) === 'done');
  const meet = now.pairs.filter((p) => p.via.length || p.direct).length, known = now.pairs.filter((p) => p.meet && (p.via.length || p.direct)).length, bad = now.pairs.filter((p) => p.meet?.how === 'bad').length;
  return (
    <div className="scroll"><div className="column wide togetherview">
      <Duo key={cur.id} map={map} pair={cur} sessions={sessions} looks={looks} onOpen={onOpen} onStarted={onStarted} />
      <div className="tg-below">
        <section>
          <h2>All that meet</h2>
          <p className="soft">{meet} {meet === 1 ? 'pair meets' : 'pairs meet'}, and {known === 1 ? 'one has' : `${known || 'none'} have`} an answer.{bad > 0 && ` In ${bad === 1 ? 'one' : bad} of them, they get in each other’s way.`} Most pairs never need one.</p>
          <Square now={now} cur={cur} onPick={pick} />
          <AnyTwo rules={now.rules} cur={cur} onPick={pick} />
        </section>
        <section>
          <h2>Worth a thought<small>{list.length}</small></h2>
          {(all ? list : list.slice(0, LIST)).map((p) => <Line key={p.id} p={p} on={p.id === cur.id} onPick={pick} />)}
          {!list.length && <p className="soft">{q ? 'Nothing here has that name.' : 'Every pair that meets has an answer.'}</p>}
          {!all && list.length > LIST && <button className="link" onClick={() => setAll(true)}>{list.length - LIST} more</button>}
          {done.length > 0 && <><h2>Answered<small>{done.length}</small></h2>{done.map((p) => <Line key={p.id} p={p} on={p.id === cur.id} onPick={pick} />)}</>}
          {now.left.length > 0 && <><h2>Left over</h2>{now.left.map(({ holder, meet: m }) => <div key={`${holder.key} ${m.with}`} className="tg-left"><p><strong>{holder.name}</strong> and a part that is gone, “{m.with.replaceAll('_', ' ')}”<span className="soft">{m.says}</span></p><button className="button small quiet" onClick={() => void map.edit(holder.key, { meet: m.with, to: null, was: m.at }, 'The answer is gone.')}>Take it away</button></div>)}</>}
        </section>
      </div>
    </div></div>
  );
}

function Line({ p, on, onPick }: { p: Pair; on: boolean; onPick: (id: string) => void }) {
  const tone = toneOf(p);
  return <button className="tg-line" aria-pressed={on} onClick={() => onPick(p.id)}><i className={`m-${tone}`} /><span><strong>{p.a.name} with {p.b.name}</strong><span className="soft">{tone === 'old' ? `${names(p.old)} was opened again after this was written.` : p.meet ? p.meet.says || HOW_NAMES[p.meet.how as 'good'] : p.via.length ? `Meet in ${names(p.via)}` : 'One of them uses the other'}</span></span></button>;
}

/** The two that are picked, with the answer. */
function Duo({ map, pair: p, sessions, looks, onOpen, onStarted }: Omit<Props, 'find'> & { pair: Pair }) {
  const box = useRef<HTMLDivElement>(null), how = p.meet?.how ?? 'said', says = p.meet?.says ?? '';
  // pressing a button while they still type keeps both in one go
  const choose = (h: How) => void answer(map, p, how === h ? 'said' : h, box.current?.querySelector('textarea')?.value.trim() ?? says);
  const face = (x: Piece) => <button className="tg-face" title={`Open the page of ${x.name}`} onClick={() => onOpen(x.key)}><PartFace p={x} mine={workOn(x.key, map.kept, sessions).mine} look={looks[x.key]} /><strong>{x.name}</strong></button>;
  const again = p.old.length ? `${names(p.old)} ${p.old.length > 1 ? 'were' : 'was'} opened again after this was written.` : p.moved.length ? `The code of ${names(p.moved)} changed after this was written.` : '';
  return (
    <section className="tg-duo" aria-label={`${p.a.name} and ${p.b.name}`}>
      {face(p.a)}{face(p.b)}
      <div className="tg-says" ref={box}>
        <Words className="tg-line-of" text={says} most={300} label="What happens when they meet" empty={`What happens when ${p.a.name} meets ${p.b.name}?`} onKeep={(t) => answer(map, p, how, t)} />
        {again && <div className="pm-again"><p className="amber">{again} Is it still so?</p><button className="button small" onClick={() => void answer(map, p, how, says)}>It is still so</button></div>}
        <div className="tg-hows" role="group" aria-label="What they do to each other" onMouseDown={(e) => e.preventDefault()}>{HOWS.map((h) => <button key={h} aria-pressed={how === h} onClick={() => choose(h)}><i className={`m-${h}`} />{HOW_NAMES[h]}</button>)}</div>
        <div className="tg-where"><p className="soft">{p.via.length ? 'They meet in' : p.direct ? 'One of them uses the other. No other part uses both.' : 'Nothing uses both yet.'}</p>{p.via.length > 0 && <div className="pm-chips">{p.via.slice(0, 6).map((v) => <Chip key={v.key} p={v} onOpen={onOpen} />)}{p.via.length > 6 && <span className="dim">and {p.via.length - 6} more</span>}</div>}</div>
        <Try map={map} p={p} how={how} onStarted={onStarted} />
      </div>
    </section>
  );
}

/** An agent tries it only when somebody asks. What it saw is for the person to weigh, so it writes no answer itself. */
function Try({ map, p, how, onStarted }: { map: PartMapNow; p: Pair; how: How; onStarted: (session: string) => void }) {
  const [busy, setBusy] = useState(false), [why, setWhy] = useState(''), says = p.meet?.says;
  const files = [p.a, p.b].map((x) => `${x.kind === 'character' ? 'characters' : 'world'}/${x.key}.md`);
  const start = async () => {
    setBusy(true); setWhy('');
    const mend = how === 'bad' && says, title = mend ? `Repair ${p.a.name} with ${p.b.name}` : `Try ${p.a.name} with ${p.b.name}`;
    const text = [
      mend ? `“${p.a.name}” and “${p.b.name}” get in each other’s way: ${says} Find out why, and show me how it can be repaired.` : `Find out what really happens in this ${map.game ? 'game' : 'app'} when “${p.a.name}” and “${p.b.name}” meet.${p.via.length ? ` That is in ${names(p.via)}.` : ''}${says ? ` I expect this: ${says}` : ''}`,
      `Their pages are ${files.join(' and ')}. Read those first.`,
      `Where the project can be run by a script, let a script do it, and read what comes out. Tell me what you really saw, and say it when you only read the code. ${mend ? '' : 'Change nothing. '}Leave “Together” on those pages as it is, because I write that answer myself.`,
    ].join('\n\n');
    try { onStarted(await cairvio.begin({ project: map.project!, title, text })); } catch (e) { setWhy(said(e)); setBusy(false); }
  };
  return <><button className="button small" disabled={busy} onClick={() => void start()}>{busy && <span className="spin" />}{how === 'bad' && says ? 'Let an agent repair it' : 'Let an agent try it'}</button>{why && <p className="red" role="alert">{why}</p>}</>;
}

/** Every rule beside every other one. Left of a name stand the pairs with what comes before it, and below it those with what comes after. */
function Square({ now, cur, onPick }: { now: Pairs; cur: Pair; onPick: (id: string) => void }) {
  const rules = busiest(now, SQUARE), of = new Map(now.pairs.map((p) => [p.id, p])), used = new Set(now.pairs.map(toneOf));
  return (
    <>
      <div className="tg-square" role="group" aria-label="All pairs" style={{ gridTemplateColumns: `repeat(${rules.length - 1}, minmax(0, 34px)) minmax(110px, 1fr)` }}>
        {rules.map((r, i) => [...rules.slice(0, i).map((c) => {
          const id = pairId(r.key, c.key), p = of.get(id), tone = p ? toneOf(p) : '';
          return <button key={id} className={`m-${tone}`} aria-pressed={id === cur.id} title={`${c.name} with ${r.name}`} aria-label={`${c.name} with ${r.name}: ${LABEL[tone]}`} onClick={() => onPick(id)} />;
        }), <span key={r.key} className={`tg-name ${r.key === cur.a.key || r.key === cur.b.key ? 'on' : ''}`} style={{ gridColumn: `${i + 1} / -1` }}>{r.name}</span>])}
      </div>
      <p className="tg-key">{KEY.filter(([k]) => used.has(k)).map(([k, n]) => <span key={k}><i className={`m-${k}`} />{n}</span>)}</p>
      {now.rules.length > SQUARE && <p className="dim">These are the {SQUARE} that meet others most, out of {now.rules.length}.</p>}
    </>
  );
}

/** For two that the square doesn't show, or that nothing brings together yet. */
function AnyTwo({ rules, cur, onPick }: { rules: Piece[]; cur: Pair; onPick: (id: string) => void }) {
  if (rules.length <= SQUARE) return null;
  const choose = (at: Piece, other: Piece, label: string) => <select aria-label={label} value={at.key} onChange={(e) => onPick(pairId(e.target.value, other.key))}>{rules.filter((r) => r.key !== other.key).map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>;
  return <p className="tg-any soft">Any two: {choose(cur.a, cur.b, 'The first part')} and {choose(cur.b, cur.a, 'The second part')}</p>;
}
