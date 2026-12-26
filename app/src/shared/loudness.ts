// Whether somebody can be heard well. The microphone turns itself up when it hears little, so what counts is how far the voice stands above the room.

export interface Loudness { /** The voice, as strong as it was in the louder part of a sentence. */ voice: number; /** The room between the words. */ room: number }
/** Below this the speech model gets most words wrong. */
const FAINT = .008, SOFT = .03, ABOVE = 4;
export function loudnessOf(pieces: readonly number[]): Loudness {
  const all = [...pieces].sort((a, b) => a - b), at = (part: number) => all[Math.min(all.length - 1, Math.floor(all.length * part))] ?? 0;
  return { voice: at(.95), room: at(.1) };
}
/** Too few pieces say nothing. */
export const isFaint = (pieces: readonly number[]) => { if (pieces.length < 5) return false; const { voice, room } = loudnessOf(pieces); return voice < FAINT || (voice < SOFT && voice < room * ABOVE); };
/** Somebody talks for a second or so, and so softly that no sentence came of it. A room that only hums stays silent here. */
export const isUnheard = (pieces: readonly number[]) => { const { voice, room } = loudnessOf(pieces); return pieces.length >= 40 && voice < FAINT && pieces.filter((x) => x > Math.max(room * ABOVE, FAINT / 20)).length >= 8; };
