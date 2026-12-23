import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Found } from '../shared/found';
import { alone, lookOf, onBall, readScene, writeScene, type Scene } from '../shared/scene';
import type { KeptPiece } from '../shared/types';

const ID = /^[\da-f-]{36}$/;

/** What the person kept from their scenes, a file for each. It belongs to them and not to one project, so any scene can use it. */
export class Keep {
  constructor(private readonly folder: string) {}

  list(): KeptPiece[] {
    if (!existsSync(this.folder)) return [];
    return readdirSync(this.folder).filter((f) => f.endsWith('.json') && ID.test(f.slice(0, -5))).flatMap((f) => {
      try {
        const k = JSON.parse(readFileSync(join(this.folder, f), 'utf8')) as KeptPiece;
        return [{ id: f.slice(0, -5), name: String(k.name), what: k.what === 'material' ? 'material' as const : 'thing' as const, at: Number(k.at), scene: readScene(JSON.stringify(k.scene)) }];
      } catch { return []; /* half written or from something else: leave it alone */ }
    }).sort((a, b) => b.at - a.at);
  }

  /** The scene of one of them, as text. */
  text(id: string): string {
    const k = this.list().find((x) => x.id === id);
    if (!k) throw Error('This isn’t on your shelf anymore.');
    return writeScene(k.scene);
  }

  /** Keeps a thing with all it is made of, or one material. `key`: the number of the thing, or the name of the material in there. What is there already doesn't come twice. */
  add(s: Scene, what: KeptPiece['what'], key: string): void {
    if (what === 'material' && !Object.hasOwn(s.materials, key)) throw Error('This material isn’t in the scene anymore.');
    const scene = what === 'material' ? onBall(s.materials[key]!, s.style) : alone(s, Number(key));
    if (this.list().some((k) => k.what === what && lookOf(k.scene) === lookOf(scene))) return;
    const id = randomUUID(), file = join(this.folder, `${id}.json`);
    const kept: KeptPiece = { id, name: scene.blueprints[scene.things[0]!.blueprint]!.name, what, at: Date.now(), scene };
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(`${file}.next`, JSON.stringify(kept, null, 1));
    renameSync(`${file}.next`, file);
  }

  drop(id: string): void { if (ID.test(id)) rmSync(join(this.folder, `${id}.json`), { force: true }); }
}

/** Those that fit the words, for an agent that looks for something ready-made. */
export function found(all: KeptPiece[], words: string, what: Found['what']): KeptPiece[] {
  const asked = words.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return all.filter((k) => (k.what === 'material') === (what === 'surface') && asked.some((w) => k.name.toLowerCase().includes(w) || (w.endsWith('s') && k.name.toLowerCase().includes(w.slice(0, -1))))).slice(0, 4);
}
