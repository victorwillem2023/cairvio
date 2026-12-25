/** A film that a game engine made: all its pictures in one file, in rows. */
export interface ClipFacts { width: number; height: number; frames: number; columns: number; fps: number; /** The picture to stand still on. */ poster?: number; /** It goes off once, like a splash. */ once?: boolean }
export type ClipHow = 'dark' | 'day';
/** `old`: it changed since, and a new film is on its way or can't be made. `why`: why there is no new one. */
export interface ClipNow { state: 'ready' | 'making' | 'none'; old?: true; why?: string; facts?: ClipFacts; src?: string; /** What made it, like Godot 4.8. */ by?: string; /** Made as a browser shows it. */ web?: boolean }
