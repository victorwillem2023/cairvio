import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExtraChange } from '../shared/types';
import { git } from './changes';
import { blocked } from './settings';
import { commit, lastLine } from './starting';

type Cairvio = (cwd: string, args: string[]) => Promise<string>;
const NAME = /^[a-z][a-z0-9-]*$/;

/** What switching an extra on or off changes, and why it can't be done right now. Nothing changes. */
export async function lookAtExtra(cairvio: Cairvio, project: string, id: string, on: boolean): Promise<ExtraChange> {
  if (!NAME.test(id)) throw Error('Cairvio doesn’t know this extra.');
  const why = await blocked(project);
  if (why) return { files: [], why: why.replace('so rules can’t be saved', 'so this can’t be switched') };
  let files: string[] | undefined;
  try { ({ files } = JSON.parse(await cairvio(project, ['module', on ? 'add' : 'remove', id, '--dry-run', '--json'])) as { files?: string[] }); } catch (e) { return { files: [], why: lastLine(e) }; }
  // the Cairvio a project is pinned to answers this, and one from before this question doesn't name them
  if (!Array.isArray(files)) return { files: [], why: 'This project uses an older Cairvio, which can’t say what this changes. Bring the project to the newest one first.' };
  if (!files.length) return { files };
  const busy = (await git(project, ['status', '--porcelain', '--untracked-files=all', '-z', '--', ...files])).split('\0').filter(Boolean);
  if (busy.length) return { files, why: `These files have changes that aren’t committed: ${busy.map((l) => l.slice(3)).join(', ')}. Commit them first, so nothing of yours gets mixed in.` };
  return { files };
}

/** Switches it and commits only those files, because sessions start from main. When git says no, everything is as it was. */
export async function switchExtra(cairvio: Cairvio, project: string, id: string, name: string, on: boolean): Promise<void> {
  const { files, why } = await lookAtExtra(cairvio, project, id, on);
  if (why) throw Error(why);
  if (!files.length) return;
  // kept here and not taken from git, which has nothing of a file it was told to leave out
  const was = await Promise.all(files.map(async (f) => ({ at: join(project, f), bytes: existsSync(join(project, f)) ? await readFile(join(project, f)) : null })));
  try {
    await cairvio(project, ['module', on ? 'add' : 'remove', id]);
    // one that git is told to leave out, such as a file for this computer only, stays out of the commit
    const left = new Set((await git(project, ['check-ignore', '--', ...files]).catch(() => '')).split('\n').filter(Boolean));
    const ours = files.filter((f) => !left.has(f));
    if (ours.length) await commit(project, ours, `Switch “${name}” ${on ? 'on' : 'off'}`);
  } catch (e) {
    await git(project, ['reset', '-q', '--', ...files]).catch(() => undefined);
    const back = await Promise.allSettled(was.map(({ at, bytes }) => (bytes ? writeFile(at, bytes) : rm(at, { force: true }))));
    const stuck = files.filter((_, i) => back[i]!.status === 'rejected');
    throw Error(stuck.length ? `This didn’t work, and these files couldn’t be put back: ${stuck.join(', ')}. ${lastLine(e)}` : `Nothing was changed: ${lastLine(e)}`);
  }
}
