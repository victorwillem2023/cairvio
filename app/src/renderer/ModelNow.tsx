import { useEffect, useState } from 'react';
import type { Agent, Agents, BuildPart, Effort, Model, SessionView, Who } from '../shared/types';
import { AGENT_EFFORTS, effortName, isBuild, modelName, NAMES, STEPS } from '../shared/agents';
import { Icon } from './Icon';
import { Menu, type Item } from './Menu';
import { said } from './Studio';

const { cairvio } = window;
/** What was read last, so the menu isn't empty while it is read again. */
const read = new Map<string, Who[]>();
const SETTINGS = 'settings', HAND = 'hand', PICK = 'use ', PART = 'part', SET = 'set ', LEVEL = 'level', SET_LEVEL = 'effort ';
const nameOf = (job: Who['step']) => STEPS.find(([s]) => s === job)![1];
const effortMenu = (levels: Effort[], heading: string): Item[] => [
  { value: PART, label: 'Back', mark: <Icon name="back" size={14} />, act: true, into: true },
  { value: SET_LEVEL, label: 'What it takes itself', heading, apart: true },
  ...levels.map((e): Item => ({ value: SET_LEVEL + e, label: effortName(e)! })),
];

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
  const [at, setAt] = useState<BuildPart['job'] | typeof LEVEL | null>(null), part = builds.find((b) => b.job === at);
  const agent = view.agent ?? 'claude', { full } = NAMES[agent];
  const list = listOf(view.models), wants = view.models?.find((m) => m.value === view.wants);
  const active = wants ?? (view.model ? view.models?.find((m) => m.value !== 'default' && (m.full ?? m.value) === view.model) : undefined);
  const levels = active?.efforts?.length ? active.efforts : AGENT_EFFORTS[agent] ?? [];
  const now = wants?.name ?? (view.model ? active?.name ?? modelName(view.model) : view.wants && view.wants !== 'default' ? modelName(view.wants) : full);
  const shown = view.effort && effortName(view.effort) ? `${now} · ${effortName(view.effort)}` : now;
  const items: Item[] = at === LEVEL ? effortMenu(levels, 'Thinking, for this chat') : part ? [
    { value: PART, label: 'Back', mark: <Icon name="back" size={14} />, act: true, into: true },
    { value: SET, label: 'As in Settings', hint: part.listed ?? 'Nobody', heading: `${nameOf(part.job)}, for this card only`, apart: true },
    ...listOf(view.models).map((it) => ({ ...it, value: SET + it.value.slice(PICK.length) })),
  ] : [
    { value: PICK, label: `What ${full} takes itself`, heading: 'This chat' }, ...list,
    ...(levels.length ? [{ value: LEVEL, label: 'Thinking', hint: effortName(view.effort) ?? 'What it takes itself', fresh: Boolean(view.effort), act: true, into: true, apart: true }] : []),
    ...builds.map((b, i): Item => ({ value: `${PART} ${b.job}`, label: nameOf(b.job), hint: `${b.model}${b.own ? ', for this card' : b.by ? `, when ${full} hands it over` : ''}`, fresh: Boolean(b.own), act: true, into: true, ...(i ? {} : { heading: view.byHand && !builds.some((x) => x.own && x.job !== 'hard') ? `Builds on ${now} now, instead of` : 'Who builds this card', apart: true }) })),
    ...(view.hands?.length ? view.hands.map((a, i): Item => ({ value: `${HAND} ${a}`, label: `Let ${NAMES[a].short} go on with this`, ...(a === 'claude' || a === 'codex' ? {} : { hint: 'Less protected' }), act: true, ...(i ? {} : { apart: true }) })) : []), ...steps,
  ];
  const mine = part?.own && view.models?.find((m) => m.value !== 'default' && (m.full ?? m.value) === part.id)?.value;
  const go = (run: Promise<unknown>) => { onWhy(''); run.catch((e: unknown) => onWhy(said(e))); };
  return (
    <Menu label="Model" items={items} value={at === LEVEL ? SET_LEVEL + (view.effort ?? '') : part ? SET + (mine ?? (part.own ? ' ' : '')) : PICK + (wants?.value ?? '')} className="quiet how model" onClosed={() => setAt(null)} onPick={(v) => {
      if (v === LEVEL) { setAt(LEVEL); return; }
      if (v.startsWith(PART)) { setAt((v.slice(PART.length + 1) || null) as typeof at); return; }
      if (at === LEVEL) { go(cairvio.useEffort(view.id, (v.slice(SET_LEVEL.length) || null) as Effort | null)); return; }
      if (part) { go(cairvio.usePart(view.id, part.job, v.slice(SET.length) || null)); return; }
      if (v.startsWith(SETTINGS)) onSettings(); else if (v.startsWith(`${HAND} `)) go(cairvio.handOver(view.id, v.slice(HAND.length + 1) as Agent)); else go(cairvio.useModel(view.id, v.slice(PICK.length) || null));
    }}><span className="name">{shown}{view.moved && ' for this card'}</span><Icon name="down" size={14} /></Menu>
  );
}

