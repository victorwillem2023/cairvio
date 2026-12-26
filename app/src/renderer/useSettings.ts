import { useEffect, useState } from 'react';
import { AGENT_EFFORTS, effortName, NAMES } from '../shared/agents';
import type { Setting } from '../shared/spoken-set';
import type { Agent, Agents, Effort } from '../shared/types';
import type { Done } from './hands';

const { cairvio } = window;
export const ON_OFF = [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }];
/** One that can be said. `set` gives back what it really is after that, read again from where it is kept. */
interface Sayable extends Setting { set: (to: string) => Promise<string> | string }

function agentSettings(now: Agents, setNow: (a: Agents) => void): Sayable[] {
  const { pick, here } = now, levels = AGENT_EFFORTS[pick] ?? [];
  const keeps = (does: () => Promise<unknown>, read: (a: Agents) => string) => async () => { await does(); const a = await cairvio.agents(); setNow(a); return read(a); };
  return [
    ...(here.length > 1 ? [{ id: 'agent', name: 'New work goes to', also: ['new work', 'agent', 'the agent'], options: here.map((a) => ({ id: a, name: NAMES[a].full, also: [NAMES[a].short] })), now: pick, set: (to: string) => keeps(() => cairvio.pickAgent(to as Agent), (a) => a.pick)() }] : []),
    { id: 'asks', name: 'Ask before each step', also: ['asking before each step', 'ask first', 'asking first'], options: ON_OFF, now: now.asks ? 'on' : 'off', byHand: ['off'], set: (to) => keeps(() => cairvio.asks(to === 'on'), (a) => (a.asks ? 'on' : 'off'))() },
    ...(levels.length ? [{ id: 'effort', name: `Thinking of ${NAMES[pick].full}`, also: ['thinking', 'effort', 'thinking level'], options: [{ id: '', name: 'Default', also: ['normal'] }, ...levels.map((e) => ({ id: e, name: effortName(e)!, also: [e] }))], now: now.efforts?.[pick] ?? '', set: (to: string) => keeps(() => cairvio.wantEffort(pick, (to || null) as Effort | null), (a) => a.efforts?.[pick] ?? '')() }] : []),
  ];
}
/** What can be set by saying it. It goes the same way as the switch in Settings, and what is said back is what it became. */
export function useSettings(...own: Sayable[]) {
  const [agents, setAgents] = useState<Agents | null>(null);
  useEffect(() => { const read = () => void cairvio.agents().then(setAgents, () => undefined); read(); window.addEventListener('focus', read); return () => window.removeEventListener('focus', read); }, []);
  const all = [...own, ...(agents ? agentSettings(agents, setAgents) : [])];
  const set = async (what: string, to: string): Promise<Done> => {
    // it can have been changed in Settings meanwhile
    const fresh = await cairvio.agents(), it = [...own, ...agentSettings(fresh, setAgents)].find((s) => s.id === what);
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
