import type { Do } from '../shared/spoken';

/** A place in the window that Cairvio can come back to. */
export interface Place { id: string; go: () => void }

/** Tracks where a spoken sentence began so “add it to my prompt” returns there if it had to visit the map first. */
export interface ReturnNote {
  /** Where the person was when this sentence began. */
  from: Place | undefined;
  /** True only when this sentence itself jumped away from `from` to the map (`project`). */
  left: boolean;
  /** True after a drawing was put in the prompt, until a later `go` moves somewhere else on purpose. */
  prompted: boolean;
  /** Intermediate “This is …” sayings from stepping to the map to reach the drawing. */
  went: string[];
}

export const startReturn = (from: Place | undefined): ReturnNote => ({ from, left: false, prompted: false, went: [] });

/** Marks that the voice sentence itself jumped to the map (`project`) from another page. */
export function noteLeft(note: ReturnNote | undefined) {
  if (note?.from && note.from.id !== 'project') note.left = true;
}

/** Records one completed step of a sentence. */
export function noteStep(note: ReturnNote, d: Do, say: string) {
  if (d.do === 'go') {
    note.prompted = false;
    if (d.to === 'project' && note.from && note.from.id !== 'project') { note.left = true; note.went.push(say); }
    else note.left = false;
  } else if (d.do === 'drawing' && d.to === 'prompt') note.prompted = true;
}

/**
 * When a sentence jumped from another page to the map (`project`), put a drawing in the prompt,
 * and is still on the map, goes back to that page and removes the intermediate “This is …” line from `says`.
 */
export async function returnAfterPrompt(note: ReturnNote, now: Place | undefined, says: string[], settle: () => Promise<void>): Promise<boolean> {
  if (!note.left || !note.prompted || !note.from || note.from.id === 'project' || now?.id !== 'project') return false;
  note.from.go();
  await settle();
  if (note.went.length) {
    const drop = new Set(note.went);
    for (let i = says.length - 1; i >= 0; i--) if (drop.has(says[i]!)) says.splice(i, 1);
  }
  return true;
}
