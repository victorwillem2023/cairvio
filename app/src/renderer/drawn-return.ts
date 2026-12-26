import type { Do } from '../shared/spoken';

/** A place in the window that Cairvio can come back to. */
export interface Place { id: string; go: () => void }

/** Tracks where a spoken sentence began so “add it to my prompt” returns there if it had to visit the map first. */
export interface ReturnNote {
  /** Where the person was when this sentence began. */
  from: Place | undefined;
  /** True after a drawing was put in the prompt, until a later `go` moves somewhere else on purpose. */
  prompted: boolean;
  /** Intermediate “This is …” sayings from stepping to the map to reach the drawing. */
  went: string[];
}

export const startReturn = (from: Place | undefined): ReturnNote => ({ from, prompted: false, went: [] });

/** Records one completed step of a sentence. */
export function noteStep(note: ReturnNote, d: Do, say: string) {
  if (d.do === 'go') { note.prompted = false; note.went.push(say); }
  else if (d.do === 'drawing' && d.to === 'prompt') note.prompted = true;
}

/**
 * When a sentence ended by putting a drawing in the prompt from another page, goes back to that page
 * and removes the intermediate “This is …” line from `says` so Cairvio doesn’t claim to be on the map.
 */
export async function returnAfterPrompt(note: ReturnNote, now: Place | undefined, says: string[], settle: () => Promise<void>): Promise<boolean> {
  if (!note.prompted || !note.from || !now || note.from.id === now.id) return false;
  note.from.go();
  await settle();
  if (note.went.length) {
    const drop = new Set(note.went);
    for (let i = says.length - 1; i >= 0; i--) if (drop.has(says[i]!)) says.splice(i, 1);
  }
  return true;
}
