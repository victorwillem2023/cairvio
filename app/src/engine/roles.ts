import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { EFFORT_RANK, effectiveConfig, validate } from '../../../payload/workflow/tools/lib/modelconfig.mjs';
import { agentOf } from '../../../payload/workflow/tools/lib/modelroute.mjs';
import { modelName as named } from '../shared/agents';
import type { Agent, Effort, Model, Pickable, ReadyList, Job } from '../shared/types';
import { saveFile } from './save';

// Who plans, designs, builds and reviews. It stands in the person's own settings of Cairvio, for all their projects, where /models writes it too.

type Maps = Record<string, string>;
interface Role { model: string; effort: string; agent?: string; opencode?: string; pi?: string; local?: boolean; available?: boolean; [more: string]: unknown }
interface Layer { assignments?: Maps; overrides?: Maps }
interface Doc extends Layer { models?: Record<string, Role>; profiles?: Record<string, Layer>; defaultProfile?: string; localCoding?: { maxEffort?: string }; [more: string]: unknown }

/** What the window calls a step, in Cairvio's own words. The first is what the window shows, and the others go along with it. */
export const GROUPS: Record<Job, { tasks: string[]; stages: string[] }> = {
  plan: { tasks: ['spec', 'arch', 'work'], stages: [] },
  design: { tasks: ['ui'], stages: ['designBoard', 'browserIteration'] },
  build: { tasks: ['build', 'debug'], stages: ['repair', 'escalation'] },
  hard: { tasks: [], stages: ['complexBuild'] },
  review: { tasks: ['review'], stages: ['independentReview'] },
  small: { tasks: ['next', 'idea', 'docs', 'check', 'lesson', 'plugin', 'tidy'], stages: [] },
};
/** What Claude has, until its first session here says so itself. */
const CLAUDE = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'];
/** Antigravity names its models only in a session, so these stand ready before the first. */
const GEMINI = ['gemini-4-carbon', 'gemini-4-neon', 'gemini-4-helium', 'gemini-4-hydrogen'];
const NAME = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;

/** The part of the file that says who does what, as Cairvio itself checks it. */
const routing = ({ models, assignments = {}, overrides = {}, defaultProfile, profiles, retry, localCoding }: Doc) => ({
  models: models ?? {}, assignments, overrides, ...(defaultProfile ? { defaultProfile } : {}), ...(profiles && Object.keys(profiles).length ? { profiles } : {}), ...(retry ? { retry } : {}), ...(localCoding ? { localCoding } : {}),
});
function read(file: string): Doc {
  if (!existsSync(file)) return {};
  let doc: unknown;
  try { doc = JSON.parse(readFileSync(file, 'utf8')); } catch { /* said below */ }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error(`Your settings of Cairvio can’t be read, so nothing was changed. Ask your agent to look at .cairvio/${basename(file)} in your own folder.`);
  return doc as Doc;
}
const idOf = (agent: Agent, m: Model) => {
  if (agent === 'opencode' || agent === 'pi') return m.value;
  return (m.full ?? m.value).replace(/\[[^\]]*\]$/, '');
};
const refOf = (r: Role) => (agentOf(r) === 'pi' ? r.pi : agentOf(r) === 'opencode' ? r.opencode : undefined) ?? r.model;

/** What can be picked for a step: what each agent offered, and what the person's own settings name already. */
export function pickable(file: string, here: Agent[], offered: (a: Agent) => Model[]): Pickable[] {
  let own: Role[] = [];
  try { own = Object.values(read(file).models ?? {}).filter((r) => r?.available !== false && typeof r?.model === 'string'); } catch { /* then only what the agents offer */ }
  return here.flatMap((agent) => {
    const all = new Map<string, Pickable>();
    const add = (id: string, name: string) => { if (NAME.test(id) && !all.has(id)) all.set(id, { agent, id, name }); };
    // what an agent takes itself is often its strongest, and then it isn't listed under its own name
    for (const m of offered(agent)) if (m.value !== 'default' || m.full) add(idOf(agent, m), m.full && (agent === 'claude' || m.value === 'default') ? named(idOf(agent, m)) : m.name);
    for (const r of own) if (agentOf(r) === agent) add(refOf(r), named(r.model));
    if (agent === 'claude' && !offered(agent).length) for (const id of CLAUDE) add(id, named(id));
    if (agent === 'antigravity') for (const id of GEMINI) add(id, named(id));
    return [...all.values()];
  });
}

