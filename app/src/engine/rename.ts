import { rename } from 'node:fs/promises';

/** Gives a file or folder its last name. On Windows a virus scanner can hold what was just written for a moment, so it tries for two seconds. */
export async function renamed(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await rename(from, to); } catch (e) {
      if (i === 10 || !/^(?:EPERM|EACCES|EBUSY)$/.test((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await new Promise((ok) => setTimeout(ok, 200));
    }
  }
}
