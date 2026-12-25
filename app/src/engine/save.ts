import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const TRIES = 5;
/** On Windows another program, such as a virus scanner, can hold a file for a moment. */
const HELD = /^(?:EPERM|EACCES|EBUSY)$/;

export const held = (e: unknown) => HELD.test((e as NodeJS.ErrnoException).code ?? '');
const wait = (tries: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, tries * 20);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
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

/** Non-blocking atomic write for background persistence bursts: writes asynchronously, then atomically renames only if still current. */
export async function saveFileAsync(file: string, content: string | Uint8Array, stale: () => boolean = () => false, most = TRIES): Promise<boolean> {
  await mkdir(dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.async.next`;
  for (let tries = 1; ; tries++) {
    if (stale()) { try { await rm(next, { force: true }); } catch { /* ignore */ } return false; }
    try {
      await writeFile(next, content);
      // Checking stale() immediately before renameSync is atomic on the JS thread against sync save()/saveNow().
      if (stale()) { try { await rm(next, { force: true }); } catch { /* ignore */ } return false; }
      renameSync(next, file);
      return true;
    } catch (e) {
      if (tries === most || !held(e)) {
        try { await rm(next, { force: true }); } catch { /* what went wrong first counts */ }
        throw e;
      }
      await sleep(tries * 20);
    }
  }
}

/** When a damaged file was put away under this name, or 0. */
export const setAside = (file: string): number => { try { return statSync(file).mtimeMs; } catch { return 0; } };
