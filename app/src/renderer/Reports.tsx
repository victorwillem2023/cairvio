import { seenAs } from '../shared/seen-as';
import { useEffect, useState, type ReactNode } from 'react';
import type { Agent, ChangedFile, Changes, Check, Item, Picture, Reviewer, ReviewRound, SessionView } from '../shared/types';
import { NAMES } from '../shared/agents';
import { agentSaid, kitSaid } from '../shared/plain';
import { solveOf } from '../shared/flow';
import { tipOf } from '../shared/tips';
import { NO_OTHERS } from '../shared/starting';
import { UNFINISHED } from '../engine/report';
import { Also } from './Also';
import { Draw, useDrawing } from './Concepts';
import { Diff } from './Diff';
import { Moving } from './Moving';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { ReviewPlan } from './PlanFirst';
import { Swap } from './Swap';

const { cairvio } = window;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** `view`: the session, on the plan that counts now. */
export function Plan({ item, view }: { item: Extract<Item, { kind: 'plan' }>; view?: SessionView | undefined }) {
  const [changing, setChanging] = useState(false);
  const [opened, setOpened] = useState<boolean | null>(null);
  // one the agent asked for goes first, as long as there is something to pick or there will be
  const agents = view?.concepts?.by && !view.concepts.picked ? view.concepts.drawing : undefined;
  const drawing = useDrawing(view?.project ?? '', agents), toPick = Boolean(drawing && (drawing.state === 'drawing' || drawing.rounds.some((r) => r.versions.length)));
  // once it is built, what you get stands on top and the plan only takes room
  const done = item.state === 'approved' && Boolean(view?.stages.includes('check'));
  // it stays open while the person writes in it, and always as long as the work isn't checked
  const all = !done || (opened ?? changing);
  if (item.state === 'older') {
    return <li className="report"><details><summary className="head"><span className="name dim">An earlier plan</span><Icon name="down" size={14} /></summary><div className="body"><Markdown text={agentSaid(item.text)} /></div></details></li>;
  }
  return (
    <li className={`report plancard ${item.state}`}>
      <button className="head" aria-expanded={all} disabled={!done} onClick={() => setOpened(!all)}><span className="name">The plan</span>{item.state === 'approved' ? <span className="green mark"><Icon name="ok" size={14} />You said yes</span> : <span className="amber mark">Waits for you</span>}{done && <span className={all ? 'flip' : ''}><Icon name="down" size={14} /></span>}</button>
      {all && <><div className="body"><Markdown text={agentSaid(item.text)} /></div>
      {view?.swaps && <ul className="swapped">{view.swaps.map((s) => <li key={s.point}><span className="tag">You changed this</span><s className="dim">{s.point}</s><Icon name="right" size={14} /><strong>{s.to}</strong></li>)}</ul>}
      {view && item.state === 'open' && view.state !== 'working' && !view.spike && <ReviewPlan key={item.id} session={view.id} plan={item.text} />}
      {view && item.state === 'open' && !toPick && view.concepts?.plan !== item.text && view.state !== 'working' && !view.items.some((it) => it.kind === 'you' && it.text.includes(NO_OTHERS)) && <Draw session={view.id} />}
      {view && item.state === 'approved' && !view.stages.includes('commit') && (changing ? <Swap session={view.id} plan={item.text} swaps={view.swaps ?? []} onClose={() => setChanging(false)} />
        : <div className="under"><button className="button" onClick={() => setChanging(true)}><Icon name="change" />Change something in it</button><span className="soft">Also while it builds.</span></div>)}</>}
    </li>
  );
}

