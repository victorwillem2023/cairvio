import type { Listed } from '../shared/offers';
import type { Setting } from '../shared/spoken-set';
import { plainWords } from '../shared/sounds-like';
import type { Do, Scene } from '../shared/spoken';
import { bareStep } from '../shared/spoken-steps';
import { next, pick, type Asks, type Next } from '../shared/talking';
import { theBox } from './callin';
import { handsNow } from './hands';
import { offers } from './offers';

// What Cairvio says back: the question that is open, and what can be pressed under it.

/** A press on Clear asks first, like the words do. */
export const CLEAR: Next = { then: 'ask', asks: { ask: 'sure', all: [{ do: 'clear' }], hard: false } };
const setSure = (d: Extract<Do, { do: 'set' }>, sets: Setting[]) => { const s = sets.find((x) => x.id === d.what); return s?.first ? `Set “${s.name}” to “${s.options.find((o) => o.id === d.to)?.name ?? d.to}”? ${s.first}` : ''; };
/** More than one at once is one question: “Remove these 3 notes?” */
function dropSure(ids: string[], name: (id: string) => string, kind: (id: string) => string): string {
  if (ids.length < 2) return ids[0] ? `Remove ${name(ids[0])}?` : '';
  const kinds = new Set(ids.map(kind)), all = ids.map(name);
  return kinds.size === 1 ? `Remove these ${ids.length} ${[...kinds][0]!}s?` : `Remove these ${ids.length}: ${all.slice(0, -1).join(', ')} and ${all.at(-1)!}?`;
}
const useSure = (d: Extract<Do, { do: 'use' }>, offered: Listed[]) => { const o = offered.find((x) => x.full === d.name) ?? offers.all().find((x) => x.full === d.name); return !o ? `Do “${d.name}”?` : o.from === 'program' ? `Let ${o.owner} do “${o.name.replace(/[_-]+/g, ' ')}”?${o.cost ? ` (${o.cost})` : ''}` : `${o.description.replace(/[.?!]+$/, '')}?`; };
/** The explicit spoken confirmation shown under a hard ask. */
export const hardHint = (all: Do[]) => `Yes, ${all.some((d) => d.do === 'drop') ? 'remove' : all.some((d) => d.do === 'send') ? 'send' : all.some((d) => d.do === 'press') ? 'press' : 'run'} it`;
/** What Cairvio asks before it does this. */
export const asksSure = (all: Do[], name: (id: string) => string, sets: Setting[] = [], kind: (id: string) => string = () => 'thing', offered: Listed[] = []) => [dropSure(all.flatMap((d) => (d.do === 'drop' ? [d.on] : [])), name, kind), ...all.map((d) => (d.do === 'set' ? setSure(d, sets) : d.do === 'use' ? useSure(d, offered) : d.do === 'press' ? `Press ${name(d.on)}?` : d.do === 'window' ? 'Close Cairvio?' : d.do === 'send' ? 'Send your prompt?' : d.do === 'clear' ? 'Clear your prompt?' : d.do === 'card' ? `Make this card? “${d.text}”` : d.do === 'try' ? `I don’t have a button for that. Shall I let the maker try? “${d.text}”` : d.do === 'part' ? `Make a new part called “${d.text}”?` : d.do === 'idea' ? `Keep “${d.text}” as an idea?` : ''))].filter(Boolean).join(' ');

export interface Choice { id: string; label: string; main?: true; to: Next }
export interface Shown { heard: string; says?: string; tone?: 'no' | 'busy'; undo?: true; /** Words went into the prompt, so they can be cleared. */ typed?: true; asks?: Asks; /** The nearest thing that can be done. */ instead?: string; /** What wasn’t done, and why. */ left?: string; /** Claude couldn’t be reached, and why. */ alone?: string; /** Cairvio can't do it yet, so it can be kept as a wish. */ wish?: true }
/** `kindOf`: what sort of thing it is, in one word. */
export function answersFor({ scene, nameOf, kindOf }: { scene: () => Scene; nameOf: (id: string) => string; kindOf: (id: string) => string }) {
  /** What can be pressed under an answer, in the window and on the phone alike. */
  const choices = ({ heard, asks, undo, typed, instead, wish }: Shown): Choice[] => {
    const order = (id: string, label: string, ...all: Do[]): Choice => ({ id, label, to: { then: 'do', all, ...(asks?.rest ? { rest: asks.rest } : {}) } }), no = (label: string): Choice => ({ id: 'no', label, to: { then: 'let go', ...(asks?.rest ? { rest: asks.rest } : {}) } });
    const after = undo ? [order('undo', 'Undo', { do: 'undo' })] : [];
    if (asks?.ask === 'which') return [...asks.of.map((n) => ({ id: `pick ${n.id}`, label: n.show ?? n.name, to: pick(n.id, scene(), asks) })), ...(asks.none && theBox() ? [order('type', 'Add it to my prompt', { do: 'type', text: heard })] : []), no('None')];
    if (asks?.ask === 'sure') return [{ ...order('yes', 'Yes', ...asks.all), main: true }, ...(asks.all[0]?.do === 'part' && !asks.all[1] && handsNow()?.can.draw ? [order('draw', 'Draw it instead', { do: 'draw', text: asks.all[0].text })] : []), no('No')];
    if (asks?.ask === 'free') {
      const can = handsNow()?.can, { about, text } = asks;
      return [...(theBox() ? [{ ...order('type', 'Add it to my prompt', { do: 'type', text }), main: true as const }] : []), ...(about && can?.ring ? [order('ring', `Circle ${nameOf(about)}`, { do: 'ring', on: [about] })] : []), ...(about && can?.note ? [order('note', `Put it on ${nameOf(about)} as a note`, { do: 'note', on: about, text })] : []), ...(can?.idea ? [order('idea', 'Keep it as an idea', { do: 'idea', text })] : []), no('Never mind')];
    }
    if (asks?.ask === 'open') return [...asks.of.map((n) => ({ id: `say ${n.id}`, label: n.show ?? n.name, to: { then: 'say' as const, text: n.show ?? n.name } })), ...(!asks.of.length && theBox() ? [order('type', 'Add it to my prompt', { do: 'type', text: heard })] : []), no('Never mind')];
    if (asks) return [no('Never mind')];
    return [...after, ...(wish ? [order('wish', 'Keep it as a wish', { do: 'remark', text: heard })] : []), ...(typed ? [{ id: 'clear', label: 'Clear all', to: CLEAR }] : []), ...(instead ? [{ id: 'instead', label: `Try “${instead}”`, to: next(instead, scene(), null) }] : [])];
  };
  /** The words of the question that is open. */
  const question = ({ asks, heard }: Shown): string => (!asks ? '' : asks.ask === 'which' ? (asks.none ? `I see nothing called “${asks.name}”. Did you mean one of these?` : asks.unsure ? 'Did you mean this?' : 'Which one?') : asks.ask === 'sure' ? (asks.say ? `Did you mean “${asks.say}”?` : '') || asksSure(asks.all, nameOf, scene().settings, kindOf, scene().offers) : asks.ask === 'more' || asks.ask === 'open' ? asks.say : `${plainWords(asks.text).join() === plainWords(heard).join() ? 'I don’t know what to do with that' : `I don’t know what to do with “${bareStep(asks.text)}”`}.${theBox() ? ' Is it for your prompt?' : ''}`);
  return { choices, question };
}
