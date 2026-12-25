import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { InGame, Shot } from '../shared/cast';
import { readCast } from './cast';
import { godotIn } from './engine';
import { readKept, saveFile } from './save';

/** Runs ingame.mjs of the Godot tool, and gives what it printed. */
export type ShowIn = (args: string[]) => Promise<string>;
const MOST_SCENES = 200, SKIP = /^(?:\.|addons$|node_modules$)/;

/** The scenes a character can stand in, the one the game starts with first. */
export function scenesOf(game: string): string[] {
  const all: string[] = [], walk = (dir: string) => {
    for (const f of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (all.length >= MOST_SCENES || SKIP.test(f.name)) continue;
      const path = join(dir, f.name);
      if (f.isDirectory()) { if (!existsSync(join(path, '.gdignore'))) walk(path); } else if (f.name.endsWith('.tscn')) all.push(relative(game, path).replaceAll('\\', '/'));
    }
  };
  walk(game);
  const main = /^run\/main_scene="res:\/\/([^"]+)"/m.exec(readFileSync(join(game, 'project.godot'), 'utf8'))?.[1];
  // the scenes of the characters themselves are no place to stand in
  const places = all.filter((s) => s === main || !s.startsWith('characters/'));
  return main && places.includes(main) ? [main, ...places.filter((s) => s !== main)] : places;
}

/** The pictures of characters in their game. They stay on this computer, outside the project. */
export class Shots {
  private busy: Promise<unknown> = Promise.resolve();
  constructor(private readonly dir: string, private readonly show: ShowIn) {}

  /** The last picture of someone in a scene. `make`: has the engine make a new one first. */
  async of(project: string, key: string, asked: string, make: boolean): Promise<InGame> {
    const game = godotIn(project), file = readCast(project).people.find((m) => m.key === key)?.file;
    if (!game || !file) throw Error('There is nothing in the game yet to show.');
    const scenes = scenesOf(game), scene = scenes.includes(asked) ? asked : scenes[0] ?? '';
    if (!scene) return { scenes, scene };
    const character = relative(game, join(project, file)).replaceAll('\\', '/');
    if (character.startsWith('..')) throw Error(`${file} is outside the folder of the game, so Godot can’t open it. Ask your agent to put it in the game.`);
    const id = createHash('sha256').update(JSON.stringify([project, key, scene])).digest('hex').slice(0, 24), [picture, facts] = [join(this.dir, `${id}.webp`), join(this.dir, `${id}.json`)];
    const now = () => createHash('sha256').update(JSON.stringify([character, scene, 'project.godot'].map((f) => createHash('sha256').update(readFileSync(join(game, f))).digest('hex')))).digest('hex');
    if (make) {
      // one at a time: each of them starts a whole game
      const run = this.busy.then(async () => {
        mkdirSync(this.dir, { recursive: true });
        const next = join(this.dir, `${id}.next.webp`), of = now();
        try {
          const { errors: _, ...made } = JSON.parse((await this.show([game, `res://${character}`, `res://${scene}`, next])).trim().split('\n').at(-1)!) as Omit<Shot, 'src' | 'at'> & { errors: string[] };
          renameSync(next, picture);
          saveFile(facts, JSON.stringify({ ...made, at: Date.now(), of }));
        } finally { rmSync(next, { force: true }); }
      });
      this.busy = run.catch(() => undefined);
      await run;
    }
    const kept = existsSync(picture) ? readKept(facts) : null;
    if (!kept) return { scenes, scene };
    const { of, ...shot } = JSON.parse(kept) as Omit<Shot, 'src'> & { of: string };
    return { scenes, scene, shot: { ...shot, src: `data:image/webp;base64,${readFileSync(picture).toString('base64')}`, ...(of === now() ? {} : { old: true as const }) } };
  }
}