/** Pictures further back in the talk: one line, until it is pressed. */
export function Earlier({ name, count, children }: { name: string; count: number; children: ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <li className="report">
      <button className="head" aria-expanded={all} onClick={() => setAll(!all)}><span className="name">{name}</span><span className="soft">{many(count, 'picture')}</span><span className={all ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {all && <ol className="inner">{children}</ol>}
    </li>
  );
}

const KIND = { new: 'New', changed: 'Changed', gone: 'Removed' } as const;

export function ChangesCard({ session, changes }: { session: string; changes: Changes }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const files = changes.areas.flatMap((a) => a.files);
  const extra = files.filter((f) => f.unplanned).length;
  const most = Math.max(...files.map((f) => f.added + f.removed), 1);
  return (
    <li className="report changedcard">
      <button className="head" aria-expanded={all} onClick={() => setAll(!all)}><span className="name">What changed</span>{extra > 0 && <span className="amber mark"><Icon name="alert" size={14} />{extra} not in the plan</span>}<span className="soft">{many(files.length, 'file')}</span><span className={all ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {all && changes.map.length > 1 && (
        <ul className="map" aria-label="Parts of your app">
          {changes.map.map((p) => <li key={p.name} className={p.touched ? 'lit' : ''}>{p.name}{p.touched && <span className="unseen"> (changed)</span>}</li>)}
        </ul>
      )}
      {all && <><div className="areas">
        {changes.areas.map((a) => (
          <section key={a.path}>
            <h3>{a.name}</h3>
            {a.files.map((f) => <FileRow key={f.path} file={f} most={most} open={open === f.path} onToggle={() => setOpen(open === f.path ? null : f.path)} session={session} tree={changes.tree} />)}
          </section>
        ))}
      </div>
      <Moving key={changes.tree} session={session} tree={changes.tree} />
      <Also session={session} tree={changes.tree} /></>}
    </li>
  );
}

/** "14:30", with the day in front when that isn't today. */
const opens = (at: number) => new Date(at).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', ...(new Date(at).toDateString() === new Date().toDateString() ? {} : { weekday: 'long' }) });
/** Has the reviewer look for mistakes in the change. */
export const AskOther = ({ session, other: { agent, model, full } }: { session: string; other: Reviewer }) => (
  <div className="under"><button className="button" onClick={() => void cairvio.second(session)}><Icon name="search" />Let {NAMES[agent].short} check it</button><span className="soft">{full && `Your ${NAMES[full.agent].short} plan is used up until ${opens(full.until)}. `}{full?.agent !== agent && `Fresh eyes${model ? ` with ${model}` : ''}, a few minutes of your ${NAMES[agent].short} plan.`}</span></div>
);

function FileRow({ file, most, open, onToggle, session, tree }: { file: ChangedFile; most: number; open: boolean; onToggle: () => void; session: string; tree: string }) {
  const width = (n: number) => (n ? `${Math.max(3, Math.round((n / most) * 90))}px` : '0');
  return (
    <div className="file">
      <button aria-expanded={open} onClick={onToggle} title={file.path}>
        <span className={`tag ${file.kind}`}>{KIND[file.kind]}</span>
        <span className="name">{file.name}</span>
        {file.unplanned && <span className="amber">Not in the plan</span>}
        <span className="size" role="img" aria-label={`${file.added} lines in, ${file.removed} lines out`}><i className="in" style={{ width: width(file.added) }} /><i className="out" style={{ width: width(file.removed) }} /></span>
        <span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span>
      </button>
      {open && <Patch session={session} tree={tree} path={file.path} />}
    </div>
  );
}

function Patch({ session, tree, path }: { session: string; tree: string; path: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    void cairvio.patch(session, tree, path).catch(() => '').then((t) => { if (here) setText(t); });
    return () => { here = false; };
  }, [session, tree, path]);
  if (text === null) return null;
  return <><p className="path">{path}</p>{text ? <Diff patch={text} /> : <p className="path">There are no lines to show for this file.</p>}</>;
}

export function Checks({ checks, tries, view }: { checks: Check[]; tries: number; /** Only for the newest run: what it warned about can be solved. */ view?: SessionView }) {
  const [all, setAll] = useState(false);
  const bad = checks.filter((c) => c.state === 'failed');
  const good = checks.filter((c) => seenAs(c) === 'ok').length;
  const tips = checks.filter((c) => seenAs(c) === 'advice').length;
  return (
    <li className={`report ${bad.length ? 'bad' : ''}`}>
      <button className="head" aria-expanded={all} onClick={() => setAll(!all)}>
        <span className="name">{!bad.length ? 'Checks passed' : bad.some((c) => c.name !== UNFINISHED) ? 'A check failed' : 'Checks not finished'}</span>
        {tries > 1 && <span className="soft">{bad.length ? `try ${tries}` : `on try ${tries}`}</span>}
        {tips > 0 && !all && <span className="soft">{many(tips, 'tip')}</span>}
        <span className="dots" role="img" aria-label={`${good} of ${checks.length} fine`}>{checks.map((c) => <i key={c.name} className={DOT[seenAs(c)]} />)}</span>
        <span className={all ? 'flip' : ''}><Icon name="down" size={14} /></span>
      </button>
      {bad.length > 0 && !all && <div className="lines">{bad.map((c) => <CheckLine key={c.name} check={c} />)}</div>}
      {all && <div className="lines">{[...checks].sort((a, b) => ORDER.indexOf(seenAs(a)) - ORDER.indexOf(seenAs(b))).map((c) => <CheckLine key={c.name} check={c} view={view} />)}</div>}
    </li>
  );
}

const SAYS = { ok: 'Fine', failed: 'Failed', advice: 'Tip', old: 'Not in this change', part: 'Not all checked', unread: 'Not checked', skipped: 'Didn’t run', off: 'Switched off' } as const;
const TONE = { ok: 'green', failed: 'red', advice: 'amber', old: 'dim', part: 'amber', unread: 'dim', skipped: 'dim', off: 'dim' } as const;
/** One that wasn't looked at has no colour of its own. */
const DOT = { ok: 'ok', failed: 'failed', advice: 'advice', old: 'old', part: 'off', unread: 'off', skipped: 'off', off: 'off' } as const;
/** What asks for an eye stands on top. */
const ORDER = ['failed', 'advice', 'part', 'old', 'unread', 'ok', 'skipped', 'off'];

/** What a check that stops nothing found: why it matters, and what solves it. What the check printed itself waits behind a press. */
export function TipText({ check, titled, onSolve }: { check: Check; titled?: boolean; onSolve?: (() => void) | undefined }) {
  const { say, why, solve, old } = tipOf(check);
  return (
    <div className="tiptext">
      {titled && <strong>{say}</strong>}
      <p>{why} {solve}.{old && ' It names no file of this change.'}</p>
      {onSolve && <button className="button" onClick={onSolve}>Solve it</button>}
      {check.note && <details><summary>Details for the agent</summary><pre>{kitSaid(check.note)}</pre></details>}
    </div>
  );
}

function CheckLine({ check, view }: { check: Check; view?: SessionView | undefined }) {
  const state = seenAs(check), tip = check.state === 'advice', act = tip && view ? solveOf(view, check) : null;
  const row = <><span className="name">{tip ? tipOf(check).say : check.label}</span><span className={TONE[state]}>{SAYS[state]}</span></>;
  if (tip) return <details className="line"><summary>{row}<Icon name="down" size={14} /></summary><TipText check={check} onSolve={act?.do === 'say' ? () => void cairvio.say(view!.id, act.text) : undefined} /></details>;
  return check.note ? <details className="line"><summary>{row}<Icon name="down" size={14} /></summary><pre>{kitSaid(check.note)}</pre></details> : <div className="line">{row}</div>;
}

const RESULT: Record<ReviewRound['result'], string> = { ready: 'Found nothing to stop for', repair: 'Found something to fix', owner: 'Needs your decision', skipped: 'Not needed for this change' };

export function Review({ rounds }: { rounds: ReviewRound[] }) {
  const last = rounds.at(-1)!;
  const found = rounds.reduce((n, r) => n + r.findings.length, 0);
  const [folded, setAll] = useState<boolean | null>(null);
  const all = folded ?? last.result !== 'ready';
  return (
    <li className={`report ${last.result === 'repair' || last.result === 'owner' ? 'bad' : ''}`}>
      <button className="head" aria-expanded={all} disabled={!found} onClick={() => setAll(!all)}><span className="name">Looked over by a fresh agent</span><span className={`mark ${last.result === 'ready' ? 'green' : last.result === 'skipped' ? 'dim' : 'amber'}`}>{last.result === 'ready' && <Icon name="ok" size={14} />}{RESULT[last.result]}</span>{found > 0 && <span className={all ? 'flip' : ''}><Icon name="down" size={14} /></span>}</button>
      {all && found > 0 && (
        <div className="lines">
          {rounds.flatMap((r, i) => r.findings.map((f, n) => {
            const later = rounds.slice(i + 1);
            const fixed = f.action !== 'advice' && later.length > 0 && last.result === 'ready';
            return (
              <details className="line" key={`${i}-${n}`}>
                <summary><span className="name">{f.label}</span><span className={fixed ? 'green' : f.action === 'advice' ? 'dim' : 'amber'}>{fixed ? 'Fixed' : f.action === 'advice' ? 'Advice' : f.action === 'owner' ? 'For you' : 'To fix'}</span><Icon name="down" size={14} /></summary>
                <p>{agentSaid(f.why)}</p><p className="path">{f.where}</p>
              </details>
            );
          }))}
        </div>
      )}
    </li>
  );
}

const SHOWN = 6;

export function Pictures({ session, pictures }: { session: string; pictures: Picture[] }) {
  const [big, setBig] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const pair = pairOf(pictures);
  // tries of the same picture stand behind the newest one
  const stacks = pair ? pair.map((p) => [p]) : stacked(pictures);
  const list = all ? stacks : stacks.slice(-SHOWN);
  const tries = stacks.find((s) => s.some((p) => p.id === big)) ?? [], at = tries.findIndex((p) => p.id === big), open = at >= 0;
  useEffect(() => {
    if (!big) return;
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setBig(null); return; }
      const to = tries[at + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0)];
      if (to) setBig(to.id);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  useEffect(() => { if (!open) return; void window.cairvio.app.cover(true); return () => { void window.cairvio.app.cover(false); }; }, [open]);
  return (
    <li className="report">
      <div className="head"><span className="name">{pair ? 'How it looked, and how it looks now' : many(stacks.length, 'picture')}</span>{list.length < stacks.length && <button className="link" onClick={() => setAll(true)}>Show all {stacks.length}</button>}</div>
      <div className="pictures">{list.map((s) => { const p = s.at(-1)!; return <button key={s[0]!.id} className={s.length > 1 ? 'stack' : undefined} onClick={() => setBig(p.id)}><Shot session={session} picture={p} /><span>{p.name}{s.length > 1 && <span className="dim"> · try {s.length}</span>}</span></button>; })}</div>
      {open && (
        <div className="big" role="dialog" aria-modal="true" aria-label={tries[at]!.name} onClick={() => setBig(null)}>
          <button className="round close" onClick={() => setBig(null)} aria-label="Close the picture" autoFocus><Icon name="close" /></button>
          <Shot session={session} picture={tries[at]!} />
          {tries.length > 1 && <div className="tries" onClick={(e) => e.stopPropagation()}>{tries.map((p, i) => <button key={p.id} className="button small" aria-pressed={i === at} onClick={() => setBig(p.id)}>{i === tries.length - 1 ? 'Newest' : `Try ${i + 1}`}</button>)}</div>}
        </div>
      )}
    </li>
  );
}

/** The pictures by name, each with its tries in the order they were made. The one that changed last stands last. */
function stacked(pictures: Picture[]): Picture[][] {
  const by = new Map<string, Picture[]>();
  for (const p of pictures) { const was = (p.name !== 'Picture' && by.get(p.name)) || []; if (p.name === 'Picture') { by.set(p.id, [p]); continue; } by.delete(p.name); by.set(p.name, [...was, p]); }
  return [...by.values()];
}

/** Two pictures of the same thing, one from before the change and one from after it. */
function pairOf(pictures: Picture[]): [Picture, Picture] | null {
  const at = (word: string) => pictures.findLast((p) => p.name.toLowerCase().startsWith(word));
  const [before, after] = [at('before'), at('after')];
  return before && after && pictures.length === 2 ? [before, after] : null;
}

export function Shot({ session, picture }: { session: string; picture: Picture }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let here = true; void cairvio.picture(session, picture.id).then((s) => { if (here) setSrc(s); }); return () => { here = false; }; }, [session, picture.id]);
  return src ? <img src={src} alt={picture.name} /> : null;
}
