import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './changes';

/** What Godot writes by itself beside the files of a game as soon as the game is opened. */
const BY_GODOT = /\.(?:uid|import)$/, PRESETS = /(?:^|\/)export_presets\.cfg$/;

/**
 * Brings a folder where nothing was done yet to the newest of the project's own folder, and says whether it is there now.
 * What only opening the game wrote is taken away first, or the old game would stay forever. Anything else in the way stays as it is.
 */
export async function freshen(project: string, folder: string): Promise<boolean> {
  const status = async () => (await git(folder, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'])).split('\0').filter(Boolean).map((l) => ({ is: l.slice(0, 2), file: l.slice(3) }));
  const all = await status(), byItself = (x: (typeof all)[number]) => (x.is === '??' && (BY_GODOT.test(x.file) || PRESETS.test(x.file))) || (/^ [MD]$/.test(x.is) && BY_GODOT.test(x.file));
  if (!all.every(byItself)) return false;
  for (const { is, file } of all) if (is === '??') rmSync(join(folder, file), { force: true }); else await git(folder, ['checkout', '--', `:(literal)${file}`]);
  const newest = (await git(project, ['rev-parse', 'HEAD'])).trim();
  await git(folder, ['merge', '--ff-only', '-q', newest]);
  return (await git(folder, ['rev-parse', 'HEAD'])).trim() === newest;
}
