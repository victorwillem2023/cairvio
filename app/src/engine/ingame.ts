import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import type { InGame, Shot } from '../shared/cast';
import { readCast } from './cast';
import { godotIn } from './engine';
import { readKept, saveFile } from './save';

/** Runs ingame.mjs of the Godot tool, and gives what it printed. */
export type ShowIn = (args: string[], stop: AbortSignal) => Promise<string>;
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
  const first = /^run\/main_scene="([^"]+)"/m.exec(readFileSync(join(game, 'project.godot'), 'utf8'))?.[1];
  // newer games name it by a number that stands on the first line of the scene
  const main = first?.startsWith('uid://') ? all.find((s) => readFileSync(join(game, s), 'utf8').slice(0, 400).includes(`uid="${first}"`)) : first?.replace(/^res:\/\//, '');
  // the scenes of the characters themselves are no place to stand in
  const places = all.filter((s) => s === main || !s.startsWith('characters/'));
  return main && places.includes(main) ? [main, ...places.filter((s) => s !== main)] : places;
}

const TEXT = /\.(?:tscn|tres|gd|cs|gdshader|gdshaderinc|gltf|cfg|json)$/, MOST_FILES = 3000;
/** The files of a game that go by these numbers. A scene has its own on its first line, and a script beside it. */
function byNumber(game: string, uids: string[]): string[] {
  const out: string[] = [], look = (dir: string) => {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, f.name), name = () => relative(game, path).replaceAll('\\', '/');
      if (f.name.startsWith('.') || f.name === 'node_modules') continue;
      if (f.isDirectory()) look(path);
      else if (f.name.endsWith('.uid')) { if (uids.includes(readFileSync(path, 'utf8').trim())) out.push(name().slice(0, -4)); }
      else if (f.name.endsWith('.tscn')) { const head = readFileSync(path, 'utf8').slice(0, 400); if (uids.some((u) => head.includes(`uid="${u}"`))) out.push(name()); }
    }
  };
  if (uids.length) look(game);
  return out;
}
/** A print of these files and of everything they use, such as a model in a scene, a material or a script. */
export function printOfAll(game: string, from: string[]): string {
  const seen = new Map<string, string>(), todo = [...from];
  // what always runs beside a scene; the scene the game starts with is no part of this picture
  const always = [...(/^\[autoload\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(readFileSync(join(game, 'project.godot'), 'utf8'))?.[1] ?? '').matchAll(/"\*?(res|uid):\/\/([^"]+)"/g)];
  todo.push(...always.filter((m) => m[1] === 'res').map((m) => m[2]!), ...byNumber(game, always.filter((m) => m[1] === 'uid').map((m) => `uid://${m[2]}`)));
  while (todo.length && seen.size < MOST_FILES) {
    const f = posix.normalize(todo.pop()!), path = join(game, f);
    if (seen.has(f) || f.startsWith('..')) continue;
    let bytes: Buffer | null = null;
    try { if (statSync(path).isFile()) bytes = readFileSync(path); } catch { /* it isn't there, and that counts too */ }
    seen.set(f, bytes ? createHash('sha256').update(bytes).digest('hex') : '');
    if (!bytes) continue;
    if (!TEXT.test(f)) { todo.push(`${f}.import`); continue; }
    const text = bytes.toString('utf8');
    for (const m of text.matchAll(/res:\/\/([^"'\s\\)]+)/g)) todo.push(m[1]!);
    if (f.endsWith('.gltf')) for (const m of text.matchAll(/"uri"\s*:\s*"(?!data:)([^"]+)"/g)) todo.push(posix.join(posix.dirname(f), decodeURI(m[1]!)));
  }
  return createHash('sha256').update(JSON.stringify([...seen].sort())).digest('hex');
}

/** The pictures of characters in their game. They stay on this computer, outside the project. */
export class Shots {
  private busy: Promise<unknown> = Promise.resolve();
  private readonly running = new Map<string, AbortController>();
  constructor(private readonly dir: string, private readonly show: ShowIn) {}

  /** Nobody waits for it anymore: the person left the page, or closes the window. */
  stop(project?: string) { for (const [p, c] of this.running) if (project === undefined || p === project) c.abort(); }

  /** The last picture of someone in a scene, or the last film of one of their movements. `make`: has the engine make a new one first. */
  async of(project: string, key: string, asked: string, make: boolean, move?: { name: string; metres: number }): Promise<InGame> {
    const game = godotIn(project), file = readCast(project).people.find((m) => m.key === key)?.file;
    if (!game || !file) throw Error('There is nothing in the game yet to show.');
    const scenes = scenesOf(game), scene = scenes.includes(asked) ? asked : scenes[0] ?? '';
    if (!scene) return { scenes, scene };
    const character = relative(game, join(project, file)).replaceAll('\\', '/');
    if (character.startsWith('..')) throw Error(`${file} is outside the folder of the game, so Godot can’t open it. Ask your agent to put it in the game.`);
    const id = createHash('sha256').update(JSON.stringify([project, key, scene, ...(move ? [move.name] : [])])).digest('hex').slice(0, 24), [picture, facts] = [join(this.dir, `${id}.webp`), join(this.dir, `${id}.json`)];
    const now = () => createHash('sha256').update(readFileSync(join(game, 'project.godot'))).update(printOfAll(game, [character, scene])).digest('hex');
    if (make) {
      // one at a time: each of them starts a whole game
      const stop = this.running.get(project) ?? new AbortController();
      this.running.set(project, stop);
      const run = this.busy.then(async () => {
        if (stop.signal.aborted) throw Error('This picture was stopped.');
        mkdirSync(this.dir, { recursive: true });
        const next = join(this.dir, `${id}.next.webp`), of = now();
        try {
          const { errors, ...made } = JSON.parse((await this.show([game, `res://${character}`, `res://${scene}`, next, ...(move ? [move.name, String(move.metres)] : [])], stop.signal)).trim().split('\n').at(-1)!) as Omit<Shot, 'src' | 'at'> & { errors: string[] };
          renameSync(next, picture);
          saveFile(facts, JSON.stringify({ ...made, ...(errors?.length ? { errors } : {}), at: Date.now(), of }));
        } finally { rmSync(next, { force: true }); }
      });
      this.busy = run.catch(() => undefined);
      try { await run; } finally { if (this.running.get(project) === stop) this.running.delete(project); }
    }
    const kept = existsSync(picture) ? readKept(facts) : null;
    if (!kept) return { scenes, scene };
    const { of, ...shot } = JSON.parse(kept) as Omit<Shot, 'src'> & { of: string };
    return { scenes, scene, shot: { ...shot, src: `data:image/webp;base64,${readFileSync(picture).toString('base64')}`, ...(of === now() ? {} : { old: true as const }) } };
  }
}
