import { useEffect, useRef, useState } from 'react';
import type { Handy, Project, Risk, Script, ScriptRun, SessionView } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const why = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
export const day = (at: number) => { const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000); return days <= 0 ? 'today' : days === 1 ? 'yesterday' : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }); };
const RISK: Record<Risk, [chip: string, asks: string]> = {
  deletes: ['Deletes things', 'It deletes things.'], publishes: ['Puts things online', 'It puts things online.'], sends: ['Sends things', 'It sends things to another service.'], data: ['Changes data', 'It changes saved data.'], unseen: ['', 'Cairvio can’t see what it does.'],
};
const Risks = ({ risks }: { risks: Risk[] }) => <>{risks.filter((r) => r !== 'unseen').map((r) => <span key={r} className="amber mark"><Icon name="alert" size={13} />{RISK[r][0]}</span>)}</>;

/** What the agent made for this work and can be of use again. */
export function HandyCard({ session, now }: { session: string; now: NonNullable<SessionView['handy']> }) {
  const choose = (list: Handy[], choice: 'keep' | 'no') => void cairvio.scripts.choose(session, list.map((h) => h.id), choice);
  const { list, kept } = now, spills = kept?.some((k) => k.spills);
  const [open, setOpen] = useState(false);
  return (
    <li className="report handy">
      {list.length > 0 && <>
        <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="run" /></span><span className="name">Save for later?</span><span className="soft cut">{list.map((h) => h.name).join(', ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>{open && list.length > 1 && <button className="link" onClick={() => choose(list, 'keep')}>Save all</button>}</div>
        {open && <p className="soft">The agent made {list.length > 1 ? 'these scripts' : 'this script'} for its work here. If you save {list.length > 1 ? 'one' : 'it'}, you find it on this project’s Scripts page and can run it again there.</p>}
        {open && <ul>{list.map((h) => (
          <li key={h.id}>
            <span className="many-times" title={`Used ${h.times} ${h.times === 1 ? 'time' : 'times'} here`} aria-label={`Used ${h.times} ${h.times === 1 ? 'time' : 'times'} here`}><b>{h.times}×</b><i aria-hidden="true">{Array.from({ length: Math.min(h.times, 8) }, (_, i) => <u key={i} style={{ '--i': i } as React.CSSProperties} />)}</i></span>
            <div><strong>{h.name}</strong><p className="soft">{h.does}</p>{(h.fills.length > 0 || h.risks.some((r) => r !== 'unseen')) && <p className="slots">{h.fills.map((f) => <span key={f} className="slot">{f}</span>)}<Risks risks={h.risks} /></p>}</div>
            <span className="keep-or"><button className="button small" onClick={() => choose([h], 'no')}>Not needed</button><button className="button small" onClick={() => choose([h], 'keep')}>Save in this project</button></span>
          </li>
        ))}</ul>}
      </>}
      {kept && <div className={list.length ? 'stored next' : 'stored'}>
        {!kept.length ? <span className="soft"><Icon name="clock" size={14} />What you wanted to save isn’t with this project’s scripts yet.</span> : kept.map((k) => <span key={k.name} className={k.spills ? 'amber' : 'green'}><Icon name={k.spills ? 'alert' : 'ok'} size={14} />{k.name}<span className="soft">{k.spills ? 'still has a key or a folder of your computer in it' : 'is saved with this project’s scripts'}</span></span>)}
        {spills && <button className="button small main" onClick={() => void cairvio.scripts.choose(session, [], 'clear')}>Take it out</button>}
      </div>}
    </li>
  );
}

/** The project's own scripts, each one press away. */
export function Scripts({ project, onBack }: { project: Project; onBack: () => void }) {
  const [all, setAll] = useState<Script[] | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.scripts.list(project.path).then((l) => { if (here) setAll(l); }, () => { if (here) setAll([]); });
    const off = cairvio.scripts.onRun((now) => { if (now.project === project.path) setAll((l) => l?.map((s) => (s.id === now.id ? { ...s, run: now.run, last: now.run.state === 'busy' && s.run?.state !== 'busy' ? { at: Date.now(), by: 'you' } : s.last } as Script : s)) ?? null); });
    return () => { here = false; off(); };
  }, [project.path]);
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Scripts</h1></header>
      <div className="scroll"><div className="column wide">
        {all?.length === 0 && <p className="soft">No scripts yet. When an agent makes one that can be of use again, Cairvio asks if you want to save it here.</p>}
        {all && all.length > 0 && <ul className="report scripts">{all.map((s) => <Row key={s.id} project={project.path} s={s} onChanged={() => void cairvio.scripts.list(project.path).then(setAll, () => undefined)} />)}</ul>}
      </div></div>
    </main>
  );
}

