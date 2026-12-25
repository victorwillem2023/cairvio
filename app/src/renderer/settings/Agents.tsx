import { useEffect, useState } from 'react';
import type { Agent, Agents as All, Effort, Pickable, Project, Who } from '../../shared/types';
import { AGENT_EFFORTS, BUILDS, effortName, isBuild, isEffort, LACKS, LESS, NAMES, STEPS } from '../../shared/agents';
import { Icon } from '../Icon';
import { Menu, type Item } from '../Menu';
import { said } from '../Studio';
import { Ready } from './Roles';
import { Line } from './rows';
import { OnThisComputer } from './Local';

const { cairvio } = window;

const mark = (m: Pickable) => `${m.agent} ${m.id}`;
const effortItems = (levels: Effort[]): Item[] => [{ value: '', label: 'Default', hint: 'What it takes itself' }, ...levels.map((e) => ({ value: e, label: effortName(e)! }))];

function AgentModelRow({ a, agents, onAgents }: { a: Agent; agents: All; onAgents: (a: All) => void }) {
  const list = (agents.models[a] ?? []).filter((m) => m.value !== 'default');
  const chosen = list.find((m) => m.value === agents.wants[a]);
  const levels = chosen?.efforts?.length ? chosen.efforts : AGENT_EFFORTS[a] ?? [];
  const items: Item[] = [{ value: '', label: 'What it takes itself' }, ...list.map((m) => ({ value: m.value, label: m.name, hint: m.about }))];
  return (
    <Line name={`Model of ${NAMES[a].full}`} about={list.length ? undefined : 'The list fills after its first session.'}>
      <span className="row-picks">
        {levels.length > 0 && <Menu label={`Thinking of ${NAMES[a].full}`} items={effortItems(levels)} value={agents.efforts?.[a] ?? ''} onPick={(v) => void cairvio.wantEffort(a, (v || null) as Effort | null).then(onAgents)} className="boxed effort" />}
        {list.length > 0 ? <Menu label={`Model of ${NAMES[a].full}`} items={items} value={chosen ? agents.wants[a] : ''} onPick={(v) => void cairvio.wantModel(a, v || null).then(onAgents)} className="boxed model-pick" /> : <span className="model-pick" />}
      </span>
    </Line>
  );
}

