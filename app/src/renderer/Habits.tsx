import { useEffect, useState } from 'react';
import type { HabitChoice, HabitIdea, HabitRule, HabitsNow, Said } from '../shared/types';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { said } from './Notes';
import { Toggle } from './settings/rows';
import './wanted.css';
import './habits.css';

const { cairvio } = window;
const date = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });

function useHabits() {
  const [now, setNow] = useState<HabitsNow>();
  useEffect(() => {
    let here = true;
    const read = () => void cairvio.habits.list().then((n) => { if (here) setNow(n); }, () => undefined);
    read();
    const off = cairvio.habits.onChange(read);
    return () => { here = false; off(); };
  }, []);
  return now;
}

/** The moments it was said, in the person's own words. */
const Moments = ({ all }: { all: Said[] }) => <ol className="moments">{all.map((s) => <li key={`${s.session} ${s.text}`}><span className="dim">{date(s.at)}</span><span>“{s.text}”<small className="dim">{s.title}</small></span></li>)}</ol>;

/** What they said three times, as a rule. `project`: only what came from there; `session`: only what came from that work. After the yes it stays to say so. */
export function useHabit(project: string, session?: string) {
  const now = useHabits(), open = now?.on ? now.open : undefined;
  const [kept, setKept] = useState<HabitIdea | null>(null);
  useEffect(() => setKept(null), [project, session]);
  return { idea: open?.project === project && (!session || open.session === session) ? open : undefined, kept, setKept };
}

/** One line, folded. */
export function HabitCard({ project, session }: { project: string; session?: string }) {
  return <HabitLine of={useHabit(project, session)} as={session ? 'li' : 'section'} />;
}
export function HabitLine({ of: { idea, kept, setKept }, as: Box, first }: { of: ReturnType<typeof useHabit>; as: 'li' | 'section'; first?: boolean }) {
  if (kept && !idea) return <Box className="report wanted habit"><div className="stored"><span className="green"><Icon name="ok" size={14} />Remembered<span className="soft">“{kept.rule}” You find it under “How it goes”, “What it learned”.</span></span></div></Box>;
  if (!idea) return null;
  return <Box className="report wanted habit"><Idea key={idea.id} idea={idea} {...(first ? { open: true } : {})} onKept={() => setKept(idea)} /></Box>;
}

function Idea({ idea, open: first = false, onKept }: { idea: HabitIdea; open?: boolean; onKept?: () => void }) {
  const [open, setOpen] = useState(first);
  const [all, setAll] = useState(idea.all);
  const [why, setWhy] = useState('');
  const choose = (choice: HabitChoice) => { setWhy(''); cairvio.habits.choose(idea.id, choice, all).then(() => { if (choice === 'yes') onKept?.(); }).catch((e) => setWhy(said(e))); };
  return (
    <>
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">You said this more than once</span><span className="soft cut">{idea.rule}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <div className="idea">
        <Moments all={idea.said} />
        <div><small className="dim">Your agents would stick to this from now on</small><strong>{idea.rule}</strong></div>
        {why && <p className="red" role="alert">{why}</p>}
        <span className="keep-or"><Menu label="Where it counts" className="quiet" value={all ? 'all' : 'here'} onPick={(v) => setAll(v === 'all')} items={[{ value: 'here', label: 'In this project' }, { value: 'all', label: 'In all my projects' }]} /><button className="button small" title="It isn’t brought up again" onClick={() => choose('never')}>Never this</button><button className="button small" title="It can come back after two weeks" onClick={() => choose('later')}>Not now</button><button className="button small main" onClick={() => choose('yes')}>Remember it</button></span>
      </div>}
    </>
  );
}

/** Everything it noticed and remembered, to switch off or throw away. */
export function Noticed({ project }: { project: string }) {
  const now = useHabits();
  const [why, setWhy] = useState('');
  const act = (run: Promise<unknown>) => { setWhy(''); run.catch((e) => setWhy(said(e))); };
  if (!now) return null;
  const here = now.rules.filter((r) => r.all || r.project === project);
  return (
    <section className="noticed">
      <h2>What Cairvio noticed</h2>
      <div className="notices"><Toggle label="Notice what I say again and again" on={now.on} onChange={(on) => act(cairvio.habits.on(on))} /><span>Notice what I say again and again</span><small className="dim">Your corrections are counted on this computer. Claude reads a few of them only when something seems to come back for the third time. Off throws away what was counted; your rules stay.</small></div>
      {now.on && now.open?.project === project && <div className="report wanted habit"><Idea key={now.open.id} idea={now.open} open /></div>}
      {here.length > 0 ? <ul className="liked">{here.map((r) => <Rule key={r.id} r={r} act={act} />)}</ul> : now.on && !now.open && <p className="soft">Nothing yet. When you correct the same thing in three sessions, you can make it a rule here.</p>}
      {now.never.length > 0 && <details><summary>What you don’t want as a rule</summary><ul className="liked">{now.never.map((r) => <li key={r}><div className="grow">{r}</div><button className="tool" title="It may be offered again" aria-label={`May be offered again: ${r}`} onClick={() => act(cairvio.habits.again(r))}><Icon name="close" size={13} /></button></li>)}</ul></details>}
      {why && <p className="notice" role="alert">{why}</p>}
    </section>
  );
}

function Rule({ r, act }: { r: HabitRule; act: (run: Promise<unknown>) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={r.on ? '' : 'off'}><Toggle label={r.rule} on={r.on} onChange={(on) => act(cairvio.habits.rule(r.id, on))} />
      <div className="grow"><button className="words" aria-expanded={open} title="When you said it" onClick={() => setOpen(!open)}>{r.rule}</button>{open && <Moments all={r.said} />}</div>
      <span className="tag">{r.all ? 'All projects' : 'This project'}</span><span className="dim">{date(r.at)}</span>
      <button className="tool" title="Throw it away" aria-label={`Throw away: ${r.rule}`} onClick={() => act(cairvio.habits.drop(r.id))}><Icon name="close" size={13} /></button></li>
  );
}
