import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { turnsDir } from '../../../payload/workflow/tools/lib/turns.mjs';

/** Practice has a queue of its own, in its own folder, so nothing on this computer waits for it. */
export function practiceTurns(dir = turnsDir(), now = Date.now(), pid = process.pid): void {
  mkdirSync(dir, { recursive: true });
  const put = (n: number, t: object) => writeFileSync(join(dir, `${String(now - n * 1000).padStart(14, '0')}-${pid}.json`), JSON.stringify({ pid, since: now - n * 1000, folder: '/practice', ...t }));
  put(200, { lanes: ['work'], what: 'Tests', folder: '/Practice', started: now - 190_000 });
  put(90, { lanes: ['screen'], what: 'Playing Moon hopper', folder: '/Moon hopper', quiet: true, waitsForYou: true });
  put(40, { lanes: ['work'], what: 'Type check', folder: '/Moon hopper' });
}
