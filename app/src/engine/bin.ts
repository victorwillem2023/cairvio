import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Throwing } from '../shared/types';
import { git } from './changes';
import { samePlace } from './nearby';

// The bin of Cairvio. A folder that is thrown away stays where it is for thirty days, so taking it out again can't fail halfway. Then it
// goes to the computer's own bin, never straight off the disk. Nothing online is ever touched.

export const DAYS = 30;
export const untilOf = (at: number) => at + DAYS * 86_400_000;
/** What was still being written the moment it was thrown away isn't work that came later. */
const SETTLES = 5 * 60_000;

export const real = (path: string) => { try { return samePlace(realpathSync.native(path)); } catch { return samePlace(path); } };
const holds = (folder: string, path: string) => { const to = relative(real(folder), real(path)); return !to || (to !== '..' && !to.startsWith(`..${sep}`) && !isAbsolute(to)); };

/** Like `real`, also for a path whose last part is gone. */
const stood = (path: string): string => { try { return samePlace(realpathSync.native(path)); } catch { const up = dirname(path); return up === path ? samePlace(path) : samePlace(join(stood(up), basename(path))); } };

/** Where the `.git` file of a session folder says its git is. Undefined: it isn't one. */
export function pointsTo(folder: string): string | undefined {
  try { const to = /^gitdir: (.+?)\r?\n?$/.exec(readFileSync(join(folder, '.git'), 'utf8'))?.[1]; return to && resolve(folder, to); } catch { return undefined; }
}
/** Whether a session folder says itself that it belongs to this project. The project's own list isn't enough: a copy of a project still lists the folders of the first one, and something else can stand where a folder was. */
const belongs = (folder: string, project: string) => { const to = pointsTo(folder); return Boolean(to) && dirname(stood(to!)) === stood(join(project, '.git', 'worktrees')); };

/** What else is in these folders. `stranger`: a session folder that is the work of another project, also of one Cairvio doesn't know. `whole`: projects with a git of their own. */
export async function insideOf(folders: string[], project: string): Promise<{ stranger?: string; whole: string[] }> {
  const whole: string[] = [], kept = (to: string) => join(project, '.git', 'worktrees', basename(to));
  const gitdir = (at: string) => { try { return resolve(at, readFileSync(join(at, 'gitdir'), 'utf8').trim()); } catch { return undefined; } };
  const foreign = (folder: string) => {
    const to = pointsTo(folder);
    // its git goes along, like that of a submodule
    if (!to || holds(join(project, '.git'), to) || folders.some((f) => holds(f, to))) return false;
    const was = gitdir(kept(to)), here = join(folder, '.git');
    // copied along with the project, or from before it got another name: this git knows it too, in the same place in the project
    const along = Boolean(was) && folders.some((f) => holds(f, folder) && samePlace(was!).endsWith(samePlace(sep + relative(f, here))));
    if (!existsSync(to)) return !along;
    const back = gitdir(to);
    return !along || !back || stood(back) === stood(here);
  };
  const look = async (dir: string): Promise<string | undefined> => {
    // a folder can be gone again by now, when something is still being built in it
    const all = await readdir(dir, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return []; throw e; });
    for (const f of all) {
      if (f.name === '.git') {
        if (f.isFile() && foreign(dir)) return dir;
        if (f.isDirectory() && dir !== project && existsSync(join(dir, '.git', 'HEAD'))) whole.push(dir);
      } else if (f.isDirectory() && f.name !== 'node_modules') { const found = await look(join(dir, f.name)); if (found) return found; }
    }
    return undefined;
  };
  for (const f of folders) { const stranger = await look(f); if (stranger) return { stranger, whole }; }
  return { whole };
}

/** The folders of its sessions, that git keeps beside the project. In the computer's own way of writing: git says C:/ on Windows, and its bin takes only C:\. */
async function besides(project: string): Promise<{ own: string[]; apart: string[] }> {
  const [first, ...more] = [...(await git(project, ['worktree', 'list', '--porcelain'])).matchAll(/^worktree (.+)$/gm)].map((m) => resolve(m[1]!.trim()));
  // with a damaged .git, git answers for a project around this one
  if (!first || real(first) !== real(project)) throw Error('Another project answered.');
  // the project got another name since: its folders still say the old one, and so would those of a project that was copied and then moved
  const lost = (f: string) => { const to = pointsTo(f); return Boolean(to) && !existsSync(to!); };
  return { own: more.filter((f) => belongs(f, project)), apart: more.filter((f) => !belongs(f, project) && lost(f) && !holds(project, f)) };
}

/** Tells one project from another that comes to stand in the same place: git makes this folder once. 0: it has no git. */
export const birthOf = (project: string): number => statSync(join(project, '.git'), { throwIfNoEntry: false })?.birthtimeMs ?? 0;

/** Why the folder can't go, or all folders that go. `others`: what may never go along, like other projects and the person's own folder. */
export async function foldersOf(project: string, others: string[]): Promise<{ stays: string } | { folders: string[]; apart: string[]; whole: string[] }> {
  if (lstatSync(project, { throwIfNoEntry: false })?.isSymbolicLink()) return { stays: 'This is a link to a folder somewhere else. That folder stays.' };
  // only a folder that is one whole project: anything else can hold more than Cairvio knows of
  if (!statSync(join(project, '.git'), { throwIfNoEntry: false })?.isDirectory()) return { stays: 'This folder isn’t a project of its own in git, so there can be other things in it. Its folder stays.' };
  let folders: string[], apart: string[], inside: Awaited<ReturnType<typeof insideOf>>;
  try { const b = await besides(project); folders = [project, ...b.own]; apart = b.apart; inside = await insideOf(folders, project); } catch { return { stays: 'Cairvio couldn’t find out what belongs to this project. Its folder stays.' }; }
  const inIt = others.find((o) => existsSync(o) && folders.some((f) => holds(f, o)));
  if (inIt) return { stays: `${inIt} is in it, and that isn’t thrown away. Its folder stays.` };
  if (inside.stranger) return { stays: `${inside.stranger} is in it, and seems to be the work of another project. Its folder stays, unless you move or delete that one first.` };
  const within = folders.slice(1).find((f) => others.some((o) => holds(o, f) && !holds(o, project)));
  return within ? { stays: `${within} belongs to it, and is in a project that isn’t thrown away. Its folder stays.` } : { folders, apart, whole: inside.whole };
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
  let online = await onlineOf(project, all.folders);
  // what git says about this project says nothing about another one in it
  if (online === 'all') for (const p of all.whole) if (await onlineOf(p, [p]) !== 'all') { online = 'part'; break; }
  return { made, linked, ...(all.whole.length ? { whole: all.whole } : {}), online: all.apart.length && online === 'all' ? 'part' : online, sessions: all.folders.length - 1, ...(all.apart.length ? { apart: all.apart } : {}) };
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
export const leftOf = (project: string, sessions: string[], others: string[]) => sessions.filter((f) => belongs(f, project) && !others.some((o) => holds(f, o)));

/** Hands the folders to the computer's own bin, one after the other. The project goes first: when that fails, nothing is gone yet. Gives the folders that stayed. `went`: the project itself is gone. */
export async function emptyOut(folders: string[], trash: (folder: string) => Promise<void>, went: () => void): Promise<string[]> {
  const left: string[] = [];
  for (const f of folders) {
    // it can stand in the project itself, and went along with it
    if (f !== folders[0] && !existsSync(f)) continue;
    try { await trash(f); } catch { if (f === folders[0]) return folders; left.push(f); continue; }
    if (f === folders[0]) went();
  }
  return left;
}