interface Target { agent: Agent; id: string; local?: boolean; effort?: Effort | 'providerDefault' }
const save = (file: string, doc: Doc) => {
  try { validate(routing(doc)); } catch (e) { throw Error(`Cairvio didn’t take this, so nothing was changed: ${(e as Error).message}`); }
  saveFile(file, `${JSON.stringify({ ...(doc.schemaVersion === undefined ? { schemaVersion: 1 } : {}), ...doc }, null, 2)}\n`);
};
/** Where the lists go that someone had beside the one in use, from when Cairvio still had several. */
const setupsIn = (file: string) => join(dirname(file), 'config.setups.json');
/** One list on its own: everything that belongs to it, so it can come back just as it was. */
const listOf = ({ models, assignments, overrides, retry, localCoding }: Doc): Doc => ({ models: models ?? {}, assignments: assignments ?? {}, overrides: overrides ?? {}, ...(retry ? { retry } : {}), ...(localCoding ? { localCoding } : {}) });
interface Kept { profiles?: Record<string, Doc>; /** The list as a ready one last wrote it, which needs no copy. */ ready?: Doc }
/** Throws when the file is there and can't be read: writing it anew would lose what is in it. */
const kept = (file: string) => read(setupsIn(file)) as Kept;
const keptIn = (file: string): Record<string, Doc> => kept(file).profiles ?? {};
const keep = (file: string, more: Kept) => { const was = kept(file); saveFile(setupsIn(file), `${JSON.stringify({ ...was, ...more, profiles: { ...was.profiles, ...more.profiles } }, null, 2)}\n`); };
/** Makes one list of it: the setup in use. The others are kept beside it, to pick as a preset. */
function oneList(file: string, doc: Doc): Doc {
  if (!doc.profiles) return doc;
  if (!Object.keys(doc.profiles).length) { const { profiles: _none, defaultProfile: _no, ...rest } = doc; return rest; }
  try { validate(routing(doc)); } catch (e) { throw Error(`Your own list of models isn’t right, so nothing was changed: ${(e as Error).message}`); }
  keep(file, { profiles: Object.fromEntries(Object.keys(doc.profiles).map((name) => [name, listOf(effectiveConfig(routing(doc), name) as Doc)])) });
  const { profiles: _several, defaultProfile: _one, ...rest } = doc;
  return { ...rest, ...effectiveConfig(routing(doc)) } as Doc;
}
/** What makes a list what it is: who does what, and those models as they are set. */
const says = (d: Doc) => {
  const { models = {}, ...rest } = listOf(d), used = new Set([...Object.values(rest.assignments!), ...Object.values(rest.overrides!)]);
  return [rest, Object.fromEntries(Object.entries(models).filter(([r]) => used.has(r)))];
};
/** Notes that a ready list was just written, so only what the person changes after it is kept. */
export const markReady = (file: string) => keep(file, { ready: listOf(read(file)) });
/** Keeps the list in use before another takes its place, unless it is kept already. `day`: how it is named. */
export function keepList(file: string, day: string): void {
  const doc = read(file), { profiles: before = {}, ready } = kept(file); // read first, so nothing changes when it can't be
  if (Object.keys(doc.profiles ?? {}).length || !hasOwnList(file)) return; // several setups are kept as soon as they become one
  if ([...Object.values(before), ...(ready ? [ready] : [])].some((k) => isDeepStrictEqual(says(k), says(doc)))) return;
  let name = `Yours of ${day}`;
  for (let n = 2; Object.hasOwn(before, name); n++) name = `Yours of ${day}, ${n}`;
  keep(file, { profiles: { [name]: listOf(doc) } });
}
/** The lists the person had before, as presets. The one in use isn't among them while it still has others beside it. */
export function ownSetups(file: string): ReadyList[] {
  const found = new Map<string, Doc>();
  try { for (const [name, own] of Object.entries(keptIn(file))) found.set(name, own); } catch { /* said as soon as something would be written there */ }
  try {
    const doc = read(file);
    for (const name of Object.keys(doc.profiles ?? {})) if (name !== doc.defaultProfile) found.set(name, effectiveConfig(routing(doc), name) as Doc);
  } catch { /* a list that isn't right can't be offered */ }
  return [...found].filter(([, own]) => own && typeof own === 'object').map(([name, { models = {}, assignments = {}, overrides = {} }]) => ({
    id: `own ${name}`, name, about: 'A list you had before', own: true as const,
    steps: (Object.keys(GROUPS) as Job[]).flatMap((step) => { const r = [...GROUPS[step].tasks.map((t) => assignments[t]), ...(GROUPS[step].tasks.length ? [] : GROUPS[step].stages.map((s) => overrides[s]))].map((role) => models[role ?? '']).find(Boolean), agent = r && (agentOf(r) as Agent | undefined); return r && agent ? [{ step, agent, id: refOf(r), name: named(r.model) }] : []; }),
  }));
}
/** Puts such a list back, just as it was. */
export function useSetup(file: string, id: string): void {
  const doc = oneList(file, structuredClone(read(file))), own = keptIn(file)[id.replace(/^own /, '')];
  if (!own) throw Error('This list isn’t there anymore.');
  const { retry: _r, localCoding: _l, ...rest } = doc;
  // a model that only the other list knew stays, unless this one has limits for models on this computer that it was never set up for
  const others = Object.fromEntries(Object.entries(doc.models ?? {}).filter(([, m]) => !(m.local && own.localCoding)));
  save(file, { ...rest, ...listOf({ ...own, models: { ...others, ...own.models } }) });
}
/** Whether the person has a list of their own. */
export function hasOwnList(file: string): boolean {
  try { const { assignments, profiles } = read(file); return Object.keys(profiles ?? {}).length > 0 || Object.keys(assignments ?? {}).length > 0; } catch { return true; }
}

