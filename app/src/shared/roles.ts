import { MIND_DOES, MINDS, mindName, type Mind } from './storm';

// The agents that can be called while something is made together, by the name of what they do. Typing and talking use this one list.

/** The roles that Cairvio brings. */
export type Known = 'maker' | Mind | 'seller';
/** Who can be called: a role of Cairvio, or one that the person made up. */
export type Helper = Known | `own-${string}`;
/** The maker knows how the project is made, so it answers when nobody in particular is called. */
export const KNOWN: readonly Known[] = ['maker', ...MINDS, 'seller'];
export const HOW = ['quick', 'deep'] as const;
/** One agent of the team. */
export interface Member {
  id: Helper;
  /** Only for a role of their own: how it is called, and what it does. */
  name?: string; does?: string;
  /** The parts it looks after, by key. */
  after: string[];
  /** Left out: as Cairvio picks it. */
  how?: (typeof HOW)[number];
  /** It was taken out. Its name stays, for what it said before. */
  gone?: true;
}
export type Team = readonly Member[];
/** Until the person changes something, everybody is there. */
export const FIRST_TEAM: Team = KNOWN.map((id) => ({ id, after: [] }));
export interface Role { id: Helper; name: string; does: string; /** Other words that people call it by. */ also: string[] }
const ALSO: Record<Known, string[]> = {
  maker: ['creator', 'builder', 'developer', 'engineer', 'programmer'], dreamer: ['visionary'], user: ['player', 'customer'], doubter: ['critic', 'skeptic', 'sceptic'],
  seller: ['salesman', 'saleswoman', 'sales person', 'seller', 'sales', 'marketer'],
};
export const isKnown = (v: unknown): v is Known => (KNOWN as readonly unknown[]).includes(v);
export const isHelper = (v: unknown): v is Helper => isKnown(v) || (typeof v === 'string' && /^own-[a-z0-9-]{1,40}$/.test(v));
/** Every word that calls somebody Cairvio brings, so nobody else can have it. */
export const TAKEN_NAMES: ReadonlySet<string> = new Set([...KNOWN.flatMap((id) => ALSO[id]), 'maker', 'user', 'dreamer', 'doubter', 'salesperson']);
const own = (h: Helper, team: Team) => team.find((m) => m.id === h);
/** `play`: it is a game, where the user is a player. */
export const helperName = (h: Helper, play: boolean, team: Team = []) => (h === 'maker' ? 'The maker' : h === 'seller' ? 'The salesperson' : isKnown(h) ? mindName(h, play) : own(h, team)?.name ?? 'Somebody who left');
/** The name in the middle of a sentence. One that the person made up stays as they wrote it. */
export const helperIn = (h: Helper, play: boolean, team: Team = []) => { const name = helperName(h, play, team); return isKnown(h) ? name.charAt(0).toLowerCase() + name.slice(1) : name; };
export const helperDoes = (h: Helper, team: Team = []) => (h === 'maker' ? 'Reads your project, and says what it takes' : h === 'seller' ? 'Says what makes somebody want it' : isKnown(h) ? MIND_DOES[h] : own(h, team)?.does ?? '');
/** The name alone, as it is said when somebody is called. */
export const callName = (h: Helper, play: boolean, team: Team = []) => (isKnown(h) ? helperName(h, play).replace('The ', '').replace(/^./, (c) => c.toUpperCase()) : helperName(h, play, team));
export const here = (team: Team) => team.filter((m) => !m.gone);
export const rolesNow = (play: boolean, team: Team = FIRST_TEAM): Role[] => here(team).map(({ id }) => ({ id, name: callName(id, play, team), does: helperDoes(id, team), also: isKnown(id) ? ALSO[id] : [] }));
/** Who looks after a part, or else the maker. */
export const askedFirst = (on: readonly string[], team: Team): Helper => here(team).find((m) => on.some((k) => m.after.includes(k)))?.id ?? 'maker';

/** Behind a name without a comma one of these has to come: "User needs an account" calls nobody. */
const ASKS = 'please|can you|could you|would you|will you|help me|give (?:me|us|your)|look at|take a look|tell me|show me|what do you|what would you|how would you';
const literal = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
/** Who is called at the start of what somebody says, and what is asked of them. Null: nobody. */
export function calledIn(text: string, team: Team = FIRST_TEAM): { role: Helper; words: string } | null {
  const said = text.trim(), names = here(team).flatMap(({ id }) => (isKnown(id) ? [callName(id, false), callName(id, true), ...ALSO[id]] : [callName(id, false, team)]).map((n) => ({ id, n }))).sort((a, b) => b.n.length - a.n.length);
  for (const { id, n } of names) {
    const m = new RegExp(`^(?:(?:hey|hi|ok|okay)[ ,]+)?(?:(?:ask|call)(?: in)? )?@?(?:the |my )?${literal(n)}(?:\\s*[,:]\\s*|\\s+(?=(?:${ASKS})\\b)|(?<=^(?:ask|call)\\b.*|@.*)\\s+|\\s*$)`, 'i').exec(said);
    if (m) return { role: id, words: said.slice(m[0].length).trim() };
  }
  return null;
}
