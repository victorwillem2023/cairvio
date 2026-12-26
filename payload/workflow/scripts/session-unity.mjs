// Unity takes in every file of a game before it can do anything, which takes minutes to an hour in a new folder. What it made of them
// (the Library folder, never in git) is copied from the main folder, so a session starts from there. The same is left out as in
// Unity's own `unity vcs git worktree add`: PackageCache, which Unity fills again from what this computer has.
import { constants, cpSync, existsSync, lstatSync, readdirSync, rmSync, statfsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gitQuiet } from './session-core.mjs';
import { standalone } from '../tools/lib/standalone.mjs';
import { openInUnity } from '../tools/lib/unity.mjs';

/** Where the Unity game stands in a folder of this repository, or null when the project is none. */
export const unityGameIn = (dir) => (standalone?.engine === 'Unity' ? join(dir, relative(standalone.worktreeRoot, standalone.projectRoot), standalone.engineFolder ?? '.') : null);

function sizeOf(dir) {
  let sum = 0;
  for (const f of readdirSync(dir, { withFileTypes: true })) sum += f.isDirectory() ? sizeOf(join(dir, f.name)) : f.isFile() ? lstatSync(join(dir, f.name)).size : 0;
  return sum;
}

/** Copies Unity's prepared files from the main folder's game to the session's. Never a reason to fail: without them Unity only takes longer. */
export function seedUnity(main, dir) {
  const from = unityGameIn(main), to = unityGameIn(dir);
  if (!from || !existsSync(join(from, 'Library')) || existsSync(join(to, 'Library')) || !gitQuiet(to, 'check-ignore', 'Library/x')) return;
  // Unity writes in them while it runs, and half of a change is worse than none
  if (openInUnity(from)) return console.log('Unity: the game is open in the main folder, so its prepared files were not copied. The first check in this session takes longer.');
  const parts = readdirSync(join(from, 'Library')).filter((f) => f !== 'PackageCache');
  try {
    const need = parts.reduce((n, f) => { const p = join(from, 'Library', f); return n + (lstatSync(p).isDirectory() ? sizeOf(p) : lstatSync(p).size); }, 0), disk = statfsSync(to);
    if (disk.bavail * disk.bsize < need * 2) return console.log(`Unity: its prepared files (${Math.ceil(need / 1e9)} GB) were not copied, because the disk is too full. The first check in this session takes longer.`);
    // a disk that can share the same bytes between two files does so (COPYFILE_FICLONE)
    for (const f of parts) cpSync(join(from, 'Library', f), join(to, 'Library', f), { recursive: true, preserveTimestamps: true, mode: constants.COPYFILE_FICLONE });
  } catch (e) {
    rmSync(join(to, 'Library'), { recursive: true, force: true });
    console.log(`Unity: its prepared files could not be copied (${e.code ?? e.message}). The first check in this session takes longer.`);
  }
}

/** Before a session's folder is taken away: what isn't saved in Unity would be lost with it. */
export function refuseOpenUnity(dir) {
  const game = unityGameIn(dir);
  if (game && openInUnity(game)) throw new Error(`The game in ${dir} is open in Unity, maybe with something that isn't saved. Ask the owner to save it and close Unity, then run this again.`);
}