/** Who does the work, and with which model. */
export function Agents({ project, agents, onAgents, uses }: { project: Project; agents: All; onAgents: (a: All) => void; /** The project uses Cairvio. */ uses: boolean }) {
  const [who, setWho] = useState<Who[] | null>(null);
  const [can, setCan] = useState<Pickable[]>([]);
  const [busy, setBusy] = useState<Who['step'] | 'list' | null>(null);
  const [why, setWhy] = useState('');
  useEffect(() => {
    if (!uses) return;
    let here = true;
    cairvio.settings.who(project.path).then((w) => { if (here) setWho(w); }, () => { if (here) setWho([]); });
    return () => { here = false; };
  }, [project.path, uses]);
  useEffect(() => {
    let here = true;
    // asking what can be picked also asks Codex for its models, so the lists above can fill
    cairvio.settings.pickable().then(async (l) => { if (here) setCan(l); const now = await cairvio.agents(); if (here) onAgents(now); }).catch(() => undefined);
    return () => { here = false; };
  }, [agents.pick]);
  const give = async (step: Who['step'], v: string, effort?: Effort | null) => {
    const to = can.find((m) => mark(m) === v);
    setWhy(''); setBusy(step);
    try { setWho(await cairvio.settings.give(project.path, step, to ? { agent: to.agent, id: to.id, ...(effort !== undefined ? { effort } : {}) } : null)); } catch (e) { setWhy(said(e)); }
    setBusy(null);
  };
  const step = (id: Who['step'], name: string, what?: string) => {
    const now = who?.find((w) => w.step === id), by = now?.agent as Agent | undefined;
    const at = now && can.find((m) => m.agent === by && (now.ref ? m.id === now.ref : m.id === now.id));
    const items: Item[] = [
      // Cairvio has to know who builds, so that one can't be left open
      ...(id === 'build' && now ? [] : [{ value: '', label: id === 'review' ? 'The model that writes the code' : id === 'hard' ? 'Nobody takes over' : id === 'design' && who?.some((w) => w.step === 'build') ? 'The same as for code' : 'The model of the session' }]),
      // one that isn't on offer here still shows as what it is
      ...(now && !at ? [{ value: 'now', label: now.model, hint: now.off || by && NAMES[by] && agents.here.includes(by) ? undefined : 'Not on this computer now' }] : []),
      ...agents.here.flatMap((a) => can.filter((m) => m.agent === a).map((m, i): Item => ({ value: mark(m), label: m.name, ...(i ? {} : { heading: NAMES[a].full }) }))),
    ];
    const says = [
      now?.off && 'The model you picked can’t be used now. Pick another one.',
      now?.also && `A part of it goes to ${now.also.join(' and ')}. What you pick here will do all of it.`,
      id === 'review' && now && !now.off && who?.some((w) => isBuild(w.step) && w.model === now.model) && 'This model builds too. A fresh agent with it does the review, but another model may notice more.',
      by && NAMES[by] && id === 'review' && by !== 'claude' && by !== 'codex' && `Your agent asks it for a review. The extra look in this window still goes to Claude or Codex: ${NAMES[by].short} can’t do that here yet.`,
      by && NAMES[by] && id !== 'review' && by !== agents.pick && `Counts when ${NAMES[by].full} does the work. New work goes to ${NAMES[agents.pick].full}, which then does this step itself.`,
    ].filter(Boolean);
    const about = [...(what ? [says.length ? `${what}.` : what] : []), ...says].join(' ') || undefined;
    const levels = at ? AGENT_EFFORTS[at.agent] ?? [] : [];
    return <Line key={id} name={name} about={about} inside={isBuild(id)}>{busy === id && <span className="spin" />}{now?.also && at && busy !== id && <button type="button" className="button" onClick={() => { if (!busy) void give(id, mark(at)); }}>Use it for all of it</button>}<span className="row-picks">{at && levels.length > 0 && <Menu label={`Thinking for ${name}`} items={effortItems(levels)} value={isEffort(now?.effort) ? now.effort : ''} onPick={(v) => { if (!busy) void give(id, mark(at), (v || null) as Effort | null); }} className="boxed effort" />}<Menu label={name} items={items} value={at ? mark(at) : now ? 'now' : ''} onPick={(v) => { if (!busy) void give(id, v); }} className="boxed model-pick" /></span></Line>;
  };
  return (
    <>
      {uses && who && (
        <section>
          <header><h2>Who does what</h2></header>
          <p className="soft">One list, for all your projects. It counts from the next step on.</p>
          <Ready project={project.path} who={who} onWho={setWho} busy={busy !== null} onBusy={(b) => setBusy(b ? 'list' : null)} />
          <ul className="lines">{STEPS.flatMap(([id, name, what]) => [...(id === BUILDS[0] ? [<li key="builds" className="builds">Build</li>] : []), step(id, name, what)])}</ul>
          {why && <p className="notice" role="alert">{why}</p>}
        </section>
      )}
      <ul className="lines">
        {agents.here.length > 1 && (
          <Line name="New work goes to" about="Work that runs already stays where it is.">
            <span className="switch" role="group" aria-label="New work goes to">{agents.here.map((a) => <button key={a} aria-pressed={agents.pick === a} onClick={() => void cairvio.pickAgent(a).then(onAgents)}>{NAMES[a].full}</button>)}</span>
          </Line>
        )}
        {LESS[agents.pick] && <li className="missing"><span className="amber mark"><Icon name="alert" size={14} />{LESS[agents.pick]}</span></li>}
        {agents.here.map((a) => <AgentModelRow key={a} a={a} agents={agents} onAgents={onAgents} />)}
        {agents.missing.map(({ agent, why }) => <Line key={agent} name={<span className="soft">{NAMES[agent].full}</span>} about={LACKS[agent]?.[why] ?? LACKS[agent]?.gone} />)}
      </ul>
      <OnThisComputer agents={agents} onAgents={onAgents} />
    </>
  );
}
