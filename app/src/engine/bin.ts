import { existsSync, realpathSync, statSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Throwing } from '../shared/types';
import { git } from './changes';
import { samePlace } from './nearby';

// The bin of Cairvio. A folder that is thrown away stays where it is for thirty days, so taking it out again can't fail halfway. Then it
// goes to the computer's own bin, never straight off the disk. Nothing online is ever touched.

export const DAYS = 30;
export const untilOf = (at: number) => at + DAYS * 86_400_000;
/** What was still being written the moment it was thrown away isn't work that came later. */
const SETTLES = 5 * 60_000;

const real = (path: string) => { try { return samePlace(realpathSync.native(path)); } catch { return samePlace(path); } };
const holds = (folder: string, path: string) => { const to = relative(real(folder), real(path)); return !to || (to !== '..' && !to.startsWith(`..${sep}`) && !isAbsolute(to)); };

/** The folders of its sessions, that git keeps beside the project. In the computer's own way of writing: git says C:/ on Windows, and its bin takes only C:\. */
async function besides(project: string): Promise<string[]> {
  const [first, ...more] = [...(await git(project, ['worktree', 'list', '--porcelain'])).matchAll(/^worktree (.+)$/gm)].map((m) => resolve(m[1]!.trim()));
  // with a damaged .git, git answers for a project around this one
  if (!first || real(first) !== real(project)) throw Error('Another project answered.');
  return more.filter((f) => existsSync(f));
}

/** Why the folder can't go, or all folders that go. `others`: what may never go along, like other projects and the person's own folder. */
export async function foldersOf(project: string, others: string[]): Promise<{ stays: string } | { folders: string[] }> {
  // only a folder that is one whole project: anything else can hold more than Cairvio knows of
  if (!statSync(join(project, '.git'), { throwIfNoEntry: false })?.isDirectory()) return { stays: 'This folder isn’t a project of its own in git, so there can be other things in it. Its folder stays.' };
  let folders: string[];
  try { folders = [project, ...await besides(project)]; } catch { return { stays: 'Git couldn’t say what belongs to this project. Its folder stays.' }; }
  const inIt = others.find((o) => folders.some((f) => holds(f, o)));
  return inIt ? { stays: `${inIt} is in it, and that isn’t thrown away. Its folder stays.` } : { folders };
}

/** Whether everything in git is somewhere else too, as far as git knows without asking. */
async function onlineOf(project: string, folders: string[]): Promise<Throwing['online']> {
  try {
    if (!(await git(project, ['for-each-ref', '--count=1', 'refs/remotes'])).trim()) return 'none';
    const loose = await Promise.all([
      git(project, ['log', '--oneline', '-1', '--branches', '--not', '--remotes']), git(project, ['stash', 'list']),
      // each folder can stand on work that no branch holds
      ...folders.flatMap((f) => [git(f, ['status', '--porcelain']), git(f, ['log', '--oneline', '-1', 'HEAD', '--not', '--remotes'])]),
    ]);
    return loose.some((t) => t.trim()) ? 'part' : 'all';
  } catch { return 'part'; }
}

export async function lookAt(project: string, others: string[], made: boolean): Promise<Throwing> {
  const all = await foldersOf(project, others);
  const linked = existsSync(join(project, 'cairvio.json'));
  if ('stays' in all) return { made, linked, stays: all.stays, online: 'part', sessions: 0 };
  return { made, linked, online: await onlineOf(project, all.folders), sessions: all.folders.length - 1 };
}

/** Whether someone worked in it after that moment. What can't be read counts as a yes. */
export async function changedSince(folders: string[], at: number): Promise<boolean> {
  const since = at + SETTLES;
  const look = async (dir: string): Promise<boolean> => {
    // a file that is moved in keeps all its times, but its new folder doesn't
    if ((await stat(dir)).mtimeMs > since) return true;
    for (const f of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, f.name);
      if (f.isDirectory()) { if (f.name !== 'node_modules' && f.name !== '.git' && await look(path)) return true; continue; }
      if (!f.isFile()) continue;
      const s = await stat(path);
      // a file that is copied in keeps its old time, and is new here
      if (Math.max(s.mtimeMs, s.birthtimeMs) > since) return true;
    }
    return false;
  };
  try {
    for (const f of folders) {
      if (await look(f)) return true;
      const logs = join((await git(f, ['rev-parse', '--absolute-git-dir'])).trim(), 'logs');
      if (existsSync(logs) && await look(logs)) return true;
    }
    return false;
  } catch { return true; }
}

/** The folder was taken away by hand. When what it stood in is gone too, that can be a drive that isn't connected. */
export const isGone = (project: string) => !existsSync(project) && existsSync(dirname(project));

/** The folders of its sessions that are still there after the project itself went. One that became something else since then isn't touched. */
export const leftOf = (sessions: string[], others: string[]) => sessions.filter((f) => statSync(join(f, '.git'), { throwIfNoEntry: false })?.isFile() && !others.some((o) => holds(f, o)));

/** Hands the folders to the computer's own bin, one after the other. The project goes first: when that fails, nothing is gone yet. Gives the folders that stayed. */
export async function emptyOut(folders: string[], trash: (folder: string) => Promise<void>): Promise<string[]> {
  const left: string[] = [];
  for (const f of folders) {
    // it can stand in the project itself, and went along with it
    if (f !== folders[0] && !existsSync(f)) continue;
    try { await trash(f); } catch { if (f === folders[0]) return folders; left.push(f); }
  }
  return left;
}