/**
 * Gives steps to models, or back to the model of the session (null). A step goes as a whole, so nothing of it stays with a model the
 * person doesn't see. `now`: what sessions use today; Cairvio wants to know who builds before it takes any other choice.
 */
export function giveSteps(file: string, picks: Partial<Record<Job, Target | null>>, now: Target | null, ready = false): void {
  const doc = oneList(file, structuredClone(read(file)));
  const models = (doc.models ??= {}), assignments = (doc.assignments ??= {}), overrides = (doc.overrides ??= {});
  // the model as this step has it now, or else (and in a ready list) as it thinks hardest: one set to think little was meant for something small
  const rank = (r: Role) => EFFORT_RANK[r.effort === 'providerDefault' || !r.effort ? 'high' : r.effort] ?? 0;
  const roleFor = ({ agent, id, local, effort: want }: Target, step: Job) => {
    if (!NAME.test(id)) throw Error('Cairvio doesn’t know this model.');
    const has = Object.entries(models).filter(([, r]) => r.available !== false && agentOf(r) === agent && refOf(r) === id).sort(([, a], [, b]) => rank(b) - rank(a));
    if (want) {
      const same = has.find(([, r]) => (r.effort || 'providerDefault') === want);
      if (same) return same[0];
    } else {
      const mine = ready ? undefined : has.find(([role]) => role === assignments[GROUPS[step].tasks.find((t) => assignments[t]) ?? '']);
      if (mine) return mine[0];
      if (has[0] && (local || rank(has[0][1]) >= EFFORT_RANK.medium!)) return has[0][0];
    }
    const free = (n: number): string => { const name = `${id.split('/').at(-1)!.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || agent}${n > 1 ? `-${n}` : ''}`; return Object.hasOwn(models, name) || name === 'opposite' ? free(n + 1) : name; };
    const name = free(1), most = doc.localCoding?.maxEffort;
    if (local && most && agent === 'opencode') throw Error('Your settings limit how hard a model on this computer may think, and Cairvio doesn’t know how OpenCode does that for this one. Pick it under Pi, or let your agent set it up with /models.');
    const effort = want ?? (!local || !most ? 'providerDefault' : EFFORT_RANK[most]! < EFFORT_RANK.medium! ? most : 'medium');
    models[name] = { model: id.split('/').at(-1)!, agent, effort, ...(agent === 'opencode' ? { opencode: id } : agent === 'pi' ? { pi: id } : {}), ...(local ? { local: true } : {}) };
    return name;
  };
  if (!picks.build && !assignments.build) { if (!now) throw Error('Pick who builds first.'); assignments.build = roleFor(now, 'build'); }
  for (const [step, to] of Object.entries(picks) as [Job, Target | null][]) {
    const { tasks, stages } = GROUPS[step];
    if (!to && step === 'build') throw Error('Pick a model for it: Cairvio wants to know who builds.');
    const role = to && roleFor(to, step);
    for (const t of tasks) if (role) assignments[t] = role; else delete assignments[t];
    for (const s of stages) if (role && (overrides[s] || !tasks.length)) overrides[s] = role; else delete overrides[s];
  }
  save(file, doc);
}
