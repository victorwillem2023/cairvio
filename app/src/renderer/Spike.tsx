import { useEffect, useRef, useState } from 'react';
import type { Card, Picture, Project, SessionView, Spike, SpikeNote, SpikeRow } from '../shared/types';
import { Composer } from './Composer';
import { Icon, type IconName } from './Icon';
import { Shot } from './Reports';

const { cairvio } = window;
const saidBy = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });

/** Asks the one question a try-out of a card has to answer. */
export function TryCard({ project, card, onOpen, onClose }: { project: string; card: Card; onOpen: (id: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog className="trycard" ref={box} aria-label="Try it first" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2><Icon name="light" />Try it first</h2>
      <p className="soft">{card.title}</p>
      <Composer placeholder="What do you want to find out?" onSend={(text) => void cairvio.spikes.begin(project, text, card).then((id) => { onClose(); onOpen(id); })} />
    </dialog>
  );
}

const STEPS = ['Question', 'Try', 'Learned', 'Decide'];
/** How many of the steps are behind it: a folder to try in, something to try, the note, and the choice. */
function reached(view: SessionView, spike: Spike): number {
  if (spike.end) return 4;
  if (spike.note) return 3;
  if (view.app?.turn || (view.state !== 'working' && view.items.some((it) => it.kind === 'pictures'))) return 2;
  return view.app ? 1 : 0;
}

/** The question on top, with how far the answer is. */
export function SpikeTop({ view, spike }: { view: SessionView; spike: Spike }) {
  const at = reached(view, spike);
  return (
    <div className="trying">
      <strong>{spike.question}</strong>
      <ol className="rail" aria-label="Steps of this try-out">
        {STEPS.map((name, i) => <li key={name} className={i < at ? 'done' : i === at ? 'now' : 'later'} aria-current={i === at ? 'step' : undefined}><span>{i < at ? <Icon name="ok" size={13} /> : i + 1}</span>{name}</li>)}
      </ol>
    </div>
  );
}

const ADVICE = { build: ['green', 'Build it'], change: ['amber', 'Change the idea'], drop: ['amber', 'Better not'] } as const;
const loose = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The ways that were tried, each with its picture and its numbers. Bars in one row share one measure. */
function Ways({ note, session, pictures }: { note: SpikeNote; session: string; pictures: Picture[] }) {
  const of = (way: string) => pictures.findLast((p) => { const [a, b] = [loose(p.name), loose(way)]; return a === b || a.includes(b) || b.includes(a); });
  return (
    <ul className="ways">{note.ways.map((w, i) => {
      const shot = of(w.name);
      return (
        <li key={w.name} className={w.picked ? 'picked' : ''}>
          {shot && <Shot session={session} picture={shot} />}
          <h4>{w.name}{w.picked && <span className="green"><Icon name="ok" size={15} /></span>}</h4>
          <dl>{note.rows.map((r) => { const c = r.cells[i]!; return <div key={r.label}><dt>{r.label}</dt><dd>{c.says}</dd>{c.part !== undefined && <i aria-hidden="true"><b style={{ width: `${Math.max(c.part * 100, 2)}%` }} /></i>}</div>; })}</dl>
        </li>
      );
    })}</ul>
  );
}

/** What the try-out taught, and the choice that ends it. */
export function LearnedCard({ view, spike, onSession }: { view: SessionView; spike: Spike; onSession: (id: string) => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const { note, end } = spike;
  if (!note) return null;
  const pictures = view.items.flatMap((it) => (it.kind === 'pictures' ? it.pictures : []));
  const last = note.ways.length ? undefined : pictures.at(-1);
  const run = async (what: () => Promise<string | null | void>) => {
    setBusy(true); setWhy('');
    try { setWhy((await what()) || ''); } catch (e) { setWhy(saidBy(e)); }
    setBusy(false); setSure(false);
  };
  const working = busy || view.state === 'working';
  const build = <button className={`button ${note.advice === 'drop' || note.advice === 'change' ? '' : 'main'}`} disabled={working} onClick={() => run(async () => onSession(await cairvio.spikes.build(view.id)))}>Build it</button>;
  return (
    <li className={`report taught ${end ? '' : note.advice === 'build' ? 'approved' : 'open'}`}>
      <div className="head"><span className="name">What we learned</span>{note.advice && !end && <span className={`${ADVICE[note.advice][0]} mark`}>{ADVICE[note.advice][1]}</span>}</div>
      <div className="body">
        {note.answer && <p className="answer">{note.answer}</p>}
        {note.ways.length > 0 && <Ways note={note} session={view.id} pictures={pictures} />}
        {last && <div className="lone"><Shot session={view.id} picture={last} /></div>}
        {(note.size || note.covers.length > 0) && !end && (
          <div className="cost"><h4>To build it{note.size && <span className="tag">{note.size[0]!.toUpperCase() + note.size.slice(1)}</span>}</h4><ul>{note.covers.map((c) => <li key={c}>{c}</li>)}</ul></div>
        )}
      </div>
      {why && <p className="red why">{why}</p>}
      {sure ? (
        <div className="sure">
          <dl><div><dt className="red">Goes, for good</dt><dd><Icon name="close" size={15} />The try-out code</dd></div><div><dt className="green">Stays</dt><dd><Icon name="docs" size={15} />What we learned</dd></div></dl>
          <div className="choices"><button className="button" disabled={busy} onClick={() => setSure(false)}>Not yet</button><button className="button main" disabled={working} onClick={() => run(() => cairvio.spikes.drop(view.id))}>{busy ? 'Throwing it away' : 'Yes, throw it away'}</button></div>
        </div>
      ) : (
        <div className="ends">
          {!end && <><button className={`button ${note.advice === 'drop' ? 'main' : ''}`} disabled={working} onClick={() => setSure(true)}>Throw it away</button>{build}</>}
          {end === 'dropped' && <span className="soft">You threw it away. What it taught stays in your docs.</span>}
          {end === 'gone' && <span className="soft">Its code is gone. What it taught stays in your docs.</span>}
          {end === 'built' && <>
            <span className="soft">This is being built for real.</span>
            {spike.folder && <button className="button quiet" disabled={working} onClick={() => setSure(true)}>Clear the try-out code</button>}
            {spike.into && <button className="button" onClick={() => onSession(spike.into!)}>Open it</button>}
          </>}
        </div>
      )}
    </li>
  );
}

const STATE: Record<SpikeRow['state'], [name: string, tone: string, icon: IconName]> = {
  trying: ['Trying it', 'blue', 'light'], decide: ['You decide', 'amber', 'alert'], building: ['Being built', 'blue', 'run'], built: ['Built', 'green', 'ok'], build: ['Worth building', 'green', 'ok'], change: ['Idea changed', 'soft', 'change'], drop: ['Not built', 'dim', 'close'], known: ['Written down', 'dim', 'docs'],
};
function useTried(project: string) {
  const [all, setAll] = useState<SpikeRow[] | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.spikes.list(project).then((l) => { if (here) setAll(l); }, () => { if (here) setAll([]); });
    return () => { here = false; };
  }, [project]);
  return all;
}

