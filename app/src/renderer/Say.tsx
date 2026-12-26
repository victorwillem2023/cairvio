import { useEffect, useRef, useState } from 'react';
import type { Pointed, Project, Start } from '../shared/types';
import { becomesOf } from '../shared/becomes';
import { ask, SKILLS } from '../shared/skills';
import { BECOMES_ITEMS } from './Becomes';
import { useTo } from './callin';
import { Composer } from './Composer';
import { PlanFirst } from './PlanFirst';
import { Menu, type Item } from './Menu';
import { ModelNext } from './ModelNow';
import { AddButton, useAdd, useScans } from './Scan';
import { Trouble } from './SignIn';
import { said } from './Studio';

const { cairvio } = window;

const WAYS = 'three-ways';
/** What the box can do with the words, besides building it. */
const WITH_WORDS: Item[] = [{ value: '', label: 'Cairvio picks', hint: 'It reads what you say anyway' }, ...BECOMES_ITEMS.map((b, i) => (i ? b : { ...b, heading: 'Or you say it' })), { value: WAYS, label: 'Feel it in three ways', hint: 'Three small versions to play. You keep one.', apart: true }, ...SKILLS.flatMap((s) => (s.box ? [{ value: s.name, label: s.box }] : []))];

/** The box to say something in. It starts a session, and stands at the same place on every page of a project that has no box of its own there. */
export function Say({ project, onOpen, onAgents }: { project: Project; onOpen: (id: string) => void; /** To the agents in Settings. */ onAgents: () => void }) {
  /** What the words become, or the skill they are for. Empty: the agent chooses. */
  const [box, setBox] = useState('');
  const [planFirst, setPlanFirst] = useState(false);
  /** What the phone sent for the words. */
  const [scans, setScans] = useState<Pointed[]>([]);
  useScans({ project: project.path }, setScans);
  const [why, setWhy] = useState(''), open = useTo() === 'prompt';
  const into = { project: project.path };
  const { add, adding } = useAdd(into, setWhy);
  const becomes = becomesOf(box);
  /** A card, a skill or a try-out has steps of its own, and there this would promise what doesn't come. */
  const canPlan = !box || box === 'app' || box === 'script';
  const send = async (text: string) => {
    setWhy('');
    try { onOpen(await cairvio.begin({ project: project.path, ...(box === WAYS ? { text, ways: true as const } : becomes ? { text, becomes: becomes.kind } : box ? ask(box, text) : { text, typed: true }), ...(canPlan && planFirst ? { plan: true as const } : {}) }, scans.map((p) => p.id))); } catch (e) { setWhy(said(e)); throw e; }
  };
  return (
    <div className="parked" data-open={open}>
      {why && <Trouble why={why} />}
      <small className="soft">Your prompt, not sent yet</small>
      <Composer clearable keep={`project ${project.path}`} placeholder={becomes?.needs ?? (box === WAYS ? 'What do you want to feel? Like “how the boat steers”' : undefined) ?? SKILLS.find((s) => s.name === box)?.needs ?? 'Say what you want to make'} pointed={scans} onDrop={(id) => void cairvio.scan.drop(id)} onFiles={add} adding={adding}
        before={<AddButton into={into} got={scans.length} onFiles={add} />}
        under={<>{project.cairvio && <Menu label="What to do with it" items={WITH_WORDS} value={box} onPick={setBox} className="quiet" />}{canPlan && <PlanFirst on={planFirst} onSet={setPlanFirst} />}<ModelNext project={project.path} uses={Boolean(project.cairvio)} onSettings={onAgents} onWhy={setWhy} /></>} onSend={send} />
    </div>
  );
}

/** The box while a project starts: about the idea, the three looks, or the look that was picked. */
export function Along({ s, onSaid }: { s: Start; onSaid?: () => void }) {
  const [why, setWhy] = useState('');
  // whoever went somewhere else meanwhile stays there
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const send = async (text: string) => { setWhy(''); try { await cairvio.starting.say(s.id, text); if (here.current) onSaid?.(); } catch (e) { setWhy(said(e)); throw e; } };
  return (
    <>
      {why && <Trouble why={why} />}
      <Composer keep={`start ${s.id}`} placeholder={!s.path ? 'Add something about your idea' : s.picked ? 'Say what should change in this look' : 'Say what the looks should be like'} onSend={send} />
    </>
  );
}
