import { posix } from 'node:path';
import { buildGraph, projectAliases } from '../../../payload/workflow/tools/lib/graph.mjs';
import { git, mainOf } from './changes';
import { isTest } from './reader';
import { holdsKey } from './scripts';
import { filesAt, isApp } from './shape';

// What of a project could be worth a look, only counted from git, so it costs nothing: a folder that does one job, a file by itself,
// a script, a picture, and a package the owner made themselves. What comes along with each says how loose it is.

/**
 * `path`: a file, a folder with a slash behind it, or `package:` with its name. `files`: what is in it. `usedBy`: the files outside it
 * that use it. `along`: how many other files of the project it can't do without.
 */
export interface Piece { path: string; kind: 'code' | 'folder' | 'package' | 'script' | 'media'; size: number; usedBy: string[]; along: number; gives: string[]; files: string[]; /** For a package: how another project asks for it. */ from?: string }

const SCRIPT = /^(?:scripts|tools)\/.+\.(?:[cm]?js|ts|py|sh|ps1|rb)$/, KIT = /^(?:workflow|\.[^/]+)\//, MADE = /(?:^|\/)(?:node_modules|dist|build|out|target|vendor|coverage)\//;
/** What somebody else made, kept inside a project as it came. */
const THEIRS = /(?:^|\/)(?:vendor(?:ed)?|third[-_ ]?party|externals?|submodules|bower_components|site-packages|addons)\/|\.min\.\w+$/i;
export const MEDIA = /\.(?:png|jpe?g|webp|svg|glb|gltf|wav|mp3|ogg|flac|m4a)$/i;
const ENTRY = /(?:^|\/)(?:main|index|app|server)\.\w+$/i, DOOR = /(?:^|\/)(?:index\.[cm]?[jt]sx?|mod\.rs|__init__\.py)$/;
const LEAST = { lines: 40, fresh: 60, media: 2_000, folder: 80 }, MOST = { folders: 70, files: 25, scripts: 10, media: 30, bytes: 10_000_000, inFolder: 40, gives: 8, types: 6 };

const GIVES = /^\s*(?:export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)|pub\s+(?:async\s+)?(?:fn|struct|enum|trait)|def|class|func)\s+([A-Za-z_]\w*)/gm;
/** Something that runs, and not only names for the shape of things. */
const DOES = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|const|let|var|class|enum)\b/m, TYPED = /\.[cm]?tsx?$/;
const lines = (text: string) => text.split('\n').filter((l) => l.trim()).length;

/** Every tracked file with its size, at this moment of the project. */
export async function treeAt(project: string, at: string): Promise<Map<string, number>> {
  return new Map((await git(project, ['ls-tree', '-r', '-l', '-z', '--full-tree', at])).split('\0').flatMap((l) => { const m = /^100\d+ blob \w+\s+(\d+)\t(.+)$/s.exec(l); return m ? [[m[2]!, Number(m[1])] as const] : []; }));
}

