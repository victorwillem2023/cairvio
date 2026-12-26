// Exact version validation, local cache lookup and main-pin comparison. Never substitutes latest.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export const EXACT_VERSION = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/;

/** Accepts only exact MAJOR.MINOR.PATCH release numbers. Rejects paths, URLs, ranges and tags. */
export function isExactVersion(v) {
  return typeof v === 'string' && EXACT_VERSION.test(v);
}

/** Compares two exact version strings: >0 if a > b, <0 if a < b, 0 if equal. */
export function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/** Returns the cache directory for an exact version under CAIRVIO_HOME. */
export function versionDir(home, ver) {
  if (!isExactVersion(ver)) throw Error('Invalid exact version: ' + JSON.stringify(ver) + ' (expected X.Y.Z)');
  return join(home, 'versions', ver);
}

/** True only when an atomically promoted, complete runtime matching `ver` exists in `home`. */
export function isInstalledVersion(home, ver) {
  if (!isExactVersion(ver)) return false;
  const dir = versionDir(home, ver);
  if (!existsSync(join(dir, '.complete'))) return false;
  if (!existsSync(join(dir, 'bin/cairvio.mjs'))) return false;
  try {
    return readFileSync(join(dir, 'VERSION'), 'utf8').trim() === ver;
  } catch {
    return false;
  }
}

/** Resolves the exact runtime for `pinnedVersion`: bundled match first, then cached exact release, else error. */
export function resolveRuntime({ pinnedVersion, bundledVersion, bundledRoot, home }) {
  if (!isExactVersion(pinnedVersion)) {
    throw Error('cairvio.json: version must be an exact release number (X.Y.Z), got ' + JSON.stringify(pinnedVersion));
  }
  if (pinnedVersion === bundledVersion) {
    return { source: 'bundled', version: bundledVersion, root: bundledRoot, bin: join(bundledRoot, 'bin/cairvio.mjs') };
  }
  if (isInstalledVersion(home, pinnedVersion)) {
    const root = versionDir(home, pinnedVersion);
    return { source: 'cached', version: pinnedVersion, root, bin: join(root, 'bin/cairvio.mjs') };
  }
  const old = isExactVersion(bundledVersion) && compareVersions(pinnedVersion, bundledVersion) > 0 ? `. This computer has ${bundledVersion}: update Cairvio here, or run` : '. Run';
  throw Error(`Project requires Cairvio ${pinnedVersion}, which is not installed locally${old}: cairvio setup --version ${pinnedVersion} --from <the file cairvio-${pinnedVersion}.tgz>. In a copy of the Cairvio repository at that version, npm run pack:cairvio makes that file in dist-cairvio`);
}

/** The version a project asks for when that is newer than `ver`, read without judging the rest of its settings; else null. */
export function newerPin(root, ver) {
  try {
    const pinned = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8'))?.version;
    return isExactVersion(pinned) && compareVersions(pinned, ver) > 0 ? pinned : null;
  } catch { return null; }
}

/** Returns main's pinned version if this is a linked session worktree and main pins a newer exact version, else null. */
export function newerMainPin(context, sessionVersion) {
  if (!context?.mainWorktreeRoot || !context?.worktreeRoot) return null;
  if (context.mainWorktreeRoot === context.worktreeRoot) return null;
  const rel = context.projectRoot ? relative(context.worktreeRoot, context.projectRoot) : '';
  const mainFile = join(context.mainWorktreeRoot, rel, 'cairvio.json');
  if (!existsSync(mainFile)) return null;
  try {
    const mainVer = JSON.parse(readFileSync(mainFile, 'utf8'))?.version;
    if (isExactVersion(mainVer) && isExactVersion(sessionVersion) && compareVersions(mainVer, sessionVersion) > 0) {
      return mainVer;
    }
  } catch { /* ignore unreadable main config */ }
  return null;
}

/**
 * The folder whose version judges a handover, a finish or a merge asked for from another folder: the session's own, when it moved to a newer
 * Cairvio than the folder the command was given in. The checks and the review ran there with that version, and an older one takes neither.
 */
export function judgedIn(context, args, version) {
  const at = args.findIndex((a) => ['--handover', '--finish', '--merge'].includes(a)), topic = at < 0 ? null : args[at + 1];
  if (!topic || topic.startsWith('-')) return null;
  try {
    const list = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: context.projectRoot, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const block = list.split(/\r?\n\r?\n/).map((b) => b.split(/\r?\n/)).find((b) => b.includes(`branch refs/heads/${topic}`));
    const folder = block && join(block[0].replace(/^worktree /, ''), relative(context.worktreeRoot, context.projectRoot));
    return folder && newerPin(folder, version) ? folder : null;
  } catch { return null; }
}
