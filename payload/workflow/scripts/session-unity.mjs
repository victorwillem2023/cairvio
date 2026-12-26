// What a session of a Unity game needs besides git: that nobody loses what is still open in Unity.
import { join, relative } from 'node:path';
import { standalone } from '../tools/lib/standalone.mjs';
import { openInUnity } from '../tools/lib/unity.mjs';

/** Where the Unity game stands in a folder of this repository, or null when the project is none. */
const unityGameIn = (dir) => (standalone?.engine === 'Unity' ? join(dir, relative(standalone.worktreeRoot, standalone.projectRoot), standalone.engineFolder ?? '.') : null);

/** Before a session's folder is taken away: what isn't saved in Unity would be lost with it. */
export function refuseOpenUnity(dir) {
  const game = unityGameIn(dir);
  if (game && openInUnity(game)) throw new Error(`The game in ${dir} is open in Unity, maybe with something that isn't saved. Ask the owner to save it and close Unity, then run this again.`);
}