interface Web { code: Map<string, string>; files: Map<string, string>; usedBy: Map<string, Set<string>>; uses: Map<string, string[]>; /** What it needs to run. */ needs: (file: string) => string[]; /** What it only takes the shape of things from. */ shapes: (file: string) => string[] }
const isScript = (f: string) => SCRIPT.test(f) && !KIT.test(f) && !isTest(f);
async function webAt(project: string, at: string): Promise<Web> {
  const files = await filesAt(project, at, (f) => (!THEIRS.test(f) && ((isApp(f) && !isTest(f)) || isScript(f))) || /(?:^|\/)(?:tsconfig[^/]*|cairvio)\.json$/.test(f) || f === 'package.json');
  const code = new Map([...files].filter(([f]) => !f.endsWith('.json')));
  let apps: { root?: string }[] | undefined;
  try { apps = (JSON.parse(files.get('cairvio.json') ?? '{}') as { apps?: { root?: string }[] }).apps; } catch { /* then it has one app, at its top */ }
  const graph = buildGraph(code, [], { aliases: projectAliases(apps, (f: string) => files.get(f) ?? null) });
  const plain = new Set([...code].filter(([f, t]) => TYPED.test(f) && !DOES.test(t)).map(([f]) => f));
  const only = (f: string, to: string) => plain.has(to) && !DOOR.test(to) || graph.types?.get(f)?.has(to) === true;
  const all = (f: string) => [...new Set(graph.imports.get(f) ?? [])];
  return { code, files, usedBy: graph.importedBy, uses: graph.uses, needs: (f) => all(f).filter((to) => !only(f, to)), shapes: (f) => all(f).filter((to) => only(f, to)) };
}
/** The other files these can't do without, however far away. */
function alongOf(web: Web, own: string[]): string[] {
  const seen = new Set(own), left = [...own];
  for (let f = left.pop(); f !== undefined; f = left.pop()) for (const to of web.needs(f)) if (!seen.has(to)) { seen.add(to); left.push(to); }
  return [...seen].filter((f) => !own.includes(f));
}
/** Few enough to come along as they are; with more, it has to be made loose first. */
const FEW = 8;
/** These files with what they need around them, as it is on main. `missing`: how many others they can't do without, when that is too much to bring. */
export async function wholeOf(project: string, own: string[]): Promise<{ files: string[]; missing: number }> {
  const web = await webAt(project, await mainOf(project)), along = alongOf(web, own.filter((f) => web.code.has(f)));
  const files = along.length > FEW ? own : [...own, ...along];
  // what only says how things look costs little to bring, and without it nothing can be read
  const shapes = [...new Set(files.flatMap(web.shapes))].filter((f) => !files.includes(f)).slice(0, MOST.types);
  return { files: [...files, ...shapes], missing: along.length > FEW ? along.length : 0 };
}

