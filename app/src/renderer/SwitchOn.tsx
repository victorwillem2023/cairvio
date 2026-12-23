import { useEffect, useState } from 'react';
import type { Phase, Picks, Project, SwitchOn as Look, UseChoices } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const PHASES: [Phase, string][] = [['prototype', 'Only me'], ['pilot', 'A few people'], ['production', 'People rely on it']];

/** One question, with what Cairvio found or suggests said beside the choice. */
function Pick<S extends string | string[]>({ title, note, q, picked, always = [], onPick }: { title: string; note: string; q: UseChoices<S>; picked: string[]; always?: string[]; onPick: (value: string) => void }) {
  const suggested = ([] as string[]).concat(q.suggested);
  return (
    <div>
      <p>{title}</p>
      <p className="soft">{note}</p>
      <span className="picks" role="group" aria-label={title}>
        {q.choices.map((c) => <button key={c.value} className="button" aria-pressed={picked.includes(c.value)} disabled={always.includes(c.value)} title={c.why} onClick={() => onPick(c.value)}>{c.name}{always.includes(c.value) ? <small>Always on</small> : c.found ? <small>Found</small> : suggested.includes(c.value) && <small>Suggested</small>}</button>)}
      </span>
    </div>
  );
}

/** For a project without Cairvio: what it adds, and one button that does it. */
export function SwitchOn({ project, onDone }: { project: Project; onDone: () => void }) {
  const [look, setLook] = useState<Look | null>(null);
  const [phase, setPhase] = useState<Phase>('prototype');
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<Picks>();
  useEffect(() => {
    if (!open) return;
    let here = true;
    cairvio.switchOn.look(project.path, picks).then((l) => { if (here) setLook(l); }, (e: Error) => { if (here) setLook({ files: [], why: e.message }); });
    return () => { here = false; };
  }, [open, project.path, picks]);
  const uses = look?.uses;
  const now: Picks | undefined = uses && (picks ?? { cards: uses.cards.suggested, agents: uses.agents.suggested, checks: uses.checks.suggested });
  const go = async () => {
    setBusy(true); setWhy('');
    try { await cairvio.switchOn.go(project.path, phase, now); onDone(); } catch (e) { setWhy((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')); setBusy(false); }
  };
  return (
    <section className="switchon" aria-label="Switch Cairvio on">
      <div className="head"><div className="grow"><h2>Cairvio isn’t switched on here yet</h2><p className="soft">Without it, a commit doesn’t wait for your yes and nothing checks the work.</p></div>{!open && <button className="button main" onClick={() => setOpen(true)}>Switch it on</button>}</div>
      {open && !look && <p className="soft"><span className="spin" /> Looking at your project</p>}
      {open && look?.why && <p className="amber">{look.why}</p>}
      {open && look && (
        <>
          {uses && now && (
            <>
              {uses.cards.choices.length > 1 && <Pick title="Where do your cards live?" note="Cairvio’s own board works without internet and without an account." q={uses.cards} picked={[now.cards]} onPick={(cards) => setPicks({ ...now, cards })} />}
              <Pick title="Which agents do you work with?" note="Each of them then waits for your yes before a commit. The ones this window runs are always on." q={uses.agents} picked={now.agents} always={uses.own}
                onPick={(a) => { const agents = now.agents.includes(a) ? now.agents.filter((x) => x !== a) : [...now.agents, a]; setPicks({ ...now, agents }); }} />
              {uses.checks.choices.length > 1 && <Pick title="Where do the checks run?" note={`Your code goes to ${uses.code.name}. A second check there catches a step that was skipped.`} q={uses.checks} picked={[now.checks]} onPick={(checks) => setPicks({ ...now, checks })} />}
            </>
          )}
          <div><p>Who uses this app now?</p><span className="switch" role="group" aria-label="Who uses this app now?">{PHASES.map(([p, label]) => <button key={p} aria-pressed={p === phase} onClick={() => setPhase(p)}>{label}</button>)}</span></div>
          <p className="soft">The more people rely on it, the more checks stop a mistake. You can change it later in the settings.</p>
          {!look.why && <details><summary>It adds {look.files.filter((f) => !f.there).length} small files, in one commit<Icon name="down" size={14} /></summary><ul>{look.files.map((f) => <li key={f.path}><code>{f.path}</code>{f.there && <span className="dim">gets a few lines</span>}</li>)}</ul></details>}
          {look.missing && <p className="amber">{look.missing.join(' ')} The checks stop until that is there, so ask your agent to set it up first.</p>}
          {why && <p className="red">{why}</p>}
          <div className="choices"><button className="button" disabled={busy} onClick={() => setOpen(false)}>Not now</button><button className="button main" disabled={busy || Boolean(look.why)} onClick={() => void go()}>{busy && <span className="spin" />}Switch on and commit</button></div>
        </>
      )}
    </section>
  );
}