interface Going { onSession: (id: string) => void; onPage: (path: string) => void }
const Tried = ({ rows, onSession, onPage }: { rows: SpikeRow[] } & Going) => (
  <ul className="tried">{rows.map((r) => {
    const [name, tone, icon] = STATE[r.state];
    return (
      <li key={r.topic}><button className="card" onClick={() => (r.session ? onSession(r.session) : onPage(r.page!))}>
        <span className={`${tone} mark`}><Icon name={icon} size={15} />{name}<span className="dim">{day(r.at)}</span></span>
        <strong>{r.question}</strong>
        {r.answer && <span className="soft">{r.answer}</span>}
      </button></li>
    );
  })}</ul>
);

/** Every idea that was tried in this project, with its answer. */
export function TriedIdeas({ project, onBack, ...go }: { project: Project; onBack: () => void } & Going) {
  const all = useTried(project.path);
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Ideas you tried</h1></header>
      <div className="scroll"><div className="column wide">
        {all?.length === 0 && <p className="soft">Not sure an idea works? Choose “Try it out first” beside the box on What’s next. The answers stay here.</p>}
        {all && all.length > 0 && <Tried rows={all} {...go} />}
      </div></div>
    </main>
  );
}

/** The same on a page that shows more: only the latest ones, and nothing when there are none. */
export function IdeasShelf({ project, onAll, ...go }: { project: string; onAll?: () => void } & Going) {
  const all = useTried(project);
  if (!all?.length) return null;
  return <section className="shelf made"><h2>Ideas you tried{onAll && all.length > 3 && <button className="link" onClick={onAll}>Show all {all.length}</button>}</h2><Tried rows={all.slice(0, 3)} {...go} /></section>;
}