/** Whose a package is, and which. Only the parts are used, so a password in an address never comes along. */
function ownerOf(url: string) {
  const m = /(github|gitlab|bitbucket)(?:\.com|\.org)?[:/]+([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:#([\w./:^~-]{1,60}))?$/i.exec(url.trim());
  return m ? { host: m[1]!.toLowerCase(), who: m[2]!.toLowerCase(), from: `${m[1]!.toLowerCase()}:${m[2]}/${m[3]}${m[4] ? `#${m[4]}` : ''}` } : undefined;
}
const PACKED = /^[@\w./-]{1,100}$/;
async function packagesIn(project: string, web: Web): Promise<Piece[]> {
  let own: { name?: unknown; exports?: unknown; dependencies?: Record<string, unknown> };
  try { own = JSON.parse(web.files.get('package.json') ?? '{}') as typeof own; } catch { return []; }
  const origin = (await git(project, ['remote', 'get-url', 'origin']).catch(() => '')).trim(), me = ownerOf(origin);
  if (!me) return [];
  const named = Object.entries(own.dependencies ?? {}).flatMap(([name, from]) => { const o = typeof from === 'string' && PACKED.test(name) ? ownerOf(from) : undefined; return o && o.who === me.who && o.host === me.host ? [[name, o.from] as const] : []; });
  const used = named.map(([name, from]): Piece => {
    const by = [...web.uses].filter(([, all]) => all.some((u) => u === name || u.startsWith(`${name}/`)));
    return { path: `package:${name}`, kind: 'package', size: 0, usedBy: by.map(([f]) => f), along: 0, gives: [...new Set(by.flatMap(([, all]) => all.filter((u) => u.startsWith(`${name}/`)).map((u) => u.slice(name.length + 1))))].slice(0, MOST.gives), files: [], from };
  });
  // a project that others can take in whole
  const itself = own.exports && typeof own.exports === 'object' && typeof own.name === 'string' && PACKED.test(own.name) ? [{ path: `package:${own.name}`, kind: 'package' as const, size: 0, usedBy: [], along: 0, gives: Object.keys(own.exports).map((k) => k.replace(/^\.\/?/, '')).filter(Boolean).slice(0, MOST.gives), files: [], from: me.from }] : [];
  return [...itself, ...used];
}

/** The best of each corner of the project in turn, so one with very many files doesn't push out the rest. */
function inTurn<T extends { path: string }>(all: T[], worth: (t: T) => number, most: number): T[] {
  const corners = new Map<string, T[]>();
  for (const t of [...all].sort((a, b) => worth(b) - worth(a))) { const at = t.path.split('/').slice(0, 3).join('/'); corners.set(at, [...(corners.get(at) ?? []), t]); }
  const out: T[] = [];
  for (let n = 0; out.length < most && [...corners.values()].some((l) => l.length > n); n++) out.push(...[...corners.values()].flatMap((l) => l.slice(n, n + 1)).sort((a, b) => worth(b) - worth(a)));
  return out.slice(0, most);
}

/** `only`: the files that changed since the last time. */
export async function piecesOf(project: string, at: string, only?: Set<string>): Promise<Piece[]> {
  const [tree, web] = await Promise.all([treeAt(project, at), webAt(project, at)]);
  const app = [...web.code.keys()].filter((f) => !isScript(f));
  const given = (files: string[]) => [...new Set(files.flatMap((f) => [...web.code.get(f)!.matchAll(GIVES)].map((m) => m[1]!)))];
  const piece = (path: string, kind: Piece['kind'], files: string[]): Piece => {
    const own = new Set(files), by = [...new Set(files.flatMap((f) => [...(web.usedBy.get(f) ?? [])]))].filter((f) => !own.has(f));
    // what others use of it says best what it is
    const first = [...files].sort((a, b) => (web.usedBy.get(b)?.size ?? 0) - (web.usedBy.get(a)?.size ?? 0));
    return { path, kind, size: files.reduce((n, f) => n + lines(web.code.get(f)!), 0), usedBy: by, along: alongOf(web, files).length, gives: given(first).slice(0, MOST.gives), files: first };
  };
  // how much work it holds and who counts on it, less what has to come along
  const worth = (p: Piece) => Math.min(p.size, 800) / 100 + 2 * Math.log2(1 + p.usedBy.length) - Math.log2(1 + p.along);

  const inside = new Map<string, string[]>();
  for (const f of app) for (let d = posix.dirname(f); d.includes('/'); d = posix.dirname(d)) inside.set(d, [...(inside.get(d) ?? []), f]);
  const folders = [...inside].filter(([d, files]) => files.length > 1 && files.length <= MOST.inFolder && (!only || files.some((f) => only.has(f)))
    // a folder with one folder in it is that one
    && !files.every((f) => posix.dirname(f) !== d && f.split('/')[d.split('/').length] === files[0]!.split('/')[d.split('/').length])
    && !files.some((f) => holdsKey(web.code.get(f)!)) && files.some((f) => !TYPED.test(f) || DOES.test(web.code.get(f)!)))
    .map(([d, files]) => piece(`${d}/`, 'folder', files)).filter((p) => p.size >= LEAST.folder);
  const best = inTurn(folders, worth, MOST.folders);
  const loose = [...web.code].filter(([f, t]) => (!only || only.has(f)) && !ENTRY.test(f) && lines(t) >= (only ? LEAST.fresh : LEAST.lines) && !holdsKey(t) && (!TYPED.test(f) || DOES.test(t)));
  const singles = loose.filter(([f]) => !isScript(f) && !best.some((p) => f.startsWith(p.path))).map(([f]) => piece(f, 'code', [f]));
  const scripts = loose.filter(([f]) => isScript(f)).map(([f]) => piece(f, 'script', [f])).sort((a, b) => worth(b) - worth(a));
  const media = [...tree].filter(([f, size]) => MEDIA.test(f) && !KIT.test(f) && !MADE.test(f) && !THEIRS.test(f) && !isTest(f) && size >= LEAST.media && size <= MOST.bytes && (!only || only.has(f)))
    .map(([path, size]): Piece => ({ path, kind: 'media', size, usedBy: [], along: 0, gives: [], files: [path] }));
  return [...(only && !only.has('package.json') ? [] : await packagesIn(project, web)), ...best, ...inTurn(singles, worth, MOST.files), ...scripts.slice(0, MOST.scripts), ...media.slice(0, MOST.media)];
}
