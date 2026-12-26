import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './changes';

/** What Godot writes by itself beside the files of a game as soon as the game is opened. */
const BY_GODOT = /\.(?:uid|import)$/, PRESETS = /(?:^|\/)export_presets\.cfg$/;

interface Changed { is: string; file: string }
const statusOf = async (folder: string): Promise<Changed[]> => (await git(folder, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'])).split('\0').filter(Boolean).map((l) => ({ is: l.slice(0, 2), file: l.slice(3) }));
const byItself = ({ is, file }: Changed) => (is === '??' && (BY_GODOT.test(file) || PRESETS.test(file))) || (/^ [MD]$/.test(is) && BY_GODOT.test(file));
/** Whether somebody changed something in this folder that isn't committed. A copy of the project starts from its last commit, so it doesn't have that. */
export const unsavedIn = async (folder: string) => !(await statusOf(folder)).every(byItself);

/**
 * Brings a folder where nothing was done yet to the newest of the project's own folder, and says whether it is there now.
 * What only opening the game wrote is taken away first, or the old game would stay forever. Anything else in the way stays as it is.
 */
export async function freshen(project: string, folder: string): Promise<boolean> {
  const all = await statusOf(folder);
  if (!all.every(byItself)) return false;
  for (const { is, file } of all) if (is === '??') rmSync(join(folder, file), { force: true }); else await git(folder, ['checkout', '--', `:(literal)${file}`]);
  const newest = (await git(project, ['rev-parse', 'HEAD'])).trim();
  await git(folder, ['merge', '--ff-only', '-q', newest]);
  return (await git(folder, ['rev-parse', 'HEAD'])).trim() === newest;
}
