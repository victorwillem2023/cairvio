/** Why somebody stopped, in the order they can pick it. The words are the same in the game that is sent to somebody (people.gd). */
export const WHYS = { done: 'I finished it', dull: 'It got boring', stuck: 'I didn’t know what to do', hard: 'It was too hard', broke: 'Something broke', time: 'I had no more time' } as const;
export type StopWhy = keyof typeof WHYS;
/** The same for the maker, who counts players. */
export const THEIR_WHYS: Record<StopWhy, string> = { done: 'finished it', dull: 'got bored', stuck: 'didn’t know what to do', hard: 'found it too hard', broke: 'saw something break', time: 'had no more time' };
/** Open questions that lead nobody to an answer. Every one may stay empty. */
export const ASKS = { best: 'What was the best moment?', bad: 'What annoyed or confused you?', wanted: 'What did you want to do, but couldn’t?', friend: 'How would you tell a friend what this game is?' } as const;
export type AskId = keyof typeof ASKS;
export interface Answers { why?: StopWhy | undefined; says: Partial<Record<AskId, string>> }

/** What the player hears before anything is kept. */
export const KEEPS = ['Pictures of the game, and what the game says about itself', 'When you do something, but not which keys or what you type', 'How long you play, and what you write down yourself'] as const;
export const KEEPS_NOT = 'No sound, no camera, and nothing else on this computer.';
/** Where it goes when they say yes. */
export const GOES = 'It stays on this computer, but the maker can show parts of it to the AI that helps to make the game.';

/** `at`: in milliseconds from the start of this play. */
export interface Noted { at: number; text: string }
/** One play of one person. `pictures`: when each was taken; they are fetched one by one. */
export interface Visit {
  id: string; name: string; when: number; ms: number;
  /** Played beside the maker, or at home with a version that was sent. */
  from: 'here' | 'home';
  /** The state of the game they played: a print of its files here, the name of the version when it came from home. */
  print?: string;
  why?: StopWhy; says: Partial<Record<AskId, string>>;
  notes: Noted[]; pictures: number[];
  /** Stretches in which they did nothing: no key, mouse or controller. */
  quiet: { from: number; to: number }[];
  /** Where in the game they were, each time that changed. Read from what the game says itself, so many games have none. */
  places: { at: number; name: string }[];
  /** What the game said about itself when they stopped. */
  last: { name: string; value: string }[];
  faults: Noted[];
}
/** `older`: the game is not the one they played anymore. Null: nobody can tell. */
export type VisitNow = Visit & { older: boolean | null };

export interface PlayersApi {
  list(session: string): Promise<{ visits: VisitNow[]; /** A version for somebody else can be made here. */ sends: boolean }>;
  /** The player said yes: the game opens as new, and from now on it is kept. Says why when it can't. */
  start(session: string): Promise<string | null>;
  /** They want to write something. That moment is what it is about, and writing counts as no play. */
  hold(): Promise<void>;
  /** Their words, or nothing when they changed their mind. */
  note(text: string): Promise<void>;
  /** They stop. The game closes, and what was kept waits for their yes. */
  stop(): Promise<{ ms: number; pictures: number } | null>;
  /** Null: they want it thrown away. */
  give(answers: Answers | null): Promise<void>;
  picture(session: string, visit: string, n: number): Promise<string>;
  rename(session: string, visit: string, name: string): Promise<void>;
  remove(session: string, visit: string): Promise<void>;
  /** The person picks the file that a player sent back. Null: they picked none. */
  take(session: string): Promise<{ id: string } | null>;
  /** Makes a version that asks the player the same, and shows it in its folder. */
  send(session: string): Promise<void>;
  /** What these players ran into, for the agent. */
  picked(session: string, picks: Pick1[]): Promise<{ id: string; label: string; picture?: string } | null>;
}
/** One thing out of one play: a note, an answer, or the end of it. */
export interface Pick1 { visit: string; what: 'note' | 'stop' | AskId; n?: number }

/** Something is only a pause once it lasts this long. */
export const QUIET = 12_000;
/** The stretches without a press, from when they pressed something. The first one starts with the game itself. */
export function quietIn(pressed: readonly number[], ms: number): Visit['quiet'] {
  const all = [0, ...pressed.filter((p) => p >= 0 && p <= ms).sort((a, b) => a - b), ms];
  return all.slice(1).flatMap((to, i) => (to - all[i]! >= QUIET ? [{ from: all[i]!, to }] : []));
}

/** Words a game uses for where you are, the surest first. "screen" says the least: play, lost or menu. */
const WHERE = [/^(?:level|stage|chapter|wave|floor|night|day)\b/i, /^(?:room|area|zone|region|place|map|scene|quest|island|world)\b/i, /^(?:screen|mode|phase)\b/i];
/** Where the player is, from what the game says of itself. Null when it says nothing like that. */
export function placeIn(facts: readonly { name: string; value: unknown }[]): string | null {
  for (const w of WHERE) {
    const f = facts.find((x) => w.test(x.name) && ['string', 'number'].includes(typeof x.value) && `${x.value}` !== '' && x.value !== 'nothing' && x.value !== 'hidden');
    if (f) return `${f.name}: ${f.value}`;
  }
  return null;
}
export const placeAt = (v: Pick<Visit, 'places'>, at: number) => v.places.findLast((p) => p.at <= at)?.name ?? null;

export interface StopsAt { where: string; players: { id: string; name: string; why: StopWhy | null }[]; /** By how often it was said. */ whys: [StopWhy, number][] }
/** Where players stopped, the place with the most first. Who finished or had no more time didn't stop because of the game, so they stand apart. */
export function stopsOf(visits: readonly Visit[]): { stops: StopsAt[]; done: number; time: number } {
  const by = new Map<string, StopsAt>();
  let done = 0, time = 0;
  for (const v of visits) {
    if (v.why === 'done') { done++; continue; }
    if (v.why === 'time') { time++; continue; }
    const where = placeAt(v, v.ms) ?? afterAbout(v.ms), at = by.get(where) ?? { where, players: [], whys: [] };
    at.players.push({ id: v.id, name: v.name, why: v.why ?? null });
    by.set(where, at);
  }
  for (const s of by.values()) {
    const n = new Map<StopWhy, number>();
    for (const p of s.players) if (p.why) n.set(p.why, (n.get(p.why) ?? 0) + 1);
    s.whys = [...n].sort((a, b) => b[1] - a[1]);
  }
  return { stops: [...by.values()].sort((a, b) => b.players.length - a.players.length), done, time };
}
/** A game that doesn't say where you are still has a clock. */
const STEPS = [1, 2, 5, 10, 20, 30, 60];
const afterAbout = (ms: number) => { const m = ms / 60_000, to = STEPS.find((s) => m <= s); return !to ? 'After more than an hour' : to === 1 ? 'In the first minute' : `Between ${STEPS[STEPS.indexOf(to) - 1]} and ${to} minutes`; };
export const lasted = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : `${Math.round(ms / 60_000)} minute${Math.round(ms / 60_000) === 1 ? '' : 's'}`);