function Row({ project, s, onChanged }: { project: string; s: Script; onChanged: () => void }) {
  const [open, setOpen] = useState(s.run?.state === 'busy');
  const [typed, setTyped] = useState('');
  const [no, setNo] = useState('');
  const busy = s.run?.state === 'busy', asks = open && !busy && (s.takes || s.risks.length > 0);
  const run = () => { setNo(''); setOpen(true); cairvio.scripts.run(project, s.id, typed, s.risks).catch((e) => { setNo(why(e)); onChanged(); }); };
  return (
    <li>
      <div className="script">
        <div><strong>{s.name}</strong>{s.says && <p className="soft">{s.says}</p>}</div>
        <span className="facts"><Risks risks={s.risks} />{s.last && <small className="dim">Used {day(s.last.at)}{s.last.by === 'agent' ? ' by an agent' : ''}</small>}</span>
        {busy ? <button className="button small" onClick={() => void cairvio.scripts.stop(project, s.id)}><Icon name="stop" size={14} />Stop</button>
          : !asks && <button className="button small" onClick={() => (s.takes || s.risks.length ? setOpen(!open) : run())}><Icon name="run" size={14} />Run</button>}
      </div>
      {asks && <form className={s.risks.length ? 'before care' : 'before'} onSubmit={(e) => { e.preventDefault(); run(); }}>
        {s.risks.length > 0 && <p>{s.risks.map((r) => RISK[r][1]).join(' ')} You can’t take that back here.</p>}
        {s.takes && <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={s.usage ? `What goes behind it, like: ${behind(s.usage)}` : 'What goes behind it, or leave it empty'} aria-label={`What goes behind ${s.name}`} autoFocus />}
        <span className="keep-or"><button type="button" className="button small" onClick={() => setOpen(false)}>Not now</button><button className="button small main">{s.risks.length ? 'Yes, run it' : 'Run it'}</button></span>
      </form>}
      {no && <p className="printed red" role="alert">{no}</p>}
      {s.run && (open || busy) && <Output run={s.run} />}
    </li>
  );
}
/** The part of a usage line the person fills in. */
const behind = (usage: string) => usage.replace(/^npm run \S+(?:\s+--)?\s*|^\S+\s+\S+\s*/, '') || 'nothing';

const ENDED: Record<Exclude<ScriptRun['state'], 'busy'>, [tone: string, say: string]> = { ok: ['green', 'Done'], failed: ['red', 'It didn’t work'], stopped: ['soft', 'You stopped it'] };
function Output({ run }: { run: ScriptRun }) {
  const box = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useEffect(() => { if (follow.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [run.out]);
  return (
    <div className="printed">
      {run.out && <pre ref={box} aria-live="off" onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30; }}>{run.out}</pre>}
      <p aria-live="polite">{run.state === 'busy' ? <span className="soft mark"><span className="spin" />Running</span> : <span className={`${ENDED[run.state][0]} mark`}><Icon name={run.state === 'ok' ? 'ok' : run.state === 'failed' ? 'alert' : 'stop'} size={14} />{ENDED[run.state][1]}</span>}{run.changed && <span className="soft">It changed {run.changed} {run.changed === 1 ? 'file' : 'files'} in your project.</span>}</p>
    </div>
  );
}
