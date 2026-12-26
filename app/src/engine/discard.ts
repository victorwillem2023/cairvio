import { existsSync, lstatSync, realpathSync, rmdirSync, unlinkSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { DiscardLook } from '../shared/types';
import { folderOf, git, mainOf } from './changes';
import { POINTED_FOLDER } from './pointed';
import { takeData } from './quick';
import { mainRepoOfWorktree, samePath } from './worktree-env';

const SAFE_ID = /^[\w-]+$/;

/** Returns the per-session cache and temp directories owned by `id` (`cairvio-pointed/<id>`, `seen/<id>`, `used/<id>`). */
export function sessionCacheDirs(id: string, { data, temp }: { data: string; temp: string }): string[] {
  if (!SAFE_ID.test(id)) return [];
  return [join(temp, POINTED_FOLDER, id), join(data, 'seen', id), join(data, 'used', id)];
}

/** Deletes the per-session cache and temp directories for `id` without touching other sessions. */
export async function cleanSessionCaches(id: string, dirs: { data: string; temp: string }): Promise<void> {
  await Promise.all(sessionCacheDirs(id, dirs).map((d) => rm(d, { recursive: true, force: true }).catch(() => undefined)));
}

/** Safely removes a `node_modules` symlink or junction inside `folder` without following it into the main project. */
export function unlinkWorktreeModules(folder: string): void {
  const link = join(folder, 'node_modules');
  try {
    const st = lstatSync(link);
    if (st.isSymbolicLink()) unlinkSync(link);
    else if (process.platform === 'win32' && st.isDirectory()) { try { rmdirSync(link); } catch { /* real directory with files */ } }
  } catch { /* no node_modules entry */ }
}

const sameReal = (a: string, b: string) => {
  try { return samePath(realpathSync(a), realpathSync(b)); } catch { return samePath(a, b); }
};

/** True when `folder` is a distinct git worktree owned by `project` (never the main repo, a submodule, or another project's worktree). */
export function isWorktreeFolder(project: string, folder: string | null | undefined): folder is string {
  if (!folder || !existsSync(folder) || sameReal(folder, project)) return false;
  const owner = mainRepoOfWorktree(folder);
  return owner !== null && sameReal(owner, project);
}

/** Inspects a session's worktree and branch to report uncommitted files and unmerged commits before discarding. */
export async function inspectSessionDiscard(project: string, folderHint: string | null | undefined, topicHint: string | null | undefined): Promise<DiscardLook> {
  const topic = topicHint || null;
  const resolved = folderHint && existsSync(folderHint) ? folderHint : (topic ? await folderOf(project, topic).catch(() => null) : null);
  const folder = isWorktreeFolder(project, resolved) ? resolved : null;
  let loose: string[] = [];
  if (folder) {
    const raw = await git(folder, ['status', '--porcelain', '-z']).catch(() => '');
    loose = raw.split('\0').filter((l) => l.length > 3 && /^[ MADRCU?!]{2} /.test(l) && !/^\?\? node_modules\/?$/.test(l)).map((l) => l.slice(3));
  }
  let unmerged: string[] = [];
  if (topic) {
    const main = await mainOf(project).catch(() => 'main');
    const branch = main.replace(/^refs\/(?:heads|remotes\/origin)\//, '');
    if (topic !== branch && topic !== 'main' && topic !== 'master') {
      const has = await git(project, ['rev-parse', '--verify', '-q', `refs/heads/${topic}`]).catch(() => '');
      if (has.trim()) {
        const log = await git(project, ['rev-list', '--oneline', `${main}..refs/heads/${topic}`]).catch(() => '');
        unmerged = log.split('\n').map((l) => l.trim()).filter(Boolean);
      }
    }
  }
  return { folder, topic, loose, unmerged, hasChanges: loose.length > 0 || unmerged.length > 0 };
}

/** Removes a session's worktree and deletes its branch, safely unlinking `node_modules` and salvaging untracked `data/` first. */
export async function discardSessionWorktree(project: string, folderHint: string | null | undefined, topicHint: string | null | undefined): Promise<void> {
  const topic = topicHint || null;
  const resolved = folderHint && existsSync(folderHint) ? folderHint : (topic ? await folderOf(project, topic).catch(() => null) : null);
  if (isWorktreeFolder(project, resolved)) {
    await takeData(resolved, project).catch(() => undefined);
    unlinkWorktreeModules(resolved);
    await git(project, ['worktree', 'remove', '--force', resolved]).catch(() => undefined);
    if (existsSync(resolved) && isWorktreeFolder(project, resolved)) {
      unlinkWorktreeModules(resolved);
      if (!lstatSync(join(resolved, 'node_modules'), { throwIfNoEntry: false })?.isSymbolicLink()) {
        await rm(resolved, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    await git(project, ['worktree', 'prune']).catch(() => undefined);
  }
  if (topic) {
    const main = (await mainOf(project).catch(() => 'main')).replace(/^refs\/(?:heads|remotes\/origin)\//, '');
    if (topic !== main && topic !== 'main' && topic !== 'master') {
      await git(project, ['branch', '-D', topic]).catch(() => undefined);
    }
  }
}
