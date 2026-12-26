import { helperDoes, here, KNOWN, TAKEN_NAMES, type Helper, type Known, type Member, type Team, type Words } from './roles';
import type { Piece } from './rounds';

// The team of one project: the person, and the agents they can call. It stands in the project itself.

export const TEAM_FILE = '.cairvio/team.json';
export const MOST_TEAM = 16, MOST_NAME = 24, MOST_DOES = 400, MOST_TALKS = 200, MOST_ASKS = 4, MOST_ASK = 140;
export type TeamChange =
  | { add: Known } | { own: Words & { after?: string[]; /** For all projects of the person. */ mine?: boolean } } | { part: string; by: Helper; on: boolean } | { set: Helper; how?: Member['how'] | null } & Partial<Words>
  /** Out of this team. `everywhere`: one for all projects goes out of all of them. */
  | { out: Helper; everywhere?: boolean } | { pause: Helper; on: boolean }
  /** For all projects of the person, or only for this one. */
  | { mine: boolean; of: Helper }
  /** One that Cairvio brings gets its own words back. */
  | { plain: Known }
  /** As it was before this change, by its number, as long as nothing came after it. */
  | { back: number };
export interface TeamNow { team: Team; /** So many sounds there are in the project. */ sounds: number; /** The number of the last change here, while it can still be taken back. */ back?: number }
export interface TeamApi {
  get(project: string): Promise<TeamNow>;
  change(project: string, change: TeamChange): Promise<TeamNow>;
  /** What an agent could look at, how it talks and what it asks, from a name or a sentence. Nothing is kept yet. */
  idea(project: string, said: string): Promise<Words>;
}

/** Roles that stand ready, beside those of Cairvio itself. They are filled in like one the person makes up. */
export const READY = {
  sound: { name: 'Sound designer', does: 'Looks after how it all sounds: what is missing, what is too much, and what a place should sound like.' },
  writer: { name: 'Writer', does: 'Keeps the story and its characters whole, and writes lines that fit who says them.' },
  levels: { name: 'Level designer', does: 'Looks at the places as somebody who walks through them: where to go, what to find, and where it gets empty.' },
  screens: { name: 'Designer', does: 'Looks at every screen: what somebody sees first, what is unclear, and whether they belong together.' },
} as const;
export type Ready = keyof typeof READY;
export const isThere = (team: Team, name: string) => here(team).some((m) => m.name?.toLowerCase() === name.trim().toLowerCase());
/** It calls somebody of Cairvio already. */
export const isTaken = (name: string) => TAKEN_NAMES.has(name.trim().toLowerCase());
/** Those of Cairvio that aren't in the team now. */
export const notHere = (team: Team) => KNOWN.filter((k) => !here(team).some((m) => m.id === k)).map((id) => ({ id, does: helperDoes(id) }));

export interface Missing { role: Ready; why: string; /** The parts it would look after. */ after: string[]; /** How many there are now. After "Not now" it only comes back when there are twice as many. */ seen: number }
/** Somebody with another name can do this too. */
const SOUNDS = /sound|audio|music/i;
export const laterKey = (role: Ready) => `team:${role}`;
/** Who this project could use, by what is in it. A script counts; nobody is asked. */
export function missing({ pieces, sounds, game, team, later }: { /** What got "Not now", with how many there were then. */ later?: Record<string, string>; pieces: readonly Piece[]; sounds: number; game: boolean; team: Team }): Missing[] {
  const kept = new Set(here(team).flatMap((m) => m.after)), of = (...kinds: string[]) => pieces.filter((p) => kinds.includes(p.kind) && !kept.has(p.key));
  const story = of('quest', 'character'), places = of('place'), screens = of('page');
  const all: (Omit<Missing, 'seen'> & { n: number; from: number })[] = [
    { role: 'sound', n: here(team).some((m) => SOUNDS.test(`${m.name ?? ''} ${m.does ?? ''}`)) ? 0 : sounds, from: 6, after: [], why: `Your ${game ? 'game' : 'app'} has ${sounds} sounds, and nobody in your team is there for sound.` },
    { role: 'writer', n: story.length, from: 4, after: story.map((p) => p.key), why: `There are ${story.length} parts with story and characters, and nobody looks after them.` },
    { role: 'levels', n: places.length, from: 4, after: places.map((p) => p.key), why: `There are ${places.length} places, and nobody looks after them.` },
    { role: 'screens', n: screens.length, from: 5, after: screens.map((p) => p.key), why: `There are ${screens.length} screens, and nobody looks at how they belong together.` },
  ];
  return all.filter((m) => m.n >= m.from && !isThere(team, READY[m.role].name)).map(({ n, from: _, ...m }) => ({ ...m, seen: n })).filter((m) => m.seen >= 2 * (Number(later?.[laterKey(m.role)]) || 0));
}
export const partsAfter = (m: Member, pieces: readonly Piece[]) => pieces.filter((p) => m.after.includes(p.key));
