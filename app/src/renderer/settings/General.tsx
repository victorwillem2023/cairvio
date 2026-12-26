import { useEffect, useState } from 'react';
import type { Agents, Phase, Project, Rules } from '../../shared/types';
import { ask } from '../../shared/skills';
import { Icon } from '../Icon';
import { PACES, pacePicked, setPace } from '../sketch';
import { later, Line, nameOfPhase, PHASES, Pick, Toggle, type Edit } from './rows';

const { cairvio } = window;

export const AsksFirst = ({ agents, onAgents }: { agents: Agents; onAgents: (a: Agents) => void }) => (
  <Line name="Ask before each step" about={`Off is auto mode. It always waits for you with the plan, saving and a push.${agents.here.includes('codex') ? ' Codex follows from its next turn.' : ''}`}>
    <Toggle label="Ask before each step" on={agents.asks} onChange={(on) => void cairvio.asks(on).then(onAgents)} />
  </Line>
);

/** Whether the Working together list floats on external programs used with this project. */
export function OtherApps() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let here = true;
    void cairvio.overlay.get().then((v) => { if (here) setOn(v); }, () => undefined);
    return () => { here = false; };
  }, []);
  if (on === null) return null;
  return (
    <Line name="Show agents on other apps" about="Float the Working together list on external programs you use with this project">
      <Toggle label="Show agents on other apps" on={on} onChange={(v) => void cairvio.overlay.set(v).then(setOn)} />
    </Line>
  );
}

/** Belongs to the person, not to the project, so it counts at once. */
function Drawing() {
  const [pace, set] = useState(pacePicked);
  useEffect(() => { const read = () => set(pacePicked()); window.addEventListener('settings-said', read); return () => window.removeEventListener('settings-said', read); }, []);
  return <Line name="Show me the drawing" about="How fast the pencil draws what you ask for. It never makes you wait: your next order finishes it."><span className="switch" role="group" aria-label="Show me the drawing">{PACES.map((p) => <button key={p.id} aria-pressed={p.id === pace} onClick={() => setPace(p.id)}>{p.name}</button>)}</span></Line>;
}

/** `grew`: the later phase that was just saved. */
export function General({ project, read, rules, onRules, agents, onAgents, grew, onSession }: Edit & { agents: Agents | null; onAgents: (a: Agents) => void; grew: Phase | null; onSession: (id: string) => void }) {
  const phase = rules.phase ?? 'production';
  const further = later(phase, read.rules.phase ?? 'production');
  return (
    <>
      <ul className="lines">
        <Line name="How many people rely on it?" about={PHASES.find(([p]) => p === phase)![2]}>
          <span className="switch" data-by-hand role="group" aria-label="How many people rely on it?">{PHASES.map(([p, name]) => <button key={p} aria-pressed={p === phase} onClick={() => onRules({ ...rules, phase: p })}>{name}</button>)}</span>
        </Line>
        {further && <Missing key={phase} project={project} phase={phase} />}
        {!further && grew === phase && <Now project={project} phase={phase} onSession={onSession} />}
        <Pick name="How it talks to you" value={rules.replies} normal="Everyday words" options={[['technical', 'With some technical words'], ['detailed', 'With every detail']]}
          onPick={(v) => { const { replies: _was, ...rest } = rules; onRules({ ...rest, ...(v ? { replies: v } : {}) } as Rules); }} />
        <Drawing />
        <OtherApps />
        {agents && <AsksFirst agents={agents} onAgents={onAgents} />}
      </ul>
    </>
  );
}

function Missing({ project, phase }: { project: Project; phase: Phase }) {
  const [what, setWhat] = useState<string[] | null>();
  useEffect(() => {
    let here = true;
    cairvio.settings.before(project.path, phase).then((w) => { if (here) setWhat(w); }, () => { if (here) setWhat(null); });
    return () => { here = false; };
  }, [project.path, phase]);
  if (what === undefined) return null;
  return (
    <li className="missing">
      {what === null ? <span className="amber mark"><Icon name="alert" size={14} />Cairvio couldn’t say what is still missing for this</span>
        : !what.length ? <span className="green mark"><Icon name="ok" size={14} />Nothing is missing for this</span>
        : <><strong>Still missing before {nameOfPhase(phase)}</strong><ul>{what.map((m) => <li key={m}><span className="amber"><Icon name="alert" size={14} /></span>{m}</li>)}</ul></>}
    </li>
  );
}

/** What comes next once more people use it. */
const Now = ({ project, phase, onSession }: { project: Project; phase: Phase; onSession: (id: string) => void }) => {
  const go = (name: string) => void cairvio.begin({ project: project.path, ...ask(name) }).then(onSession);
  return (
    <>
      <Line name="Decide where it runs" about="So others can open it. Nothing goes online before your yes."><button className="button quiet" onClick={() => go('launch')}>Start</button></Line>
      {phase === 'production' && <Line name="Find your first users" about="A page about it, a price and where to tell people."><button className="button quiet" onClick={() => go('market')}>Start</button></Line>}
    </>
  );
};
