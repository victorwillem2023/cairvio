import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const TRIES = 5;
/** On Windows another program, such as a virus scanner, can hold a file for a moment. */
const HELD = /^(?:EPERM|EACCES|EBUSY)$/;

export const held = (e: unknown) => HELD.test((e as NodeJS.ErrnoException).code ?? '');
const wait = (tries: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, tries * 20);
/** Gives a file or folder another name, and tries again when it is held for a moment. */
export function moveHeld(from: string, to: string): void {
  for (let tries = 1; ; tries++) try { renameSync(from, to); return; } catch (e) { if (tries === TRIES || !held(e)) throw e; wait(tries); }
}

/** Reads a file Cairvio keeps itself, or gives null when it isn't there. One that is held for a moment is read again; one that stays held is an error and never counts as empty, or the next save would write over everything in it. */
export function readKept(file: string): string | null {
  for (let tries = 1; ; tries++) try { return readFileSync(file, 'utf8'); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    if (tries === TRIES || !held(e)) throw e;
    wait(tries);
  }
}

/** Writes a file in one go: whoever reads it finds the old one or the new one, never half of it. A file that is held for a moment is tried again, for at most a fifth of a second, because everything waits for it. */
export function saveFile(file: string, content: string | Uint8Array, most = TRIES): void {
  mkdirSync(dirname(file), { recursive: true });
  const next = `${file}.next`;
  for (let tries = 1; ; tries++) {
    try { writeFileSync(next, content); renameSync(next, file); return; } catch (e) {
      if (tries === most || !held(e)) {
        // in a project it would come along with the next commit
        try { rmSync(next, { force: true }); } catch { /* what went wrong first counts */ }
        throw e;
      }
      wait(tries);
    }
  }
}
