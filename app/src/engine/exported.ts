import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Exported } from '../shared/types';

/** Where the skill for Godot puts a game that is ready to give away: `dist/windows` of the repository, also for a game in a part of it, and `dist/linux` and `dist/mac` beside that. */
function placeOf(project: string): string {
  for (let at = project; ; at = dirname(at)) if (existsSync(join(at, '.git')) || at === dirname(at)) return join(at === dirname(at) ? project : at, 'dist');
}

/** The games of a project that start with a double click, the newest first. */
export function exportedIn(project: string): (Exported & { file: string })[] {
  return ([['windows', 'Windows', /(?<!\.console)\.exe$/i], ['linux', 'Linux', /\.(?:x86_64|x86_32|arm64)$/i], ['mac', 'Mac', /\.zip$/i]] as const).flatMap(([place, on, ends]) => {
    const folder = join(placeOf(project), place);
    try {
      return readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile() && ends.test(f.name)).map((f) => {
        const file = join(folder, f.name), is = statSync(file), name = f.name.replace(ends, '');
        // the name is how the window asks for it, so each computer has its own
        return { name: on === 'Windows' ? name : `${name} for ${on}`, on, at: is.mtimeMs, size: is.size, file };
      });
    } catch { return []; }
  }).sort((a, b) => b.at - a.at);
}
