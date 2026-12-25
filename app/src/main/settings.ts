import { ask, askings, before, drawn, extras, who } from '../engine/asking';
import { git, nameOf, namesIn } from '../engine/changes';
import { lookAtExtra, switchExtra } from '../engine/extras';
import { learnedOf } from '../engine/learned';
import { ASIDE } from '../engine/packages';
import { practiceAnswers, practiceLocal } from '../engine/practice';
import { advise, listInUse, presetsFor } from '../engine/presets';
import type { Reviewers } from '../engine/reviewer';
import { giveSteps, hasOwnList, keepList, markReady, ownSetups, pickable, useSetup } from '../engine/roles';
import type { Session } from '../engine/session';
import { readSettings, saveRules } from '../engine/settings';
import type { Store } from '../engine/store';
import { looksOf } from '../engine/taste';
import { isEffort, modelName, STEPS } from '../shared/agents';
import type { Agent, Agents, Job, Learned, Model, Phase, Plans, ReadyLists, Rules } from '../shared/types';
import type { Locals } from './agents';
import { oneLine } from './packages';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const PAID = ['claude', 'codex', 'antigravity'] as const;
const plansIn = (said: unknown): Plans => Object.fromEntries([...PAID, 'local' as const].flatMap((s) => { const v = (said as Plans | null)?.[s]; return v === 'normal' || v === 'large' ? [[s, v]] : []; }));

interface Needs {
  store: () => Store;
  open: Map<string, Session>;
  reviewers: Reviewers;
  locals: Locals;
  rolesFile: string;
  program: string;
  ownCairvio: (cwd: string, args: string[]) => Promise<string>;
  demo: boolean;
  known: (path: string) => string;
  mayChange: (path: string) => string;
  agents: () => Agents;
  modelsOf: (a: Agent) => Model[];
  learnCodex: () => Promise<unknown>;
}

function registerRoles(handle: Handle, n: Needs): void {
  const { store, open, reviewers, locals, rolesFile, program, demo, known, agents, modelsOf, learnCodex } = n;
  const canPick = () => pickable(rolesFile, agents().here, modelsOf);
  const isLocal = (m: { agent: Agent; id: string }) => (demo ? practiceLocal.of(m.agent) : locals.of(m.agent)).some((l) => l.value === m.id);
  const target = ({ agent, id }: { agent: Agent; id: string }) => ({ agent, id, local: isLocal({ agent, id }) });
  /** Work that is open goes on with the new list from its next helper on. */
  const relist = () => { for (const s of open.values()) void s.relist(); };
  /** What new work uses now. */
  const sessionModel = () => {
    const { pick, wants, models: all } = agents();
    const own = all[pick]?.find((m) => m.value === (wants[pick] ?? 'default'));
    const id = (own?.full ?? (own && own.value !== 'default' ? own.value : canPick().find((m) => m.agent === pick)?.id ?? '')).replace(/\[[^\]]*\]$/, '');
    return id ? target({ agent: pick, id }) : null;
  };
  const presets = async (project: string, said?: Plans, phase?: Phase): Promise<ReadyLists> => {
    known(project);
    await learnCodex();
    const { here } = agents(), can = canPick(), own = can.some(isLocal);
    const has = [...PAID.filter((s) => here.includes(s)), ...(own ? ['local' as const] : [])];
    // until the person says it, what is on the computer is the best guess
    const plans = said ? plansIn(said) : store().plans ?? Object.fromEntries(has.map((s) => [s, 'normal' as const]));
    const list = presetsFor(plans, can, isLocal);
    // no advice that leaves out what the person pays for, only because its models aren't known yet
    const unknown = PAID.filter((s) => plans[s] && here.includes(s) && !can.some((m) => m.agent === s && !isLocal(m)));
    const [who_, rules, files] = await Promise.all([demo ? practiceAnswers.who : who(project, program), readSettings(project).catch(() => null), git(project, ['ls-files']).then((o) => o.split('\n').length, () => 0)]);
    const now = listInUse(list, who_);
    return { plans, asked: Boolean(store().plans), chosen: demo || hasOwnList(rolesFile), here: has, list: [...list, ...(demo ? [] : ownSetups(rolesFile))], unknown, advised: unknown.length ? null : advise(list, plans, phase ?? rules?.rules.phase ?? 'prototype', files), ...(now ? { now } : {}) };
  };

  handle('settings-pickable', async () => { await learnCodex(); return canPick(); });
  handle('settings-presets', presets);
  handle('settings-preset', async (project: string, id: string, said?: Plans) => {
    const { list, plans } = await presets(project, said);
    const one = list.find((p) => p.id === id);
    if (!one) throw Error('This list doesn’t fit what you have anymore. Pick another one.');
    if (demo) practiceAnswers.who = one.steps.map((s) => ({ step: s.step, model: modelName(s.id), id: s.id, agent: s.agent }));
    else { keepList(rolesFile, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })); if (one.own) useSetup(rolesFile, one.id); else { giveSteps(rolesFile, Object.fromEntries(one.steps.map((s) => [s.step, target(s)])), null, true); markReady(rolesFile); } } // what the person made or changed is their own work, so it stays to go back to
    if (said) store().plans = plans;
    reviewers.forget();
    relist();
    return demo ? practiceAnswers.who : who(project, program);
  });
  handle('settings-give', (project: string, step: Job, to: { agent: Agent; id: string; effort?: string | null } | null) => {
    known(project);
    if (!STEPS.some(([s]) => s === step)) throw Error('Cairvio doesn’t know this step.');
    const picked = to && canPick().find((m) => m.agent === to.agent && m.id === to.id);
    if (to && !picked) throw Error('Cairvio doesn’t know this model.');
    const effort = to?.effort === null ? 'providerDefault' : isEffort(to?.effort) ? to.effort : undefined;
    if (demo) {
      const rest = practiceAnswers.who.filter((w) => w.step !== step);
      return practiceAnswers.who = picked ? [...rest, { step, model: modelName(picked.id), id: picked.id, agent: picked.agent, ...(effort && effort !== 'providerDefault' ? { effort } : {}) }] : rest;
    }
    giveSteps(rolesFile, { [step]: picked ? { ...target(picked), ...(effort ? { effort } : {}) } : null }, sessionModel());
    reviewers.forget();
    relist();
    return who(project, program);
  });
  handle('settings-who', (project: string) => (demo ? practiceAnswers.who : who(known(project), program)));
}

