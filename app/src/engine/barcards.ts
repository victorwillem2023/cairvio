import type { BarCard, ChatCard, SessionInfo } from '../shared/types';
import { shortTitle, startsWhen } from '../shared/followup';
import type { Said } from './atop';

// Something big that the person asks for in the bar on top of Godot becomes a card, and is made in a copy of the game while they stay there.

export interface Big { title: string; make: string }
const line = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
/** What the quick one finds too big for the open level. Null when it did something itself, or when it can't be read: then it goes on as before. */
export function bigIn({ card, changes }: Pick<Said, 'card' | 'changes'>): Big | null {
  const title = line(card?.title, 80), make = line(card?.make, 1000);
  return title && make && !changes.length ? { title, make } : null;
}

/** As a card of the talk, after the yes. `game`: the folder of the open game, which has to be on main before a copy of it can hold everything. */
export const cardOf = (id: string, { title, make }: Big, words: string, game: string): ChatCard => ({
  id, title, button: 'board', kind: 'feature', asked: { game },
  blocks: [{ is: 'text', say: make }, { is: 'text', say: `Asked in Godot: “${words.replace(/\s+/g, ' ').trim().slice(0, 1000)}”` }],
});

/** The one line in the bar about these cards: first what needs the person, then the newest. `plan`: whether that talk asks for a yes to its plan. */
export function barCard(from: SessionInfo, sessions: SessionInfo[], plan: (session: string) => boolean, away: (key: string) => boolean = () => false): BarCard | null {
  const all = (from.cards ?? []).filter((c) => c.asked?.game && c.choice !== 'no').flatMap((c): BarCard[] => {
    const name = `“${shortTitle(c.title)}”`, on = (state: BarCard['state'], text: string, into?: string) => [{ id: c.id, state, text, ...(into ? { into } : {}) }];
    if (!c.into) return on('waits', !c.waits ? `${name} goes on your board.` : c.waits.for === 'work' && c.waits.name === from.title ? `${name} starts once your game as it is now is committed, so its copy has everything.` : `${name} is on your board. ${startsWhen(c.waits, from.title)}`);
    const its = sessions.find((s) => s.id === c.into);
    if (!its || its.closed || its.stages.includes('commit')) return [];
    if (its.state === 'working') return on('busy', `${name} is being worked on in its own copy. This one stays as it is.`, its.id);
    if (its.state === 'needs-you' && its.due === 'commit') return on('ready', `${name} is ready to try. It comes up in this place, and you can switch back.`, its.id);
    return plan(its.id) ? on('plan', `${name} has a plan for you.`, its.id) : on('asks', its.state === 'needs-you' ? `${name} needs an answer from you.` : `${name} stands still. Its chat says why.`, its.id);
  }).filter((c) => !away(`${c.id} ${c.state}`)).reverse();
  return all.find((c) => c.state !== 'busy' && c.state !== 'waits') ?? all[0] ?? null;
}
