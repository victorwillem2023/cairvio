import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { groupKey, isOld, isOwnGroup, kindName, STEP_NAMES, stepName, VIEW_SAYS, VIEWS, type NewPart, type Thought, type ViewKey } from '../shared/partmap';
import { isBack, PART_STEPS, type Piece } from '../shared/rounds';
import { Icon } from './Icon';
import { said } from './Notes';
import { StepDot } from './PartFace';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
interface ViewProps { map: PartMapNow; find: string; onOpen: (key: string) => void }
const hits = (find: string) => { const q = find.trim().toLowerCase(); return (p: Piece) => !q || p.name.toLowerCase().includes(q); };

/** So many of one group on one stage stand there at once; the rest is one press away. */
const CELL = 6;
/** All parts in a row for each group, from dream to good. Steps of the person's own stand behind. */
export function ByStage({ map, find, onOpen }: ViewProps) {
  const [all, setAll] = useState<string[]>([]), [old, setOld] = useState(false);
  const { pieces, kinds } = map, again = pieces.filter((p) => isOld(pieces, p)).length, here = pieces.filter(hits(find)).filter((p) => !old || isOld(pieces, p));
  const own = here.some((p) => !(PART_STEPS as readonly string[]).includes(p.step ?? '')), steps: string[] = [...PART_STEPS, ...(own ? ['own'] : [])];
  const at = (p: Piece) => ((PART_STEPS as readonly string[]).includes(p.step ?? '') ? p.step! : 'own'), groups = [...new Set([...kinds.map(([k]) => k), ...here.map((p) => p.kind)])].filter((k) => here.some((p) => p.kind === k));
  return (
    <div className="scroll"><div className="column wide">
      {again > 0 && <p className="stage-find"><button className="button small" aria-pressed={old} onClick={() => setOld(!old)}>Look at it again<small>{again}</small></button></p>}
      <div className="stages" style={{ gridTemplateColumns: `minmax(96px, 130px) repeat(${steps.length}, minmax(0, 1fr))` }}>
        <span />{steps.map((s) => <h2 key={s}>{STEP_NAMES[s] ?? 'Something else'}<small>{here.filter((p) => at(p) === s).length}</small></h2>)}
        {groups.map((k) => [<h3 key={k}>{kindName(k, kinds)}</h3>, ...steps.map((s) => {
          const cell = here.filter((p) => p.kind === k && at(p) === s), name = `${k} ${s}`, whole = all.includes(name) || cell.length <= CELL;
          return <div key={name} className="pm-cell">{(whole ? cell : cell.slice(0, CELL - 1)).map((p) => <button key={p.key} className="pm-chip" onClick={() => onOpen(p.key)}><StepDot p={p} /><span>{p.name}{s === 'own' && p.step && <small>{p.step}</small>}{isOld(pieces, p) && <small className="amber">Look at it again</small>}</span></button>)}{!whole && <button className="link" onClick={() => setAll([...all, name])}>{cell.length - CELL + 1} more</button>}</div>;
        })])}
      </div>
      {!here.length && <p className="hollow soft">Nothing has that name.</p>}
    </div></div>
  );
}

const MOST_DAYS = 200;
/** Every time a part moved, the newest first. */
export function AllDays({ map: { pieces }, find, onOpen }: ViewProps) {
  const [again, setAgain] = useState(false);
  const all = useMemo(() => pieces.filter(hits(find)).flatMap((p) => p.rounds.map((r, i) => ({ p, r, i, back: i > 0 && isBack(p.rounds[i - 1]!.step, r.step) }))).filter((x) => !again || x.back).sort((a, b) => b.r.at.localeCompare(a.r.at) || b.i - a.i), [pieces, find, again]);
  const day = (at: string) => new Date(at.slice(0, 10) + 'T12:00').toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <div className="scroll"><div className="column">
      <p className="stage-find"><button className="button small" aria-pressed={again} onClick={() => setAgain(!again)}>Only what was opened again</button></p>
      {all.length ? <ol className="all-days">{all.slice(0, MOST_DAYS).map(({ p, r, back }, i) => { const first = all[i - 1]?.r.at.slice(0, 10) !== r.at.slice(0, 10); return <li key={`${p.key} ${r.at} ${i}`} className={first ? 'first' : ''}>{first && <h2>{day(r.at)}</h2>}<button className="pm-chip" onClick={() => onOpen(p.key)}><StepDot p={{ ...p, step: r.step }} />{p.name}</button><div><strong>{stepName(r.step)}</strong>{back && <small className="amber">Opened again</small>}{r.why && <p className="soft">{r.why}</p>}</div></li>; })}</ol>
        : <p className="hollow soft">Nothing moved to another stage yet.</p>}
      {all.length > MOST_DAYS && <p className="dim">The {MOST_DAYS} newest of {all.length}. The rest stands on the page of each part.</p>}
    </div></div>
  );
}