/** Who new work goes to, and with which model. It stays that way until the person picks another one. */
export function ModelNext({ project, uses, onSettings, onWhy }: { project: string; uses: boolean; onSettings: () => void; onWhy: (why: string) => void }) {
  const steps = useSteps(project, uses);
  const [all, setAll] = useState<Agents | null>(null);
  const [at, setAt] = useState<typeof LEVEL | null>(null);
  useEffect(() => { let here = true; void cairvio.agents().then((a) => { if (here) setAll(a); }, () => undefined); return () => { here = false; }; }, []);
  if (!all) return null;
  const mark = (a: Agent, m = '') => `${PICK}${a} ${m}`;
  const wants = all.models[all.pick]?.find((m) => m.value === all.wants[all.pick]);
  const effort = all.efforts?.[all.pick], levels = wants?.efforts?.length ? wants.efforts : AGENT_EFFORTS[all.pick] ?? [];
  const items: Item[] = at === LEVEL ? effortMenu(levels, `Thinking, for ${NAMES[all.pick].full}`) : [
    ...(levels.length ? [{ value: LEVEL, label: 'Thinking', hint: effortName(effort) ?? 'What it takes itself', fresh: Boolean(effort), act: true, into: true }] : []),
    ...all.here.flatMap((a, i): Item[] => [
      { value: mark(a), label: `What ${NAMES[a].full} takes itself`, heading: `${NAMES[a].full}${a === 'claude' || a === 'codex' ? '' : ', less protected'}`, ...(i || levels.length ? { apart: true } : {}) },
      ...listOf(all.models[a]).map((it) => ({ ...it, value: mark(a, it.value.slice(PICK.length)) })),
    ]), ...steps,
  ];
  const shown = `${wants?.name ?? NAMES[all.pick].full}${effort && effortName(effort) ? ` · ${effortName(effort)}` : ''}`;
  const pick = async (v: string) => {
    if (v === LEVEL) { setAt(LEVEL); return; }
    if (v === PART) { setAt(null); return; }
    if (v.startsWith(SET_LEVEL)) { onWhy(''); try { setAll(await cairvio.wantEffort(all.pick, (v.slice(SET_LEVEL.length) || null) as Effort | null)); } catch (e) { onWhy(said(e)); } return; }
    if (v.startsWith(SETTINGS)) { onSettings(); return; }
    const words = v.slice(PICK.length), cut = words.indexOf(' '), agent = words.slice(0, cut) as Agent;
    onWhy('');
    try { await cairvio.pickAgent(agent); setAll(await cairvio.wantModel(agent, words.slice(cut + 1) || null)); } catch (e) { onWhy(said(e)); }
  };
  return <Menu label="Model for new work" items={items} value={at === LEVEL ? SET_LEVEL + (effort ?? '') : mark(all.pick, wants?.value)} className="quiet how model" onClosed={() => setAt(null)} onPick={(v) => void pick(v)}><span className="name">{shown}</span><Icon name="down" size={14} /></Menu>;
}
