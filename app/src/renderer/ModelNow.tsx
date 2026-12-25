import { useEffect, useState } from 'react';
import type { Agent, Agents, BuildPart, Model, SessionView, Who } from '../shared/types';
import { isBuild, modelName, NAMES, STEPS } from '../shared/agents';
import { Icon } from './Icon';
import { Menu, type Item } from './Menu';
import { said } from './Studio';

const { cairvio } = window;
/** What was read last, so the menu isn't empty while it is read again. */
const read = new Map<string, Who[]>();
const SETTINGS = 'settings', HAND = 'hand', PICK = 'use ', PART = 'part', SET = 'set ';
const nameOf = (job: Who['step']) => STEPS.find(([s]) => s === job)![1];

/** Who is set for the steps, to look at here and to change in Settings. */
function useSteps(project: string, uses: boolean, builds: BuildPart[] = []): Item[] {
  const [who, setWho] = useState(read.get(project) ?? []);
  useEffect(() => {
    if (!uses) return;
    let here = true;
    cairvio.settings.who(project).then((w) => { read.set(project, w); if (here) setWho(w); }, () => undefined);
    return () => { here = false; };
  }, [project, uses]);
  return who.length ? STEPS.filter(([step]) => !builds.length || !isBuild(step)).map(([step, name], i): Item => ({ value: `${SETTINGS} ${step}`, label: name, hint: who.find((w) => w.step === step)?.model ?? (step === 'review' ? 'The model that writes the code' : step === 'design' && who.some((w) => w.step === 'build') ? 'The same as for code' : step === 'hard' ? 'Nobody takes over' : 'The model of the session'), act: true, ...(i ? {} : { heading: 'Set for each step', apart: true }) })) : [{ value: SETTINGS, label: 'More in Settings', act: true, apart: true }];
}
const listOf = (all: Model[] = []): Item[] => all.filter((m) => m.value !== 'default').map((m) => ({ value: PICK + m.value, label: m.name, hint: m.about }));

/** The model at work in a session. What is picked here is for this session only. */
export function ModelNow({ view, uses, onSettings, onWhy }: { view: SessionView; uses: boolean; onSettings: () => void; onWhy: (why: string) => void }) {
  const builds = (uses && view.builds) || [], steps = useSteps(view.project, uses, builds);
  const [at, setAt] = useState<BuildPart['job'] | null>(null), part = builds.find((b) => b.job === at);
  const { full } = NAMES[view.agent ?? 'claude'];
  const list = listOf(view.models), wants = view.models?.find((m) => m.value === view.wants);
  const now = wants?.name ?? (view.model ? view.models?.find((m) => m.value !== 'default' && (m.full ?? m.value) === view.model)?.name ?? modelName(view.model) : view.wants && view.wants !== 'default' ? modelName(view.wants) : full);
  const items: Item[] = part ? [
    { value: PART, label: 'Back', mark: <Icon name="back" size={14} />, act: true, into: true },
    { value: SET, label: 'As in Settings', hint: part.listed ?? 'Nobody', heading: `${nameOf(part.job)}, for this card only`, apart: true },
    ...listOf(view.models).map((it) => ({ ...it, value: SET + it.value.slice(PICK.length) })),
  ] : [
    { value: PICK, label: `What ${full} takes itself`, heading: 'This chat' }, ...list,
    ...builds.map((b, i): Item => ({ value: `${PART} ${b.job}`, label: nameOf(b.job), hint: `${b.model}${b.own ? ', for this card' : b.by ? `, when ${full} hands it over` : ''}`, fresh: Boolean(b.own), act: true, into: true, ...(i ? {} : { heading: view.byHand && !builds.some((x) => x.own && x.job !== 'hard') ? `Builds on ${now} now, instead of` : 'Who builds this card', apart: true }) })),
    ...(view.hands ? [{ value: HAND, label: `Let ${NAMES[view.hands].short} go on with this`, act: true, apart: true }] : []), ...steps,
  ];
  const mine = part?.own && view.models?.find((m) => m.value !== 'default' && (m.full ?? m.value) === part.id)?.value;
  const go = (run: Promise<unknown>) => { onWhy(''); run.catch((e: unknown) => onWhy(said(e))); };
  return (
    <Menu label="Model" items={items} value={part ? SET + (mine ?? (part.own ? ' ' : '')) : PICK + (wants?.value ?? '')} className="quiet how model" onClosed={() => setAt(null)} onPick={(v) => {
      if (v.startsWith(PART)) { setAt((v.slice(PART.length + 1) || null) as typeof at); return; }
      if (part) { go(cairvio.usePart(view.id, part.job, v.slice(SET.length) || null)); return; }
      if (v.startsWith(SETTINGS)) onSettings(); else if (v === HAND) go(cairvio.handOver(view.id)); else go(cairvio.useModel(view.id, v.slice(PICK.length) || null));
    }}><span className="name">{now}{view.moved && ' for this card'}</span><Icon name="down" size={14} /></Menu>
  );
}

/** Who new work goes to, and with which model. It stays that way until the person picks another one. */
export function ModelNext({ project, uses, onSettings, onWhy }: { project: string; uses: boolean; onSettings: () => void; onWhy: (why: string) => void }) {
  const steps = useSteps(project, uses);
  const [all, setAll] = useState<Agents | null>(null);
  useEffect(() => { let here = true; void cairvio.agents().then((a) => { if (here) setAll(a); }, () => undefined); return () => { here = false; }; }, []);
  if (!all) return null;
  const mark = (a: Agent, m = '') => `${PICK}${a} ${m}`;
  const items: Item[] = [
    ...all.here.flatMap((a, i): Item[] => [
      { value: mark(a), label: `What ${NAMES[a].full} takes itself`, heading: `${NAMES[a].full}${a === 'claude' || a === 'codex' ? '' : ', less protected'}`, ...(i ? { apart: true } : {}) },
      ...listOf(all.models[a]).map((it) => ({ ...it, value: mark(a, it.value.slice(PICK.length)) })),
    ]), ...steps,
  ];
  const wants = all.models[all.pick]?.find((m) => m.value === all.wants[all.pick]);
  const pick = async (v: string) => {
    if (v.startsWith(SETTINGS)) { onSettings(); return; }
    const words = v.slice(PICK.length), at = words.indexOf(' '), agent = words.slice(0, at) as Agent;
    onWhy('');
    try { await cairvio.pickAgent(agent); setAll(await cairvio.wantModel(agent, words.slice(at + 1) || null)); } catch (e) { onWhy(said(e)); }
  };
  return <Menu label="Model for new work" items={items} value={mark(all.pick, wants?.value)} className="quiet how model" onPick={(v) => void pick(v)}><span className="name">{wants?.name ?? NAMES[all.pick].full}</span><Icon name="down" size={14} /></Menu>;
}
