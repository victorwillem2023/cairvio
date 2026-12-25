/** One number that decides how a game feels. `kept`: as it stands in the game's code; `value`: as the game has it now. */
export interface Knob { key: string; name: string; under?: string; unit?: string; value: number; kept: number; /** The person moved it and hasn't kept it. */ moved?: true; min: number; max: number; step: number }
/** `file`: where they are kept, or null when the game has them on the page and no file with them was found. */
export interface Feel { knobs: Knob[]; file: string | null }

export type FoundKind = 'broken' | 'hard' | 'dull' | 'unclear' | 'good';
export const KINDS: Record<FoundKind, string> = { broken: 'Broken', hard: 'Too hard', dull: 'No fun yet', unclear: 'Not clear', good: 'Good' };
/** Something the playtester noticed. `at`: when, on its recording, in milliseconds. */
export interface Found { id: string; kind: FoundKind; say: string; tip?: string; at: number }

/** The person's own play, or that of the playtester. */
export type Whose = 'you' | 'tester';
/** A recording as the window needs it: when each picture was taken, and what stands along the way. The pictures come one by one. */
export interface Tape { whose: Whose; times: number[]; marks: { at: number; kind: 'error' | FoundKind; say: string }[] }

/** A game that is open now. `rolling`: something of the person's play is kept to go back to. */
export interface GameNow {
  session: string;
  rolling: boolean;
  tester: { busy: boolean; doing: string; found: Found[]; /** What it says at the end. */ end?: string; /** Why it stopped before that. */ why?: string } | null;
}

export interface GameApi {
  /** Whether the app that is open for this session is a game. From then on its last minutes are kept. */
  is(session: string): Promise<boolean>;
  /** Holds a recording still, to go back in it. Null when there is nothing on it. */
  hold(whose: Whose): Promise<Tape | null>;
  frame(whose: Whose, n: number): Promise<string>;
  /** Lets go of it, and goes on keeping what is played. */
  on(): Promise<void>;
  /** This moment for the agent: pictures around it, the keys, and what the game said about itself. `spot`: where in the picture, from 0 to 1. */
  moment(whose: Whose, n: number, spot: { x: number; y: number } | null): Promise<import('./types/studio').Pointed | null>;
  feel(session: string): Promise<Feel | null>;
  /** `done`: the person let go of the slider, so the keys go to the game again. */
  turn(key: string, value: number, done: boolean): Promise<void>;
  /** Puts the values as they are now in the game's code. */
  keep(session: string): Promise<Feel>;
  /** Says why when it can't start now. */
  play(session: string): Promise<string | null>;
  stop(): Promise<void>;
  /** What the playtester found, for the agent. */
  picked(ids: string[]): Promise<import('./types/studio').Pointed | null>;
  onNow(cb: (now: GameNow) => void): () => void;
}

export const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** The picture that was on the screen at a moment: the last one before it. */
export function frameAt(times: number[], at: number): number {
  let low = 0, high = times.length - 1;
  while (low < high) { const mid = Math.ceil((low + high) / 2); if (times[mid]! <= at) low = mid; else high = mid - 1; }
  return low;
}
