import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TryRun } from '../shared/types';

/** Said when a test did well and nobody can see it. */
export const NO_FILM = 'It went well, but the pictures of it weren’t kept, so there is nothing to show. Watch it again.';

/**
 * The film of one test. Each run gets a folder of its own that keeps its name: Windows doesn't let a folder move while something reads in
 * it, like a virus scanner that looks at new pictures, so nothing is ever moved into place.
 */
export class Films {
  constructor(private readonly folder: string) {}

  /** Room for a new one. `test`: which test it is of. */
  async start(test: string) {
    let name = '';
    for (let i = Date.now(); !name || existsSync(join(this.folder, name)); i++) name = `${test}-${i.toString(36)}`;
    await mkdir(join(this.folder, name), { recursive: true });
    let last = -1;
    return {
      /** A picture that can't be written is one we don't have, and no reason to stop. */
      shot: (step: number, picture: Buffer) => writeFile(join(this.folder, name, `${step}.jpg`), picture).then(() => { last = step; }, () => undefined),
      /** What the run is worth with the pictures there are: only the end of it shows that it went well. */
      seen: (run: TryRun): TryRun => (run.state === 'good' && last !== run.steps - 1 ? { state: 'stuck', steps: 0, why: NO_FILM } : { ...run, film: name }),
      /** The older films of this test go, or this one when there is nothing in it to keep. What is still held open goes another time. */
      end: async (keep: boolean) => {
        const all = (await readdir(this.folder).catch(() => [])).filter((f) => (keep ? f !== name && (f === test || f.startsWith(`${test}-`)) : f === name));
        await Promise.all(all.map((f) => rm(join(this.folder, f), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => undefined)));
      },
    };
  }

  /** A picture for each step, empty where there is none. Films from before they had a name of their own stand under that of the test. */
  read(test: string, run: TryRun): Promise<(Buffer | null)[]> {
    return Promise.all(Array.from({ length: run.steps }, (_, i) => readFile(join(this.folder, run.film ?? test, `${i}.jpg`)).catch(() => null)));
  }
  /** The picture of its end isn't there anymore. One that can't be read now, because another program holds it, can be read again later. */
  gone(test: string, run: TryRun): Promise<boolean> {
    return stat(join(this.folder, run.film ?? test, `${run.steps - 1}.jpg`)).then(() => false, (e: { code?: string }) => e.code === 'ENOENT');
  }
}