/** A small drawing of what a view shows. */
const PICTURES: Record<ViewKey, ReactNode> = {
  next: <>{[0, 1, 2].map((i) => <rect key={i} x={16 + i * 58} y="16" width="50" height="26" rx="5" className={i < 2 ? 'at-good' : 'at-try'} />)}{[0, 1, 2, 3].map((i) => <rect key={i} x={16 + i * 43} y="60" width="36" height="14" rx="4" className="at-dream" opacity=".6" />)}</>,
  pairs: <>{[0, 1, 2, 3].map((i) => Array.from({ length: i + 1 }, (_, j) => <rect key={`${i} ${j}`} x={48 + j * 27} y={10 + i * 19} width="23" height="15" rx="3" className={['at-dream', 'at-good at-dream', 'at-dream at-good at-bad', 'at-ask at-dream at-good at-dream'][i]!.split(' ')[j]} />))}</>,
  systems: <>{[0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => <rect key={`${i} ${j}`} x={14 + i * 45} y={12 + j * 18} width="38" height="13" rx="3" className={j || i === 3 ? 'at-dream' : i === 1 ? 'at-try' : 'at-good'} />))}</>,
  journey: <><path d="M12 52h176" />{[[12, 50, 'shape'], [66, 38, 'try'], [108, 78, 'dream']].map(([x, w, c]) => <rect key={x} x={x} y="14" width={w} height="28" rx="4" className={`at-${c}`} />)}{[18, 44, 92, 150].map((x) => <rect key={x} x={x} y="60" width="18" height="9" rx="3" className="at-test" />)}<rect x="66" y="76" width="70" height="9" rx="3" className="at-good" /></>,
  stages: <>{[1, 3, 2, 2, 1].map((n, i) => Array.from({ length: n }, (_, j) => <rect key={`${i} ${j}`} x={14 + i * 35} y={16 + j * 22} width="28" height="15" rx="3" className={`at-${PART_STEPS[i]}`} />))}</>,
  days: <><path d="M30 12v68" />{[16, 40, 64].map((y, i) => <g key={y}><circle cx="30" cy={y + 4} r="5" className="at-test" /><rect x="46" y={y} width={[110, 80, 126][i]} height="9" rx="3" className="at-dream" /></g>)}</>,
};
/** What can stand beside the map. Turning one off hides it, and nothing else. */
export function Views({ on, onTurn, onClose, onPlugins, children }: { children?: ReactNode; on: ViewKey[]; onTurn: (view: ViewKey, on: boolean) => void; onClose: () => void; onPlugins: () => void }) {
  return (
    <section className="viewsheet" aria-label="Add a view" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header><div><h2>Add a view</h2><p className="soft">Another way to look at the same parts. Turning one off only hides it.</p></div><button className="tool" autoFocus aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
      <ul>{VIEWS.map((v) => <li key={v}><svg viewBox="0 0 200 92" aria-hidden="true">{PICTURES[v]}</svg><div><h3>{VIEW_SAYS[v].name}</h3><p className="soft">{VIEW_SAYS[v].says}</p><button className="button small" aria-label={`${on.includes(v) ? 'Turn off' : 'Turn on'}: ${VIEW_SAYS[v].name}`} onClick={() => onTurn(v, !on.includes(v))}>{on.includes(v) ? 'Turn off' : 'Turn on'}</button></div></li>)}</ul>
      {children}
      <p className="soft">Windows such as Story, Characters and Sounds come with a plugin. <button className="link" onClick={onPlugins}>Look at the plugins</button></p>
    </section>
  );
}

