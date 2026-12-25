import { existsSync, statSync } from 'node:fs';
import { moveHeld, readKept, saveFile } from './save';

// The program's own list is one file. A disk or a power cut can damage it, and then the person would lose the list without knowing why.
// So a second one lies beside it, at most a minute older.

/** What happened to a list that couldn't be read. `kept`: where the damaged one lies now, or nothing when the list was gone. `from`: when the copy that came in its place was made, or nothing when there was none. */
export interface Damaged { kept: string | null; from: number | null }

const copyOf = (file: string) => `${file}.last-good`;
/** Each damaged one keeps a name of its own, so a second one never takes the place of the first. */
function setAside(file: string): string {
  const day = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  let to = `${file}.unreadable-${day}`;
  for (let n = 2; existsSync(to); n++) to = `${file}.unreadable-${day}-${n}`;
  moveHeld(file, to);
  return to;
}

/** Reads the list, or the copy beside it when the list is damaged or gone. `read` throws on a text that is no list. A copy that is held is an error too, before anything is moved: then it can be read later. */
export function readOrCopy<T>(file: string, read: (text: string) => T): { data: T | null; damaged?: Damaged } {
  const text = readKept(file);
  if (text !== null) try { const data = read(text); keepCopy(file, text); return { data }; } catch { /* damaged */ }
  const copy = copyOf(file), before = readKept(copy);
  if (text === null && before === null) return { data: null };
  let data: T | null = null;
  if (before !== null) try { data = read(before); } catch { setAside(copy); }
  const from = data ? statSync(copy).mtimeMs : null;
  return { data, damaged: { kept: text === null ? null : setAside(file), from } };
}

/** A copy that can't be written now is written with the next change. */
export function keepCopy(file: string, text: string): void {
  try { saveFile(copyOf(file), text, 1); } catch { /* the list itself is what counts */ }
}
