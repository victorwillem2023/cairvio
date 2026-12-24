import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const TRIES = 5;
/** On Windows another program, such as a virus scanner, can hold a file for a moment. */
const HELD = /^(?:EPERM|EACCES|EBUSY)$/;

/** Writes a file in one go: whoever reads it finds the old one or the new one, never half of it. A file that is held for a moment is tried again, for at most a fifth of a second, because everything waits for it. */
export function saveFile(file: string, content: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true });
  const next = `${file}.next`;
  for (let tries = 1; ; tries++) {
    try { writeFileSync(next, content); renameSync(next, file); return; } catch (e) {
      if (tries === TRIES || !HELD.test((e as NodeJS.ErrnoException).code ?? '')) {
        // in a project it would come along with the next commit
        try { rmSync(next, { force: true }); } catch { /* what went wrong first counts */ }
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, tries * 20);
    }
  }
}
