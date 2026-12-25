import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Exported } from '../shared/types';

/** Where the skill for Godot puts a game that is ready to give away: `dist/windows` of the repository, also for a game in a part of it. */
function placeOf(project: string): string {
  for (let at = project; ; at = dirname(at)) if (existsSync(join(at, '.git')) || at === dirname(at)) return join(at === dirname(at) ? project : at, 'dist', 'windows');
}

/** The games of a project that start with a double click, the newest first. */
export function exportedIn(project: string): (Exported & { file: string })[] {
  const folder = placeOf(project);
  try {
    return readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile() && /\.exe$/i.test(f.name) && !/\.console\.exe$/i.test(f.name)).map((f) => {
      const file = join(folder, f.name), is = statSync(file);
      return { name: f.name.replace(/\.exe$/i, ''), at: is.mtimeMs, size: is.size, file };
    }).sort((a, b) => b.at - a.at);
  } catch { return []; }
}
