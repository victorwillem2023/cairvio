import { existsSync, readdirSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';

/** Finishing took this folder away. On Windows it stays there without anything in it for as long as a program works in it, and the agent is one. */
export function emptied(folder: string): boolean {
  if (existsSync(join(folder, '.git'))) return false;
  // a file near the top is enough, and with real packages in it the whole would be long
  const bare = (at: string): boolean => { const all = readdirSync(at, { withFileTypes: true }); return all.every((e) => e.isDirectory()) && all.every((e) => bare(join(at, e.name))); };
  try { return bare(folder); } catch { return false; }
}
/** Its folder is no longer there to work in. */
export const isOver = (folder: string) => !existsSync(folder) || emptied(folder);

/** Takes away what is left of it: only folders without a file in them. True when it is gone. */
export function clearAway(folder: string): boolean {
  if (existsSync(folder) && emptied(folder)) try {
    const inside = readdirSync(folder, { recursive: true, withFileTypes: true }).map((e) => join(e.parentPath, e.name)).sort((a, b) => b.length - a.length);
    for (const at of [...inside, folder]) rmdirSync(at);
  } catch { /* something still works in it */ }
  return !existsSync(folder);
}

interface Talk { /** Where its agent was started. */ startedIn: string | undefined; serving: unknown[]; idleSince: number | null; sleep: () => void; ending: Promise<void> | undefined }
/** Lets go of the finished folder: an agent that began in it holds it, so it sleeps once it has nothing to do, and its next words start it in the project. One that keeps an app running stays, because that would end with it. */
export async function letGoOf(folder: string, talk: () => Talk | undefined, pause = 1000, most = 600): Promise<boolean> {
  for (let n = 0; n < most; n++) {
    if (!isOver(folder)) return false;
    const s = talk();
    if (s && s.startedIn === folder && !s.serving.length && s.idleSince !== null) { s.sleep(); await s.ending; }
    if (clearAway(folder)) return true;
    await new Promise((r) => { setTimeout(r, pause).unref(); });
  }
  return false;
}
