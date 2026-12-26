import { useEffect, useState } from 'react';
import { AGENT_EFFORTS, effortName, NAMES } from '../shared/agents';
import type { Setting } from '../shared/spoken-set';
import type { Agent, Agents, Effort, Project, Rules } from '../shared/types';
import type { Done } from './hands';

const { cairvio } = window;
export const ON_OFF = [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }];
/** One that can be said. `set` gives back what it really is after that, read again from where it is kept. */
interface Sayable extends Setting { set: (to: string) => Promise<string> | string }

function agentSettings(now: Agents, setNow: (a: Agents) => void): Sayable[] {
  const { pick, here } = now, models = (now.models[pick] ?? []).filter((m) => m.value !== 'default'), levels = AGENT_EFFORTS[pick] ?? [];
  const keeps = (does: () => Promise<unknown>, read: (a: Agents) => string) => async () => { await does(); const a = await cairvio.agents(); setNow(a); return read(a); };
  return [
    ...(here.length > 1 ? [{ id: 'agent', name: 'New work goes to', also: ['new work', 'agent', 'the agent'], options: here.map((a) => ({ id: a, name: NAMES[a].full, also: [NAMES[a].short] })), now: pick, set: (to: string) => keeps(() => cairvio.pickAgent(to as Agent), (a) => a.pick)() }] : []),
    { id: 'asks', name: 'Ask before each step', also: ['asking before each step', 'ask first', 'asking first'], options: ON_OFF, now: now.asks ? 'on' : 'off', byHand: ['off'], set: (to) => keeps(() => cairvio.asks(to === 'on'), (a) => (a.asks ? 'on' : 'off'))() },
    ...(levels.length ? [{ id: 'effort', name: `Thinking of ${NAMES[pick].full}`, also: ['thinking', 'effort', 'thinking level'], options: [{ id: '', name: 'Default', also: ['normal'] }, ...levels.map((e) => ({ id: e, name: effortName(e)!, also: [e] }))], now: now.efforts?.[pick] ?? '', set: (to: string) => keeps(() => cairvio.wantEffort(pick, (to || null) as Effort | null), (a) => a.efforts?.[pick] ?? '')() }] : []),
    ...(models.length ? [{ id: 'model', name: `Model of ${NAMES[pick].full}`, also: ['model', 'the model'], options: [{ id: '', name: 'What it takes itself', also: ['default', 'normal'] }, ...models.map((m) => ({ id: m.value, name: m.name }))], now: now.wants[pick] ?? '', set: (to: string) => keeps(() => cairvio.wantModel(pick, to || null), (a) => a.wants[pick] ?? '')() }] : []),
  ];
}
const TALKS = [{ id: '', name: 'Everyday words', also: ['plain words', 'normal', 'simple words'] }, { id: 'technical', name: 'With some technical words', also: ['technical', 'technical words'] }, { id: 'detailed', name: 'With every detail', also: ['detailed', 'every detail'] }];
/** The ones kept elsewhere than with the agents. Each is read anew before it is set. */
async function otherSettings(project: Project): Promise<Sayable[]> {
  const [fits, read] = await Promise.all([cairvio.fits.alone().catch(() => null), cairvio.settings.read(project.path).catch(() => null)]);
  return [
    ...(fits === null ? [] : [{ id: 'suggests', name: 'Suggest one when it fits', also: ['suggest plugins', 'plugin suggestions', 'suggesting plugins'], options: ON_OFF, now: fits ? 'on' : 'off', set: async (to: string) => { await cairvio.fits.alone(to === 'on'); return await cairvio.fits.alone() ? 'on' : 'off'; } }]),
    ...(read && !read.why ? [{ id: 'replies', name: 'How it talks to you', also: ['how you talk to me', 'the way you talk', 'answers', 'replies'], options: TALKS, now: read.rules.replies ?? '', first: `It makes one commit in ${project.name}. Nothing is pushed.`, set: async (to: string) => {
      const fresh = await cairvio.settings.read(project.path);
      if (!fresh) throw Error('The settings of this project couldn’t be read.');
      const { replies: _was, ...rest } = fresh.rules;
      return (await cairvio.settings.save(project.path, { ...rest, ...(to ? { replies: to } : {}) } as Rules, fresh.stamp)).rules.replies ?? '';
    } }] : []),
  ];
}
/** What can be set by saying it. It goes the same way as the switch in Settings, and what is said back is what it became. */
export function useSettings(project: Project, ...own: Sayable[]) {
  const [others, setOthers] = useState<Sayable[]>([]);
  const [agents, setAgents] = useState<Agents | null>(null);
  useEffect(() => {
    let here = true;
    const read = () => { void cairvio.agents().then((a) => { if (here) setAgents(a); }, () => undefined); void otherSettings(project).then((l) => { if (here) setOthers(l); }); }, on = ['focus', 'settings-said'];
    read();
    for (const e of on) window.addEventListener(e, read);
    return () => { here = false; for (const e of on) window.removeEventListener(e, read); };
  }, [project.path]);
  const all = [...own, ...(agents ? agentSettings(agents, setAgents) : []), ...others];
  const set = async (what: string, to: string): Promise<Done> => {
    // it can have been changed in Settings meanwhile
    const fresh = await cairvio.agents(), it = [...own, ...agentSettings(fresh, setAgents), ...await otherSettings(project)].find((s) => s.id === what);
    if (!it) throw Error('That can’t be set here.');
    const name = (id: string) => it.options.find((o) => o.id === id)?.name ?? id, was = it.now;
    if (was === to) return { say: `${it.name}: ${name(to)} already` };
    const is = await it.set(to);
    if (is !== to) throw Error(`${it.name} is still ${name(is)}. It couldn’t be changed.`);
    window.dispatchEvent(new Event('settings-said'));
    return { say: `${it.name}: ${name(to)} now, it was ${name(was)}`, undo: async () => { await it.set(was); window.dispatchEvent(new Event('settings-said')); } };
  };
  return { all, set };
}
