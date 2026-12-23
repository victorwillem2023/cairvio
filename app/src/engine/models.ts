import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { renamed } from './rename';
import { FROM, modelFile, type Found, type From } from '../shared/found';
import type { Scene } from '../shared/scene';

const API = 'https://api.polyhaven.com', FILES = 'dl.polyhaven.org', THUMBS = 'cdn.polyhaven.com';
/** Poly Haven asks each program to say who it is. */
const WHO = { 'user-agent': 'Cairvio/1.0' };
const NAME = /^[a-z0-9][\w-]{0,79}$/i, PATH = /^[\w-]+(\.[\w-]+)*(\/[\w-]+(\.[\w-]+)*){0,3}$/;
/** A day: new things come in now and then. */
const FRESH = 24 * 3600_000;
/** More than this is a whole landscape, which a scene in a window can't carry. */
const MOST = 30 << 20;
/** The pictures of a surface: its colour, how dull it is and its relief. */
export const SURFACE = { 'colour.jpg': 'Diffuse', 'rough.jpg': 'Rough', 'relief.jpg': 'nor_gl' } as const;
type Listed = Record<string, { name?: string; description?: string; tags?: string[]; categories?: string[]; dimensions?: number[]; type?: number }>;
interface File { url: string; md5: string; size: number; include?: Record<string, File> }
type What = Found['what'];
/** What Poly Haven calls each kind. */
const THEIRS: Record<What, string> = { model: 'models', surface: 'textures', sky: 'hdris' };
/** What a picture is by its first letters, whatever its name says. */
const kindOf = (b: Buffer) => (b.subarray(1, 4).toString('latin1') === 'PNG' ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null);

interface Glb { scene?: number; scenes?: { nodes?: number[] }[]; nodes?: { children?: number[]; mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[]; meshes?: { primitives?: { attributes?: { POSITION?: number } }[] }[]; accessors?: { min?: number[]; max?: number[] }[]; buffers?: { uri?: string }[]; images?: { uri?: string }[]; materials?: { name?: string }[]; extensionsUsed?: string[]; extensionsRequired?: string[] }
/** What a glb says about itself: it starts with twelve bytes about the file and eight about its first piece, which is the same text as a gltf. */
function textIn(head: Buffer): number {
  if (head.length < 20 || head.toString('latin1', 0, 4) !== 'glTF' || head.readUInt32LE(4) !== 2) throw Error('This is no glb.');
  return head.readUInt32LE(12);
}
function about(bytes: Buffer): Glb {
  if (textIn(bytes) > bytes.length - 20) throw Error('This is no glb.');
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as Glb;
}
/** A scene fetches nothing by itself, so everything of a model has to be in the one file. */
const hasBeside = (g: Glb) => [...(g.buffers ?? []), ...(g.images ?? [])].some((x) => x.uri !== undefined && !x.uri.startsWith('data:'));
/** Compressed in a way a scene has no reader for. Draco stops it always; the others only when the file can't be read without. */
const isPacked = (g: Glb) => Boolean(g.extensionsUsed?.includes('KHR_draco_mesh_compression') || g.extensionsRequired?.some((x) => /^(KHR_draco_mesh_compression|(EXT|KHR)_meshopt_compression|KHR_texture_basisu)$/.test(x)));
/** Width, height and depth in metres, with every piece where it stands. */
function sizeOf(g: Glb): Found['size'] {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  type Put = (p: number[]) => number[];
  const placed = (n: NonNullable<Glb['nodes']>[number]): Put => {
    const m = n.matrix;
    if (m) return (p) => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
    const [x = 0, y = 0, z = 0, w = 1] = n.rotation ?? [], s = n.scale ?? [1, 1, 1], t = n.translation ?? [0, 0, 0];
    return (p) => {
      const [a, b, c] = p.map((v, i) => v * s[i]!) as [number, number, number], u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), q = 2 * (x * b - y * a);
      return [a + w * u + y * q - z * v + t[0]!, b + w * v + z * u - x * q + t[1]!, c + w * q + x * v - y * u + t[2]!];
    };
  };
  let left = 5000;
  const walk = (i: number, up: Put) => {
    const n = g.nodes?.[i];
    if (!n || !left--) return;
    const own = placed(n), put: Put = (p) => up(own(p));
    for (const { attributes } of n.mesh === undefined ? [] : g.meshes?.[n.mesh]?.primitives ?? []) {
      const a = g.accessors?.[attributes?.POSITION ?? -1];
      if (a?.min && a.max) for (let k = 0; k < 8; k++) put([0, 1, 2].map((d) => (k >> d & 1 ? a.max! : a.min!)[d]!)).forEach((v, d) => { min[d] = Math.min(min[d]!, v); max[d] = Math.max(max[d]!, v); });
    }
    if (left > 0) for (const c of n.children ?? []) walk(c, put);
  };
  for (const i of g.scenes?.[g.scene ?? 0]?.nodes ?? []) walk(i, (p) => p);
  return max.map((v, d) => (v > min[d]! ? Math.round((v - min[d]!) * 100) / 100 : 0)) as Found['size'];
}