const OWN = ' own';
/** Asks for a name and one sentence. The first part of a project gets the question that begins everything. */
export function NewPart({ map, within, first, onMade, onClose }: { map: PartMapNow; within: string; first?: boolean; onMade: (key: string) => void; onClose?: () => void }) {
  const startKind = map.looked.of.get(within)?.kind ?? map.kinds[0]![0];
  const [part, setPart] = useState<NewPart>({ kind: startKind, name: '', is: '', not: '' }), [group, setGroup] = useState(''), [meets, setMeets] = useState(() => map.kept.groups.find((g) => g.key === startKind)?.meets === true), [busy, setBusy] = useState(false);
  const inside = map.looked.of.get(within), { kinds } = map, set = (by: Partial<NewPart>) => setPart({ ...part, ...by }), kind = kinds.some(([k]) => k === part.kind) || part.kind === OWN ? part.kind : kinds[0]![0];
  const keptGroup = map.kept.groups.find((g) => g.key === kind), custom = kind === OWN || isOwnGroup(kind);
  const pickKind = (k: string) => { set({ kind: k }); setMeets(k !== OWN && map.kept.groups.find((g) => g.key === k)?.meets === true); };
  const make = async (e: FormEvent) => {
    e.preventDefault();
    const own = kind === OWN ? groupKey(group) : '';
    if (!part.name.trim() || busy) return;
    if (kind === OWN && !own) { map.setWhy('Give the group a name with at least one ordinary letter.'); return; }
    if (kind === OWN && !isOwnGroup(own)) { map.setWhy('Choose a name that isn’t already a group.'); return; }
    setBusy(true);
    const made = await map.make({ ...part, kind: own || kind, ...(within ? { within } : {}) });
    if (made && own) await map.keep({ group: { key: own, name: group.trim(), ...(meets ? { meets: true } : {}) } });
    else if (made && isOwnGroup(kind) && meets !== (keptGroup?.meets === true)) await map.keep({ group: { key: kind, name: keptGroup?.name ?? kindName(kind, kinds), ...(meets ? { meets: true } : {}) } });
    setBusy(false);
    if (made) onMade(made.piece.key);
  };
  return (
    <form className={`newpart ${first ? 'first' : ''}`} onSubmit={(e) => void make(e)} onKeyDown={(e) => { if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose(); } }}>
      <header><div><h2>{first ? 'What is the first thing you do in it?' : inside ? `A new part inside “${inside.name}”` : 'A new part'}</h2><p className="soft">{first ? 'One thing is enough. The rest comes when you need it.' : 'It starts as a dream, and touches nothing until you say so.'}</p></div>{onClose && <button type="button" className="tool" aria-label="Close" onClick={onClose}><Icon name="close" /></button>}</header>
      <label>Name<input autoFocus={!first} value={part.name} maxLength={60} placeholder={map.game ? 'Jump over the river' : 'Send an invoice'} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>What it is, in one sentence<input value={part.is} maxLength={300} onChange={(e) => set({ is: e.target.value })} /></label>
      {!first && <>
        <label>What it must not become<input value={part.not} maxLength={300} onChange={(e) => set({ not: e.target.value })} /></label>
        <label>Where it belongs<select value={kind} onChange={(e) => pickKind(e.target.value)}>{kinds.map(([k, n]) => <option key={k} value={k}>{n}</option>)}<option value={OWN}>A group of your own</option></select></label>
        {kind === OWN && <label>Name of the group<input value={group} maxLength={40} autoFocus onChange={(e) => setGroup(e.target.value)} /></label>}
        {custom && <label className="pm-check"><input type="checkbox" checked={meets} onChange={(e) => setMeets(e.target.checked)} /><span>Do these parts affect each other?</span></label>}
      </>}
      <button className="button main-one" disabled={busy || !part.name.trim()}>{first ? 'Begin with this' : 'Make the part'}</button>
    </form>
  );
}

/** Parts that Claude thought of. Each is only a proposal until the person keeps it. */
const thought = new Map<string, Thought[]>();
export function Thoughts({ map, onKept, only }: { map: PartMapNow; onKept: () => void; /** Beside the map: only what was proposed already. */ only?: boolean }) {
  const project = map.project!, [all, setAll] = useState(() => thought.get(project) ?? []), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const put = (l: Thought[]) => { thought.set(project, l); setAll(l); };
  const ask = async () => { setBusy(true); setWhy(''); try { put(await cairvio.map.think(project)); } catch (e) { setWhy(said(e)); } setBusy(false); };
  if (only && !all.length) return null;
  return (
    <section className={`thoughts ${only ? 'proposed' : ''}`}>
      {!all.length ? <><p className="soft">Or let Claude read your project, and name a few parts it is made of. You keep the ones that are right.</p><button className="button" disabled={busy} title="It uses a little of your Claude plan" onClick={() => void ask()}>{busy && <span className="spin" />}{busy ? 'Reading your project' : 'Propose a few parts'}</button></>
        : <><h2>Claude proposes</h2><p className="soft">Nothing is made yet. Keep what is right.</p><ul>{all.map((t) => <li key={t.name}><div><strong>{t.name}</strong><span className="dim">{kindName(t.kind, map.kinds)}</span><p className="soft">{t.is}</p></div><button className="button small quiet" onClick={() => put(all.filter((x) => x !== t))}>No</button><button className="button small" onClick={() => void map.make(t).then((ok) => { if (ok) { put(all.filter((x) => x !== t)); onKept(); } })}>Keep it</button></li>)}</ul></>}
      {why && <p className="red" role="alert">{why}</p>}
    </section>
  );
}
