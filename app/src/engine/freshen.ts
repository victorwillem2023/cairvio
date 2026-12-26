import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './changes';
import { linkPackages, standsStill, wayOf, type Workshop } from './workshop';

const isLink = (path: string) => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };
/** What git shows as changed in a folder, without what is no part of the project: Godot's own cache, and the packages that Cairvio borrows. */
const changedIn = async (folder: string) => (await git(folder, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'])).split('\0').filter(Boolean).map((l) => ({ is: l.slice(0, 2), file: l.slice(3) }))
  .filter(({ is, file }) => is !== '??' || !(/(?:^|\/)\.godot\//.test(file) || (/(?:^|\/)node_modules\/?$/.test(file) && isLink(join(folder, file.replace(/\/$/, ''))))));
/** Whether something in this folder isn't committed, so a copy that starts from the last commit doesn't have it. The .uid files that Godot puts beside each script hold nothing of the person's. */
export const unsavedIn = async (folder: string) => (await changedIn(folder)).some(({ is, file }) => is !== '??' || !/\.uid$/.test(file));

const headOf = async (folder: string) => (await git(folder, ['rev-parse', 'HEAD'])).trim();
/** Whether the project has a commit that this folder doesn't have yet. */
export const isBehind = async (project: string, folder: string) => git(folder, ['merge-base', '--is-ancestor', await headOf(project), 'HEAD']).then(() => false, () => true);

/**
 * Brings a folder where nothing was said yet to the newest of the project's own folder, and says whether it has that now.
 * It throws nothing away: git itself refuses when something that was changed here, by hand or by Godot, is in the way.
 */
export async function freshen(project: string, folder: string): Promise<boolean> {
  if (!(await isBehind(project, folder))) return true;
  return git(folder, ['merge', '--ff-only', '-q', await headOf(project)]).then(() => true, () => false);
}

/** The same for a folder whose app may be running: one that reads its code only at the start would go on showing the old code. */
export async function reopen(project: string, folder: string, id: string, shop: Pick<Workshop, 'url' | 'again'>): Promise<boolean> {
  const moves = await isBehind(project, folder);
  if (!(await freshen(project, folder))) return false;
  await linkPackages(project, folder).catch(() => undefined);
  const way = wayOf(folder);
  if (moves && way && shop.url(id) && standsStill(folder, way)) await shop.again(id, folder, way);
  return true;
}
