import { existsSync } from 'node:fs';
import { appendFile, writeFile } from 'node:fs/promises';
import type { Took } from '../shared/hear';

// What is kept about talking, on this computer only.

const HEAD = 'when,read by,what,steps,quiet and hearing ms,of that hearing ms,understanding ms,until something changed ms,until all was done ms,from last word to change ms\n';
/** Only how long it took, never what was said. `heard`: missing when it was typed. */
export async function keepTimes(file: string, t: Took, heard: { quiet: number; took: number } | null) {
  const row = [new Date().toISOString(), t.by, t.what, t.steps, heard?.quiet ?? '', heard?.took ?? '', t.read, t.first, t.all, heard ? heard.quiet + t.first : ''].map((x) => String(x).replace(/[^\w.:-]/g, '')).join(',');
  try { if (!existsSync(file)) await writeFile(file, HEAD); await appendFile(file, `${row}\n`); } catch { /* it is only for looking back, so talking goes on without it */ }
}
/** What somebody thinks of Cairvio, or misses in it. */
export async function keepWish(file: string, text: unknown) {
  const words = String(text).replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (!words) throw Error('There is nothing to keep.');
  await appendFile(file, `${new Date().toISOString()}  ${words}\n`);
}
