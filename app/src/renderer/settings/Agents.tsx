import { useEffect, useState } from 'react';
import type { Agent, Agents as All, Project, Who } from '../../shared/types';
import { LACKS, LESS, NAMES } from '../../shared/agents';
import { ask } from '../../shared/skills';
import { Icon } from '../Icon';
import { Menu, type Item } from '../Menu';
import { Line } from './rows';
import { OnThisComputer } from './Local';

const { cairvio } = window;
const STEPS: [Who['step'], string][] = [['plan', 'Plan'], ['design', 'Design'], ['build', 'Build'], ['review', 'Review']];

/** Who does the work, and with which model. */
export function Agents({ project, agents, onAgents, uses, onSession }: { project: Project; agents: All; onAgents: (a: All) => void; /** The project uses Cairvio. */ uses: boolean; onSession: (id: string) => void }) {
  const [who, setWho] = useState<Who[] | null>(null);
  useEffect(() => {
    if (!uses) return;
    let here = true;
    cairvio.settings.who(project.path).then((w) => { if (here) setWho(w); }, () => { if (here) setWho([]); });
    return () => { here = false; };
  }, [project.path, uses]);
  const models = (a: Agent) => {
    // "default" is what it takes itself, and that is the first choice already
    const list = (agents.models[a] ?? []).filter((m) => m.value !== 'default');
    const items: Item[] = [{ value: '', label: 'What it takes itself' }, ...list.map((m) => ({ value: m.value, label: m.name, hint: m.about }))];
    return (
      <Line key={a} name={`Model of ${NAMES[a].full}`} about={list.length ? undefined : 'The list fills after its first session.'}>
        {list.length > 0 && <Menu label={`Model of ${NAMES[a].full}`} items={items} value={list.some((m) => m.value === agents.wants[a]) ? agents.wants[a] : ''} onPick={(v) => void cairvio.wantModel(a, v || null).then(onAgents)} className="boxed" />}
      </Line>
    );
  };
  return (
    <>
      <ul className="lines">
        {agents.here.length > 1 && (
          <Line name="New work goes to" about="Work that runs already stays where it is.">
            <span className="switch" role="group" aria-label="New work goes to">{agents.here.map((a) => <button key={a} aria-pressed={agents.pick === a} onClick={() => void cairvio.pickAgent(a).then(onAgents)}>{NAMES[a].full}</button>)}</span>
          </Line>
        )}
        {LESS[agents.pick] && <li className="missing"><span className="amber mark"><Icon name="alert" size={14} />{LESS[agents.pick]}</span></li>}
        {agents.here.map(models)}
        {agents.missing.map(({ agent, why }) => <Line key={agent} name={<span className="soft">{NAMES[agent].full}</span>} about={LACKS[agent]?.[why] ?? LACKS[agent]?.gone} />)}
      </ul>
      <OnThisComputer agents={agents} onAgents={onAgents} />
      {uses && who && (
        <section>
          <header><h2>Who does what</h2><button className="button quiet" onClick={() => void cairvio.begin({ project: project.path, ...ask('models') }).then(onSession)}>Change</button></header>
          <ul className="lines">{STEPS.map(([step, name]) => <Line key={step} name={name}><span className="soft">{who.find((w) => w.step === step)?.model ?? 'The model of the session'}</span></Line>)}</ul>
        </section>
      )}
    </>
  );
}
