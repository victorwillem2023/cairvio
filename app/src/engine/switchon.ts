import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Phase, SwitchOn } from '../shared/types';
import { git, mainOf } from './changes';
import { commit, lastLine } from './starting';

type Cairvio = (cwd: string, args: string[]) => Promise<string>;
const LEVELS = '.cairvio/levels.json';

/** What Cairvio would add to a project that doesn't use it yet, and why it can't be switched on right now. Nothing changes. */
export async function lookAtSwitch(cairvio: Cairvio, project: string, agents: string[]): Promise<SwitchOn> {
  const no = (why: string): SwitchOn => ({ files: [], why });
  try { await git(project, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { return no('This folder has no saved history yet. Cairvio needs git with at least one commit in it.'); }
  if ((await git(project, ['rev-parse', '--show-prefix'])).trim()) return no('This is a folder inside a project, and Cairvio belongs in the top one. Open that folder instead.');
  // sessions start from main, so on another branch they would not have it
  const [main, here] = await Promise.all([mainOf(project), git(project, ['symbolic-ref', '-q', 'HEAD']).then((s) => s.trim(), () => '')]);
  const name = main.replace(/^refs\/(?:heads|remotes\/origin)\//, '');
  if (main !== 'HEAD' && here !== `refs/heads/${name}`) return no(`This folder doesn’t stand on “${name}” now, and that is where Cairvio belongs. Switch to “${name}” first.`);
  let files: string[];
  try {
    const { corePaths = [], optInPaths = [] } = JSON.parse(await cairvio(project, ['init', '--agents', agents.join(','), '--dry-run', '--json'])) as { corePaths?: string[]; optInPaths?: string[] };
    files = [...new Set([...corePaths, ...optInPaths, LEVELS])];
  } catch (e) {
    return no(/ENOENT|not recognized|not found/i.test(`${(e as Error).message}`) ? 'The command “cairvio” isn’t on this computer yet. Install it once from your Cairvio folder; the README there says how.' : `Cairvio can’t be switched on here: ${lastLine(e)}`);
  }
  const open = (await git(project, ['status', '--porcelain', '--untracked-files=all', '-z', '--', ...files])).split('\0').filter(Boolean);
  if (open.length) return no(`These files have changes that aren’t committed: ${open.map((l) => l.slice(3)).join(', ')}. Commit them first, so nothing of yours gets mixed in.`);
  // git says nothing about a file it was told to leave out, so a change to it could not be taken back
  const left = (await git(project, ['check-ignore', '--', ...files]).catch(() => '')).split('\n').filter(Boolean);
  if (left.length) return no(`Git is told to leave these files out: ${left.join(', ')}. Cairvio keeps them with your project, so take them out of .gitignore first.`);
  return { files: files.map((path) => ({ path, there: existsSync(join(project, path)) })) };
}

/** Switches it on and commits only what that added, because sessions start from main. */
export async function switchOn(cairvio: Cairvio, project: string, agents: string[], phase: Phase): Promise<void> {
  const { files, why } = await lookAtSwitch(cairvio, project, agents);
  if (why) throw Error(why);
  try { await cairvio(project, ['init', '--agents', agents.join(',')]); } catch (e) { throw Error(`Cairvio couldn’t be switched on: ${lastLine(e)}`); }
  const levels = join(project, LEVELS);
  if (!existsSync(levels)) { mkdirSync(dirname(levels), { recursive: true }); writeFileSync(levels, `${JSON.stringify({ phase }, null, 2)}\n`); }
  await commit(project, files.map((f) => f.path).filter((p) => existsSync(join(project, p))), 'Switch Cairvio on');
}
