import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Changes } from '../shared/types';
import { FOLLOWS, folderOf } from './changes';

/** Which files of a change were written after a moment: `code` without its tests and docs, `any` with them. Nobody can tell when a file that is gone went. */
export type Since = { code: boolean; any: boolean };

export async function writtenSince(project: string, c: Changes, at: number): Promise<Since> {
  const folder = await folderOf(project, c.topic);
  if (!folder) throw Error('The folder of this work is gone.');
  const files = c.areas.flatMap((a) => a.files.map((f) => f.path));
  // a file that was moved or copied here can keep its old time, and only the time of its place in the folder is new
  const late = await Promise.all(files.map(async (f) => { const s = await stat(join(folder, f)).catch(() => null); return s !== null && Math.max(s.mtimeMs, s.ctimeMs) > at; }));
  return { code: files.some((f, i) => late[i] && !FOLLOWS.test(f)), any: late.includes(true) };
}

/** Stands in place of a mark when the code already went on: it is the mark of no code at all, so the work counts as changed since. */
export const WENT_ON = 'went on';
