// A session's folder can hold a game that is open in Godot or Unity. Used by session.mjs and session-pr.mjs, before anything takes that folder away.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { refuseOpenUnity } from './session-unity.mjs';

/** Cairvio's window leaves this among what git keeps about a folder whose game is open in Godot: taking the folder away would lose what isn't saved there. */
export function refuseOpenGame(dir) {
  refuseOpenUnity(dir);
  let pid;
  try {
    const mark = join(resolve(dir, execFileSync('git', ['-C', dir, 'rev-parse', '--git-dir'], { encoding: 'utf8', windowsHide: true }).trim()), 'cairvio-godot.json'), open = JSON.parse(readFileSync(mark, 'utf8'));
    // Godot writes in "now" each second: after a break its number can be another program's. Before it speaks it is starting, for ten minutes at most
    const starts = !existsSync(open.now);
    if (Date.now() - statSync(starts ? mark : open.now).mtimeMs > (starts ? 600_000 : 120_000)) return;
    if (!starts) { pid = open.pid; if (pid) process.kill(pid, 0); }
  } catch (e) { if (e.code !== 'EPERM' || !pid) return; }
  throw new Error(`The game in ${dir} is open in Godot, maybe with something that isn't saved. Ask the owner to save it and close Godot, then run this again.`);
}
