// Unity takes in every file of a game before it can do anything, which takes minutes to an hour in a new folder, and it changes some of
// the game's own settings on the way. What it made of them (the Library folder, never in git) is copied from the main folder just before
// Unity is first asked in a folder of its own, however that folder was made. PackageCache goes along: without it Unity's first run stops
// on a package that came from git ("package.json cannot be found", measured with Unity 6000.7).
import { execFileSync, spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, lstatSync, readdirSync, rmSync, statfsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** Says which running Unity has the game open, so Unity refuses a copy that has it. */
const RUNNING = 'EditorInstance.json';

function sizeOf(dir) {
  let sum = 0;
  for (const f of readdirSync(dir, { withFileTypes: true })) sum += f.isDirectory() ? sizeOf(join(dir, f.name)) : f.isFile() ? lstatSync(join(dir, f.name)).size : 0;
  return sum;
}

/** Many small files: Windows' own robocopy takes several at a time. Any code under 8 means that all of it is there. */
function copyAll(from, to) {
  if (process.platform === 'win32') {
    const r = spawnSync('robocopy', [from, to, '/E', '/MT:16', '/R:1', '/W:1', '/XF', join(from, RUNNING), '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { windowsHide: true, stdio: 'ignore' });
    if (r.status !== null && r.status < 8) return;
  }
  // a disk that can share the same bytes between two files does so (COPYFILE_FICLONE)
  for (const f of readdirSync(from)) if (f !== RUNNING) cpSync(join(from, f), join(to, f), { recursive: true, preserveTimestamps: true, mode: constants.COPYFILE_FICLONE });
}

/**
 * Copies Unity's prepared files from the main folder's game, also while it is open there. `root`: this folder, `inside`: where the game
 * stands in it. Returns what to say about it, or ''. Never a reason to fail: without them Unity only takes longer.
 */
export function bringLibrary(root, inside) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir'), to = join(root, inside, 'Library'), from = join(dirname(common), inside, 'Library');
  if (basename(common) !== '.git' || existsSync(to) || !existsSync(from)) return '';
  try { git('check-ignore', '-q', join(inside, 'Library', 'x')); } catch { return ''; }
  try {
    const need = sizeOf(from), disk = statfsSync(root);
    if (disk.bavail * disk.bsize < need * 2) return `. The disk is too full to copy what Unity prepared in the main folder (${Math.ceil(need / 1e9)} GB), so this took longer`;
    copyAll(from, to);
    return '. It started from a copy of what Unity prepared in the main folder';
  } catch (e) {
    rmSync(to, { recursive: true, force: true });
    return `. What Unity prepared in the main folder could not be copied (${e.code ?? e.message}), so this took longer`;
  }
}
