import { renameSync } from 'node:fs';

/** On Windows a virus scanner can hold a folder that was just written for a moment, so this tries for two seconds. */
export function renamed(from, to) {
  for (let i = 0; ; i++) {
    try { renameSync(from, to); return; } catch (e) {
      if (i === 10 || !/^(?:EPERM|EACCES|EBUSY)$/.test(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  }
}
