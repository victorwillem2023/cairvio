import { callName, helperDoes, here, KNOWN, type Helper, type Known, type Member, type Team } from './roles';
import type { Piece } from './rounds';

// The team of one project: the person, and the agents they can call. It stands in the project itself.

export const TEAM_FILE = '.cairvio/team.json';
export const MOST_TEAM = 16, MOST_NAME = 24, MOST_DOES = 160;
export type TeamChange =
  | { add: Known } | { own: { name: string; does: string; after?: string[] } } | { out: Helper } | { set: Helper; after?: string[]; how?: Member['how'] | null; name?: string; does?: string }
  /** As it was before the last change here. */
  | { back: true };
export interface TeamNow { team: Team; /** So many sounds there are in the project. */ sounds: number; /** What was there before the last change can still come back. */ back: boolean }
export interface TeamApi {
  get(project: string): Promise<TeamNow>;
  change(project: string, change: TeamChange): Promise<TeamNow>;
}

/** Roles that stand ready, beside those of Cairvio itself. They are filled in like one the person makes up. */
export const READY = {
  sound: { name: 'Sound designer', does: 'Looks after how it all sounds: what is missing, what is too much, and what a place should sound like.' },
  writer: { name: 'Writer', does: 'Keeps the story and its characters whole, and writes lines that fit who says them.' },
  levels: { name: 'Level designer', does: 'Looks at the places as somebody who walks through them: where to go, what to find, and where it gets empty.' },
  screens: { name: 'Designer', does: 'Looks at every screen: what somebody sees first, what is unclear, and whether they belong together.' },
} as const;
export type Ready = keyof typeof READY;
export const isThere = (team: Team, name: string) => here(team).some((m) => [callName(m.id, false, team), callName(m.id, true, team)].some((n) => n.toLowerCase() === name.trim().toLowerCase()));
/** Those of Cairvio that aren't in the team now. */
export const notHere = (team: Team) => KNOWN.filter((k) => !here(team).some((m) => m.id === k)).map((id) => ({ id, does: helperDoes(id) }));

export interface Missing { role: Ready; why: string; /** The parts it would look after. */ after: string[]; /** What it was about: after "Not now" it only comes back when this changes a lot. */ seen: string }
/** Who this project could use, by what is in it. A script counts; nobody is asked. */
export function missing({ pieces, sounds, game, team }: { pieces: readonly Piece[]; sounds: number; game: boolean; team: Team }): Missing[] {
  const kept = new Set(here(team).flatMap((m) => m.after)), of = (...kinds: string[]) => pieces.filter((p) => kinds.includes(p.kind) && !kept.has(p.key));
  // twice as much is a lot more, and one more is not
  const size = (n: number) => String(Math.floor(Math.log2(n)));
  const story = of('quest', 'character'), places = of('place'), screens = of('page');
  const all: (Omit<Missing, 'seen'> & { n: number; from: number })[] = [
    { role: 'sound', n: sounds, from: 6, after: [], why: `Your ${game ? 'game' : 'app'} has ${sounds} sounds, and nobody in your team looks after them.` },
    { role: 'writer', n: story.length, from: 4, after: story.map((p) => p.key), why: `There are ${story.length} parts with story and characters, and nobody looks after them.` },
    { role: 'levels', n: places.length, from: 4, after: places.map((p) => p.key), why: `There are ${places.length} places, and nobody looks after them.` },
    { role: 'screens', n: screens.length, from: 5, after: screens.map((p) => p.key), why: `There are ${screens.length} screens, and nobody looks at how they belong together.` },
  ];
  return all.filter((m) => m.n >= m.from && !isThere(team, READY[m.role].name)).map(({ n, from: _, ...m }) => ({ ...m, seen: size(n) }));
}
export const partsAfter = (m: Member, pieces: readonly Piece[]) => pieces.filter((p) => m.after.includes(p.key));