/** Settings, learned rules, model roles/presets, askings, and extras IPC endpoints. */
export function handleSettings(handle: Handle, n: Needs): void {
  const { store, program, ownCairvio, demo, known, mayChange } = n;
  handle('settings', (project: string) => readSettings(known(project)));
  handle('settings-save', async (project: string, rules: Rules, stamp: string) => { await saveRules(mayChange(project), rules, stamp); return readSettings(project); });
  handle('learned', async (project: string): Promise<Learned> => {
    const [found, names] = await Promise.all([learnedOf(known(project)), namesIn(project)]);
    const title = (id: string) => (id === ASIDE ? 'Newer versions of your packages' : id === 'map' ? 'The map of your app' : /^proposal \d+$/.test(id) ? `Proposal ${id.slice(9)} for the map` : nameOf(id.replace(/^card in /, ''), names));
    return { ...found, later: oneLine(store().asides(project)).map((a) => ({ ...a, name: title(a.id) })).sort((a, b) => b.at - a.at).slice(0, 8) };
  });
  handle('look-now', (project: string, id: string) => { for (const part of id === ASIDE ? store().asides(known(project)).map((a) => a.id).filter((a) => a.startsWith(ASIDE)) : [String(id)]) store().lookNow(known(project), part); });
  handle('looks', (project: string) => looksOf(known(project)));
  handle('settings-before', (project: string, phase: Phase) => (demo ? practiceAnswers.before(phase) : before(known(project), program, phase === 'production' ? phase : 'pilot')));
  registerRoles(handle, n);
  handle('askings', askings);
  handle('ask', (project: string, id: string) => (demo ? drawn(id, practiceAnswers.raw[id] ?? 'The practice project has no answer to this.') : ask(known(project), program, id)));
  handle('extras', (project: string) => (demo ? practiceAnswers.extras : extras(known(project), program)));
  handle('extra-look', (project: string, id: string, on: boolean) => (demo ? { files: ['cairvio.json', 'package.json'] } : lookAtExtra(ownCairvio, known(project), String(id), on === true)));
  handle('extra-switch', async (project: string, id: string, on: boolean) => {
    if (demo) return practiceAnswers.extras = practiceAnswers.extras.map((x) => (x.id === id ? { ...x, on: on === true } : x));
    const x = (await extras(mayChange(project), program)).find((e) => e.id === id);
    if (!x) throw Error('Cairvio doesn’t know this extra.');
    await switchExtra(ownCairvio, project, x.id, x.name, on === true);
    return extras(project, program);
  });
}
