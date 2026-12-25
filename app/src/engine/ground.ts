import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { posix, relative, resolve, sep } from 'node:path';
import type { Ground } from '../shared/world';
import { levelsOf, type Level } from './levels';

// The ground of a level and the pictures of a game, read from the project when somebody looks at them.

/** A bigger picture is a painting, and no sheet or face. */
const BIG = 12 << 20;
const KINDS: Record<string, string> = { '.png': 'png', '.webp': 'webp', '.jpg': 'jpeg', '.jpeg': 'jpeg' };
/** The file itself, when it lies in the project. A link that leads out of it is no part of the game. */
function own(project: string, file: string): string | null {
  const at = resolve(project, file);
  if (!existsSync(at)) return null;
  const way = relative(realpathSync(project), realpathSync(at));
  return !way || way.startsWith('..') || resolve(way) === way || way.split(sep)[0] === '.git' || !statSync(at).isFile() ? null : at;
}
const textOf = (project: string) => (file: string) => { const at = own(project, file); return at && statSync(at).size <= BIG ? readFileSync(at, 'utf8') : undefined; };
/** Where Godot's own ways begin: the nearest folder above with a project in it. */
function homeOf(project: string, file: string): string {
  for (let dir = posix.dirname(file); ; dir = posix.dirname(dir)) { if (existsSync(resolve(project, dir, 'project.godot'))) return dir; if (dir === '.' || dir === '/' || dir.startsWith('..')) return '.'; }
}
/** One file can hold hundreds of levels, and they are asked one by one. */
let last: { key: string; levels: Level[] } | null = null;
export function groundOf(project: string, file: string, part?: string): Ground | null {
  const read = textOf(project), at = /\.(?:tmx|tmj|ldtk|tscn|json)$/i.test(file) ? own(project, file) : null, key = at ? `${at}\n${statSync(at).mtimeMs}\n${statSync(at).size}` : '';
  if (!at) return null;
  if (last?.key !== key) { const text = read(file); last = { key, levels: text ? levelsOf(text, file, homeOf(project, file), read) : [] }; }
  return last.levels.find((l) => l.part === part)?.ground?.() ?? null;
}
/** Pictures of the game by their file. One that isn't there any more is left out. */
export function picturesOf(project: string, files: readonly string[]): Record<string, string> {
  return Object.fromEntries(files.slice(0, 80).flatMap((f) => {
    const kind = KINDS[posix.extname(f).toLowerCase()], at = kind ? own(project, f) : null;
    return at && statSync(at).size <= BIG ? [[f, `data:image/${kind};base64,${readFileSync(at).toString('base64')}`]] : [];
  }));
}
