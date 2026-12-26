import type { Mind } from './storm';

// The agents that can be called while something is made together, by the name of what they do. Typing and talking use this one list.

/** The roles that Cairvio brings. They are only the start: each can be changed, paused or taken out, and the person adds their own. */
export type Known = 'maker' | Mind | 'seller';
/** Who can be called: a role of Cairvio, or one that the person made up. */
export type Helper = Known | `own-${string}`;
/** What an agent is, in the words of the person or of Cairvio. */
export interface Words { name: string; does: string; /** How it talks. */ talks?: string; /** What it asks every time. */ asks?: string[] }
interface Brought { name: string; /** What it is called in a game. */ play?: string; /** In a list. */ short: string; does: string; /** Other words that people call it by. */ also: string[] }
/** The maker knows how the project is made, so it answers when nobody in particular is called. */
export const BROUGHT: Record<Known, Brought> = {
  maker: { name: 'Maker', short: 'Reads your project, and says what it takes', also: ['creator', 'builder', 'developer', 'engineer', 'programmer'], does: 'You know how things get made. Read the page of each marked part first, and its code where there is any. Say what it takes, which other parts it touches, and what is smart to do first. Say it when something is much more work than it looks, or much less.' },
  dreamer: { name: 'Dreamer', short: 'Takes it somewhere new', also: ['visionary'], does: 'You take it somewhere nobody expects: another rule, another feeling, a place that surprises. Be concrete, never vague, and stay inside what this project is.' },
  user: { name: 'User', play: 'Player', short: 'Thinks as someone using it', also: ['player', 'customer'], does: 'You are the one who will use this. Say what you would do there, what is unclear, and what would make you come back to it.' },
  doubter: { name: 'Doubter', short: 'Finds what goes wrong, and a way out', also: ['critic', 'skeptic', 'sceptic'], does: 'You see what will be boring, unclear or too much work. Never only complain: name the weak spot, then the way out.' },
  seller: { name: 'Salesperson', short: 'Says what makes somebody want it', also: ['salesman', 'saleswoman', 'sales person', 'seller', 'sales', 'marketer'], does: 'You think about the people who don’t know this yet: who wants it, what makes them stop and look, and what you show them first. Promise only what is in the project now; what is still a plan you call a plan. Never make up numbers, reviews or users.' },
};
export const KNOWN = Object.keys(BROUGHT) as readonly Known[];
export const HOW = ['quick', 'deep'] as const;
/** The colours that Claude Code knows for an agent, in the order they are given out: those of Cairvio's own agents come last. */
export const COLOURS = ['blue', 'yellow', 'red', 'purple', 'cyan', 'pink', 'orange', 'green'] as const;
export type Colour = (typeof COLOURS)[number];
/** One agent of the team. Its words are missing when it is as Cairvio brings it. */
export interface Member extends Partial<Words> {
  id: Helper;
  colour?: Colour;
  /** Where its words are kept: in this project, or for all projects of the person. Missing: in the team itself, or nowhere. */
  where?: 'project' | 'mine';
  /** The parts it looks after, by key. */
  after: string[];
  /** Left out: as Cairvio picks it. */
  how?: (typeof HOW)[number];
  /** It stays in the team, and isn't called for now. */
  paused?: true;
  /** It was taken out. Its name stays, for what it said before. */
  gone?: true;
  /** It is only gone here: its file isn't on this computer. */
  lost?: true;
}
export type Team = readonly Member[];
/** Until the person changes something, everybody is there. */
export const FIRST_TEAM: Team = KNOWN.map((id) => ({ id, after: [] }));
export interface Role { id: Helper; name: string; does: string; also: string[] }
export const isKnown = (v: unknown): v is Known => (KNOWN as readonly unknown[]).includes(v);
export const isHelper = (v: unknown): v is Helper => isKnown(v) || (typeof v === 'string' && /^own-[a-z0-9-]{1,40}$/.test(v));
/** Every word that calls somebody Cairvio brings, so nobody else can have it. */
export const TAKEN_NAMES: ReadonlySet<string> = new Set(KNOWN.flatMap((id) => [id, BROUGHT[id].name.toLowerCase(), ...BROUGHT[id].also]));
const own = (h: Helper, team: Team) => team.find((m) => m.id === h);
/** The name alone, as it is said when somebody is called. `play`: it is a game, where the user is a player. */
export const callName = (h: Helper, play: boolean, team: Team = []) => own(h, team)?.name ?? (isKnown(h) ? (play && BROUGHT[h].play) || BROUGHT[h].name : 'Somebody who left');
/** It still has the name that Cairvio gave it, and that one is a word like any other. */
const plain = (h: Helper, team: Team) => isKnown(h) && !own(h, team)?.name;
export const helperName = (h: Helper, play: boolean, team: Team = []) => (plain(h, team) ? `The ${callName(h, play).toLowerCase()}` : callName(h, play, team));
/** The name in the middle of a sentence. One that the person made up stays as they wrote it. */
export const helperIn = (h: Helper, play: boolean, team: Team = []) => (plain(h, team) ? `the ${callName(h, play).toLowerCase()}` : callName(h, play, team));
export const helperDoes = (h: Helper, team: Team = []) => own(h, team)?.does ?? (isKnown(h) ? BROUGHT[h].short : '');
/** All of its words, to change them or to give them to the agent itself. */
export const wordsOf = (h: Helper, play: boolean, team: Team = []): Words => { const m = own(h, team); return { name: callName(h, play, team), does: m?.does ?? (isKnown(h) ? BROUGHT[h].does : ''), ...(m?.talks ? { talks: m.talks } : {}), ...(m?.asks?.length ? { asks: m.asks } : {}) }; };
/** What the agent itself reads about its role. */
export const roleSays = (h: Helper, team: Team) => { const { does, talks, asks } = wordsOf(h, false, team), end = (t: string) => t.trim().replace(/([^.!?])$/, '$1.'); return [isKnown(h) ? end(does) : `What you do: ${end(does)}`, talks && `How you talk: ${end(talks)}`, asks?.length && `What you always want to know: ${asks.map(end).join(' ')} Say what the project already answers, and ask at most one of the others.`].filter(Boolean).join(' '); };
export const here = (team: Team) => team.filter((m) => !m.gone);
/** Those who can be called now. */
export const awake = (team: Team) => here(team).filter((m) => !m.paused);
const roleOf = (id: Helper, play: boolean, team: Team): Role => ({ id, name: callName(id, play, team), does: helperDoes(id, team), also: isKnown(id) ? BROUGHT[id].also : [] });
export const rolesNow = (play: boolean, team: Team = FIRST_TEAM): Role[] => awake(team).map((m) => roleOf(m.id, play, team));
/** Also those who are paused. */
export const rolesAll = (play: boolean, team: Team): Role[] => here(team).map((m) => roleOf(m.id, play, team));
/** Who looks after a part, or else the maker. */
export const askedFirst = (on: readonly string[], team: Team): Helper => awake(team).find((m) => on.some((k) => m.after.includes(k)))?.id ?? 'maker';

/** Behind a name without a comma one of these has to come: "User needs an account" calls nobody. */
const ASKS = 'please|can you|could you|would you|will you|help me|give (?:me|us|your)|look at|take a look|tell me|show me|what do you|what would you|how would you';
const literal = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
/** Who is called at the start of what somebody says, and what is asked of them. Null: nobody. */
export function calledIn(text: string, team: Team = FIRST_TEAM): { role: Helper; words: string } | null {
  const said = text.trim(), names = awake(team).flatMap(({ id }) => [...new Set([callName(id, false, team), callName(id, true, team), ...(isKnown(id) ? BROUGHT[id].also : [])])].map((n) => ({ id, n }))).sort((a, b) => b.n.length - a.n.length);
  for (const { id, n } of names) {
    const m = new RegExp(`^(?:(?:hey|hi|ok|okay)[ ,]+)?(?:(?:ask|call)(?: in)? )?@?(?:the |my )?${literal(n)}(?:\\s*[,:]\\s*|\\s+(?=(?:${ASKS})\\b)|(?<=^(?:ask|call)\\b.*|@.*)\\s+|\\s*$)`, 'i').exec(said);
    if (m) return { role: id, words: said.slice(m[0].length).trim() };
  }
  return null;
}
