/**
 * The sounds of a game. Each is one file, sounds/<name>.wav, and everything that lets you hear it says that same name: a scene of the
 * story, the code of the game, and the page. So another sound for the same moment is another file under that name, and nothing else changes.
 */
export interface Song { bpm?: number; loop?: boolean; /** How loud all of it is, up to 1. */ loud?: number; /** Beats in a bar, how loose they play, and where. Only for recorded instruments, as are `role` and `pan`. */ bar?: number; feel?: number; room?: string; tracks: Track[] }
export interface Track { sound: string; notes: string; volume?: number; slide?: number; role?: string; pan?: number; name?: string }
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

/** The recorded instruments, one file for all projects on this computer. `far`: how much of it is here, from 0 to 1, while it is fetched. */
export interface Band { there: boolean; far?: number; /** All there are, also before they are fetched. */ all: Player[] }
export interface Player { id: string; title: string; family: string }
export const FAMILIES: Record<string, string> = { bowed: 'Bowed', blown: 'Blown', plucked: 'Plucked', keys: 'Keys', struck: 'Struck', voice: 'Voices', pad: 'Still and electronic', drums: 'Drums' };
export const ROOMS: Record<string, string> = { none: 'No room', room: 'A small room', hall: 'A concert hall', church: 'A church', cave: 'A cave', sea: 'Open sea' };
/** What a computer tone becomes when real instruments play the song. The square one stays as it is there too. */
const REAL: Record<string, string> = { triangle: 'flute', soft: 'violins', pluck: 'harp', bell: 'celesta', bass: 'upright_bass', drums: 'kit', saw: 'saw_lead' };
/** The same notes for recorded instruments; nothing when the song has none of these tones, or a sound of nature in it. */
export const withInstruments = (song: Song): Song | null => (song.tracks.every((t) => REAL[t.sound] || t.sound === 'square') && song.tracks.some((t) => REAL[t.sound])
  ? { ...song, tracks: song.tracks.map((t) => ({ ...t, sound: REAL[t.sound] ?? t.sound })) } : null);
/** Whether real instruments play it: it names at least one that is no tone or sound of nature. */
export const isRecorded = (song: Song, all: Player[]) => song.tracks.some((t) => !REAL[t.sound] && t.sound !== 'square' && all.some((p) => p.id === t.sound));

/** An AI that can listen. The list comes from `listen.mjs` of the Music plugin. `has`: there is a key on this computer. `tried`: somebody got a real answer from it. */
export interface Listener { id: string; title: string; by: string; page: string; cost: string; note: string; tried: boolean; has: boolean }
export interface Listeners { on: string; all: Listener[] }
/** What an AI thinks of a sound. `from`: which one. `at`: the moment, or empty for all of it. */
export interface Opinion { from: string; good: string; change: { at: string; what: string }[] }
/** What another AI heard in a sound. */
export interface Listened extends Opinion { hears: string; mood: string; fits: string }
/** What Claude reads in the notes of music, without hearing it. */
export interface Judged extends Opinion { says: string }
/** Whether there is a piece of music to judge from its notes: a knock or a splash has too few. */
export const isMusic = (song: Song) => song.tracks.reduce((n, t) => n + t.notes.split(/\s+/).filter((x) => x && !x.startsWith('-')).length, 0) >= 8;

export interface SoundsApi {
  listeners(): Promise<Listeners>;
  /** Who listens from now on. */
  listener(id: string): Promise<Listeners>;
  /** An empty key takes it away. The key itself never comes back to the window. */
  listenKey(id: string, key: string): Promise<Listeners>;
  /** Sends the sound to the maker of that AI, and gives what it heard. `wish`: what the person wants it to be. */
  listen(project: string, name: string, wish: string, id: string): Promise<Listened>;
  /** Claude judges the music from its notes. */
  judge(project: string, name: string, wish: string): Promise<Judged>;
  /** What a script measures in a sound that has its notes beside it. */
  measured(project: string, name: string): Promise<string[]>;
  band(): Promise<Band>;
  /** Fetches the instruments. It is done when they are here. */
  getBand(): Promise<Band>;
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