/** What a scene takes from elsewhere. */
export function takenIn(s: Scene): { from: From; name: string; what: What }[] {
  const all = [...Object.values(s.blueprints).flatMap((b) => (b.model ? [{ from: b.model.from, name: b.model.name, what: 'model' as const }] : [])), ...Object.values(s.materials).flatMap((m) => (m.photo ? [{ from: m.photo.from, name: m.photo.name, what: 'surface' as const }] : []))];
  return [...new Map(all.map((x) => [`${x.what} ${x.from} ${x.name}`, x])).values()];
}

/**
 * The shelf with ready-made models. KayKit comes with the program. What comes from Poly Haven is fetched when a scene first uses it,
 * and then stays on this computer. `mine`: the folder with the person's own, one glb each.
 */
export class Models {
  private lists = new Map<What, { at: number; all: Listed }>();
  private coming = new Map<string, Promise<string>>();
  private own: Record<string, { about: string; size: [number, number, number] }>;
  constructor(private shipped: string, private folder: string, private get: typeof fetch = fetch, private mine: string | null = null) {
    this.own = JSON.parse(readFileSync(join(shipped, 'kaykit', 'list.json'), 'utf8'));
  }

  /** The best matches, best first. Without the web you still get what came with the program. */
  async find(words: string, what: What, from?: From): Promise<Found[]> {
    const asked = words.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const scored: { score: number; f: Found }[] = [];
    const add = (f: Found, first: string, rest: string, least = 0) => {
      const has = (text: string, w: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((x) => x === w || x === `${w}s` || `${x}s` === w);
      const score = Math.max(least, asked.reduce((n, w) => n + (has(first, w) ? 3 : has(rest, w) ? 1 : 0), 0));
      if (score) scored.push({ score, f });
    };
    if (what === 'model' && (!from || from === 'own')) for (const f of await this.owned(asked, from === 'own')) add(f, `${f.name.replace(/[-_]+/g, ' ')} ${f.name}`, '', 1);
    if (what === 'model' && (!from || from === 'kaykit')) for (const [name, { about, size }] of Object.entries(this.own)) add({ from: 'kaykit', name, title: about.split(',')[0]!, about, size, what }, about, '');
    if (!from || from === 'polyhaven') {
      const all = await this.list(what).catch((e) => { if (from || what !== 'model') throw e; return {} as Listed; });
      for (const [name, a] of Object.entries(all)) {
        const [w = 1000, d = w, h = w] = a.dimensions ?? [];
        const size = (what === 'model' ? [w, h, d] : what === 'sky' ? [0, 0, 0] : [w, 0, d]).map((mm) => Math.round(mm / 10) / 100) as Found['size'];
        if (NAME.test(name)) add({ from: 'polyhaven', name, title: a.name ?? name, about: (a.description ?? '').slice(0, 160), size, what }, `${a.name ?? ''} ${name} ${(a.categories ?? []).join(' ')}`, (a.tags ?? []).join(' '));
      }
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 12).map((x) => x.f);
  }

  /** The models of the person with one of these words in their name, or all of them when none has and `any` is set: the name can be in another language. Only what a file says about itself is read, and one that can't be used is left out. */
  private async owned(asked: string[], any: boolean): Promise<Found[]> {
    const usable = this.mine ? (await readdir(this.mine).catch(() => [])).filter((f) => /\.glb$/i.test(f)).map((f) => f.slice(0, -4)).filter((n) => NAME.test(n)) : [];
    const named = usable.filter((n) => asked.some((w) => n.toLowerCase().includes(w.replace(/s$/, '')))), names = (named.length || !any ? named : usable).slice(0, 100);
    const all = await Promise.all(names.map(async (name): Promise<Found[]> => {
      const title = name.replace(/[-_]+/g, ' '), size = await this.ownSize(name).catch(() => null);
      return size ? [{ from: 'own', name, title: title.charAt(0).toUpperCase() + title.slice(1), about: 'Made by the person', size, what: 'model' }] : [];
    }));
    return all.flat();
  }
  private async ownSize(name: string): Promise<Found['size']> {
    const file = await open(join(this.mine!, `${name}.glb`));
    try {
      const whole = (await file.stat()).size, head = Buffer.alloc(20);
      await file.read(head, 0, 20, 0);
      const long = textIn(head);
      if (whole > MOST || long > whole - 20) throw Error('This doesn’t fit in a scene.');
      const bytes = Buffer.alloc(20 + long);
      await file.read(bytes, 0, bytes.length, 0);
      const g = about(bytes);
      if (hasBeside(g) || isPacked(g)) throw Error('A scene can’t read this.');
      return sizeOf(g);
    } finally { await file.close(); }
  }
  private async ownFile(name: string): Promise<Buffer> {
    const no = (why: string) => Error(`Your own model "${name}" ${why}`);
    if (!this.mine || !NAME.test(name)) throw no('isn’t there. Use a name that "find" gave.');
    const file = join(this.mine, `${name}.glb`), size = await stat(file).then((s) => (s.isFile() ? s.size : -1), () => -1);
    if (size < 0) throw no('isn’t there any more.');
    if (size > MOST) throw no('is too heavy for a scene: at most 30 MB.');
    const bytes = await readFile(file);
    let g: Glb;
    try { g = about(bytes); } catch { throw no('can’t be read as a glb.'); }
    if (hasBeside(g)) throw no('has files beside it. Export it as one glb.');
    if (isPacked(g)) throw no('is compressed. Export it again without compression.');
    return bytes;
  }

  /** Small pictures of surfaces, to compare with a real one. One that doesn't come is left out. */
  async pictures(names: string[]): Promise<{ name: string; data: string; mimeType: string }[]> {
    const all = await Promise.all(names.filter((n) => NAME.test(n)).map(async (name) => {
      const bytes = await this.ask(`https://${THUMBS}/asset_img/thumbs/${name}.png?width=256&height=256`, 20_000, async (r) => Buffer.from(await r.arrayBuffer())).catch(() => null);
      const kind = bytes && bytes.length < 1 << 20 ? kindOf(bytes) : null;
      return bytes && kind ? [{ name, data: bytes.toString('base64'), mimeType: kind }] : [];
    }));
    return all.flat();
  }

  /** Makes sure everything a scene takes from elsewhere is here, and says what isn't there at all. */
  async ready(s: Scene): Promise<void> { await Promise.all(takenIn(s).map((x) => this.fetched(x.from, x.name, x.what))); }

  /** Everything a scene takes from elsewhere is here already. */
  has(s: Scene): boolean { return takenIn(s).every((x) => x.from === 'kaykit' || existsSync(join(this.folder, `${x.what}s`, x.name))); }

  /** What the makers call the surfaces of the models in a scene: by that name one gets another colour. */
  async surfaces(s: Scene): Promise<string[]> {
    return Promise.all(takenIn(s).filter((x) => x.what === 'model').map(async ({ from, name }) => {
      const bytes = await this.file(from, name, modelFile(from)), g = from === 'polyhaven' ? JSON.parse(bytes.toString('utf8')) as Glb : about(bytes);
      return `${name}: ${(g.materials ?? []).map((m) => `"${m.name ?? ''}"`).join(', ')}`;
    }));
  }

  /** One file of a model or a surface, fetched first when it isn't here yet. */
  async file(from: string, name: string, path: string): Promise<Buffer> {
    const maker = FROM.find((f) => f === from);
    if (!maker || !NAME.test(name) || !PATH.test(path)) throw Error('There is no such file.');
    if (maker === 'own') return this.ownFile(name);
    return readFile(join(await this.fetched(maker, name, Object.hasOwn(SURFACE, path) ? 'surface' : 'model'), maker === 'kaykit' ? `${name}.glb` : path));
  }

  /** The file or folder of something by its name alone, fetched first when it isn't here yet. The person's own comes before what others made. */
  async placeOf(name: string, what: What): Promise<string> {
    if (!NAME.test(name)) throw Error(`There is no ${what} "${name}".`);
    if (what === 'model' && this.mine && existsSync(join(this.mine, `${name}.glb`))) return join(await this.fetched('own', name, what), `${name}.glb`);
    if (what === 'model' && Object.hasOwn(this.own, name)) return join(await this.fetched('kaykit', name, what), `${name}.glb`);
    const at = await this.fetched('polyhaven', name, what);
    return what === 'model' ? join(at, 'model.gltf') : what === 'sky' ? join(at, 'sky.hdr') : join(at, 'colour.jpg');
  }

  /** The folder it is in. */
  fetched(from: From, name: string, what: What): Promise<string> {
    if (from === 'own') return what === 'model' ? this.ownFile(name).then(() => this.mine!) : Promise.reject(Error('Only models can be your own.'));
    if (from === 'kaykit') return what === 'model' && Object.hasOwn(this.own, name) ? Promise.resolve(join(this.shipped, 'kaykit')) : Promise.reject(Error(`KayKit has no ${what} "${name}". Use a name that "find" gave.`));
    if (!NAME.test(name)) return Promise.reject(Error(`Poly Haven has no ${what} "${name}".`));
    const to = join(this.folder, `${what}s`, name);
    if (existsSync(to)) return Promise.resolve(to);
    const known = this.coming.get(to);
    if (known) return known;
    const comes = this.bring(name, what, to).finally(() => this.coming.delete(to));
    this.coming.set(to, comes);
    return comes;
  }

  private async bring(name: string, what: What, to: string): Promise<string> {
    if (!Object.hasOwn(await this.list(what), name)) throw Error(`Poly Haven has no ${what} "${name}". Use a name that "find" gave.`);
    const all = await this.json(`${API}/files/${name}`) as Record<string, Record<string, Record<string, File>>>;
    const files: [string, File][] = [];
    if (what === 'model') {
      const main = all.gltf?.['1k']?.gltf;
      if (main) files.push(['model.gltf', main], ...Object.entries(main.include ?? {}));
    } else if (what === 'sky') { const f = all.hdri?.['2k']?.hdr; if (f) files.push(['sky.hdr', f]); }
    else for (const [path, key] of Object.entries(SURFACE)) { const f = all[key]?.['1k']?.jpg; if (f) files.push([path, f]); }
    if (!files.length || (what === 'surface' && files[0]![0] !== 'colour.jpg')) throw Error(`Poly Haven has "${name}", but not in a form that fits here. Take another one.`);
    if (files.reduce((n, [, f]) => n + f.size, 0) > MOST) throw Error(`"${name}" is too heavy for a scene. Take another one.`);
    const half = `${to}.${randomUUID()}`;
    try {
      // all of them come to an end first, so none is still being written when the folder goes
      const came = await Promise.allSettled(files.map(async ([path, f]) => {
        if (!PATH.test(path) || new URL(f.url).host !== FILES || !f.url.startsWith('https:')) throw Error(`"${name}" comes from an unexpected place.`);
        const bytes = await this.ask(f.url, 10 * 60_000, async (r) => Buffer.from(await r.arrayBuffer()));
        if (createHash('md5').update(bytes).digest('hex') !== f.md5) throw Error(`"${name}" didn’t arrive whole. Try again.`);
        await mkdir(dirname(join(half, path)), { recursive: true });
        await writeFile(join(half, path), bytes);
      }));
      const bad = came.find((c) => c.status === 'rejected');
      if (bad) throw bad.reason;
      await renamed(half, to);
    } catch (e) {
      await rm(half, { recursive: true, force: true });
      if (!existsSync(to)) throw e;
    }
    return to;
  }

  private async list(what: What): Promise<Listed> {
    const known = this.lists.get(what);
    if (known && Date.now() - known.at < FRESH) return known.all;
    const file = join(this.folder, `${what}s.json`);
    const age = await stat(file).then((s) => Date.now() - s.mtimeMs, () => Infinity);
    const kept = () => readFile(file, 'utf8').then((t) => JSON.parse(t) as Listed);
    let all: Listed;
    if (age < FRESH) all = await kept().catch(() => this.json(`${API}/assets?type=${THEIRS[what]}`) as Promise<Listed>);
    else {
      try {
        all = await this.json(`${API}/assets?type=${THEIRS[what]}`) as Listed;
        await mkdir(this.folder, { recursive: true });
        await writeFile(file, JSON.stringify(all));
      } catch (e) { if (age === Infinity) throw e; all = await kept(); }
    }
    this.lists.set(what, { at: Date.now(), all });
    return all;
  }
  private json(url: string): Promise<unknown> { return this.ask(url, 60_000, (r) => r.json()); }
  /** `long`: the most the whole answer may take. */
  private async ask<T>(url: string, long: number, read: (r: Response) => Promise<T>): Promise<T> {
    const gone = () => { throw Error('Poly Haven can’t be reached, or it takes too long. Check your internet.'); };
    const r = await this.get(url, { headers: WHO, signal: AbortSignal.timeout(long) }).catch(gone);
    if (!r.ok) throw Error(`Poly Haven answered with ${r.status}. Try again later.`);
    return read(r).catch(gone);
  }
}
