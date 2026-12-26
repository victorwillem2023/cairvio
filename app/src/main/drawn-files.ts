import { readFileSync, rmSync } from 'node:fs';
import { saveFile } from '../engine/save';

// Files that Cairvio writes in a project for something that was drawn, each with what stood there before.

export const bytes = (file: string) => { try { return readFileSync(file); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; } };
/** A name that works on every computer: Windows keeps some for itself. */
export const fileNameOf = (name: string) => { const n = name.replace(/[^\p{L}\p{N} -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 50).trim() || 'drawing'; return /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? `${n} drawing` : n; };
/** One file that was written: what was there before, and what is there now. */
export interface Wrote { file: string; was: Buffer | null; is: Buffer }
/** Everything as it was before. */
export function putBack(all: Wrote[]) { for (const w of all) if (w.was) saveFile(w.file, w.was); else rmSync(w.file, { force: true }); }
