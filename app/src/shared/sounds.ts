/**
 * The sounds of a game. Each is one file, sounds/<name>.wav, and everything that lets you hear it says that same name: a scene of the
 * story, the code of the game, and the page. So another sound for the same moment is another file under that name, and nothing else changes.
 */
export interface Song { bpm?: number; loop?: boolean; /** How loud all of it is, up to 1. */ loud?: number; tracks: { sound: string; notes: string; volume?: number; slide?: number }[] }
/** Where a sound is heard. `scene`: it starts with that scene; `under`: it goes on below it; `code`: the game plays it, and `at` is the file. */
export interface Used { how: 'scene' | 'under' | 'code'; at: string; key?: string; /** The code lets it go on, until another one. */ on?: boolean }
export interface Sound {
  name: string;
  /** Left out when something says this name and there is no such file yet. */
  file?: string;
  /** Another one when the file changed. */
  mark?: string;
  /** Its notes, when it was made with code. With no file: nobody made a sound of them yet. */
  song?: Song;
  used: Used[];
}
export interface Shelf { sounds: Sound[]; /** Scenes where you hear something in words, and nothing sounds yet. */ silent: { key: string; title: string; hear: string }[]; /** The story can't be read now. */ why?: string }
/** A sound to choose from. It is in no file yet. */
export interface Offer { title: string; song: Song; wav: Uint8Array }

export interface SoundsApi {
  get(project: string): Promise<Shelf>;
  hear(project: string, name: string): Promise<Uint8Array>;
  /** Has an agent make three from words. `loop`: one that goes on without a gap. */
  three(project: string, words: string, loop: boolean): Promise<Offer[]>;
  /** Puts this sound under that name, and gives how it is then. */
  keep(project: string, name: string, song: Song): Promise<Shelf>;
  /** Only how loud it is, of the sound that is there by then. */
  loud(project: string, name: string, loud: number): Promise<Shelf>;
  /** The person leaves the page: what changed is committed. */
  leave(project: string): Promise<void>;
}

/** The name as a person reads it. */
export const readable = (name: string) => name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** Only a sound made here, or a name with nothing yet, can get another one: a file from elsewhere and notes without a file stay the person's. */
export const mayReplace = (s: Sound | undefined) => !s || (s.file !== undefined) === (s.song !== undefined);
/** Where it is heard, in words. */
export const placesOf = (used: Used[]): string[] => [...new Set(used.map((u) => (u.how === 'code' ? u.at : `“${u.at}”`)))];
export const listed = (all: string[], most = 3, rest = 'other places') => { const some = all.length > most ? [...all.slice(0, most - 1), `${all.length - most + 1} ${rest}`] : all; return some.length > 1 ? `${some.slice(0, -1).join(', ')} and ${some.at(-1)!}` : some[0] ?? ''; };
