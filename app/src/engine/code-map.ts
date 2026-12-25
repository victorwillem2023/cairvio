import { posix } from 'node:path';
import type { CodeMap, MapRepo, Place } from '../shared/code-map';
import type { Linked } from '../shared/types';
import { importsOf } from '../../../payload/workflow/tools/lib/graph.mjs';
import { nameOf, namesIn, titleOf, treeOf, type Names } from './changes';
import { madeOf, uncommented } from './idea-lines';

/** One repo as it stands in its folder now, with work that isn't committed yet. */
interface Made { names: Names; files: string[]; uses: Map<string, Set<string>>; /** What each file uses from a package, as it is written there. */ packages: Map<string, string[]>; /** Its first words about itself. */ about: string | undefined; pkg: { name?: string; description?: string; exports?: unknown; main?: string } }

const TOLD = /\.(?:[mc]?[jt]sx?|vue|svelte)$/;
const kept = new Map<string, { tree: string; made: Promise<Made> }>();
async function made(folder: string): Promise<Made> {
  const tree = (await treeOf(folder)).trim(), had = kept.get(folder);
  if (had?.tree === tree) return had.made;
  const now = (async (): Promise<Made> => {
    const [{ all, uses, files }, names] = await Promise.all([madeOf(folder, tree), namesIn(folder)]);
    const pkg = (() => { try { return JSON.parse(all.get('package.json') ?? '{}') as Made['pkg']; } catch { return {}; } })();
    return { names, files: files.sort(), uses, pkg, about: (typeof pkg.description === 'string' && pkg.description) || aboutIn(all.get('README.md') ?? ''), packages: new Map(files.filter((f) => TOLD.test(f)).map((f) => [f, [...importsOf(uncommented(all.get(f)!))].filter((s) => /^[@\w]/.test(s) && !s.startsWith('node:'))])) };
  })();
  kept.set(folder, { tree, made: now });
  now.catch(() => kept.delete(folder));
  return now;
}

/** The first plain sentence of a README, when that is short enough to be one. */
function aboutIn(readme: string): string | undefined {
  const line = readme.split('\n').find((l) => /^[A-Z\p{L}][^|]{20,}$/u.test(l));
  return line && /^(.{20,220}?[.!?])(?:\s|$)/.exec(line.replace(/[*_`]|\[([^\]]+)\]\([^)]*\)/g, '$1'))?.[1];
}

/** So few files need no group of their own. */
const FEW = 2;
/** Folders that only hold others, and say nothing by themselves. */
const THROUGH = /^(?:src|apps|packages|lib)$/;
interface Folder { path: string; folders: Map<string, Folder>; files: string[] }

function foldersOf(files: string[]): Folder {
  const top: Folder = { path: '', folders: new Map(), files: [] };
  for (const f of files) {
    let at = top;
    const parts = f.split('/');
    for (const p of parts.slice(0, -1)) {
      if (!at.folders.has(p)) at.folders.set(p, { path: posix.join(at.path, p), folders: new Map(), files: [] });
      at = at.folders.get(p)!;
    }
    at.files.push(f);
  }
  return top;
}

/** Puts one repo on the map: its folders by the names the project gave them, and the files in them. */
function put(places: Place[], repo: number, { names, files }: Made) {
  const add = (name: string, path: string, up: number, file = false) => { places.push({ id: places.length, name, path, up, repo, ...(file ? { file: true as const } : {}) }); return places.length - 1; };
  const called = (path: string) => (THROUGH.test(posix.basename(path)) && !named(path, names) ? 'Main code' : titleOf(path, names));
  const fill = (f: Folder, up: number) => {
    const inner = [...f.folders.values()];
    // its own files stand together when there are parts beside them
    const own = f.files.length > FEW && inner.length ? add(f.path ? `${called(f.path)} itself` : 'Loose files', f.path, up) : up;
    for (const file of f.files) add(nameOf(file, names), file, own, true);
    for (const first of inner) {
      if (THROUGH.test(posix.basename(first.path)) && !named(first.path, names) && first.files.length <= FEW) { fill(first, up); continue; }
      // a folder with nothing but one folder in it is the same place, under the name that says most
      let last = first, name = called(first.path);
      while (!last.files.length && last.folders.size === 1 && !named(last.path, names)) { last = [...last.folders.values()][0]!; if (!THROUGH.test(posix.basename(last.path)) || named(last.path, names)) name = called(last.path); }
      fill(last, add(name, last.path, up));
    }
  };
  fill(foldersOf(files), repo);
}
const named = (path: string, names: Names) => { let at: Names | string | undefined = names; for (const p of path.split('/')) at = typeof at === 'object' ? at[p] : undefined; return typeof at === 'object' && typeof at.name === 'string'; };

/** The file behind what a repo hands out under a name, like "route-engine/leg". */
function handedOut({ pkg, files }: Made, under: string): string | undefined {
  const all = pkg.exports as Record<string, unknown> | string | undefined;
  const one = typeof all === 'string' ? (under === '.' ? all : undefined) : all?.[under] ?? (under === '.' ? pkg.main : undefined);
  const first = (v: unknown): string | undefined => (typeof v === 'string' ? v : v && typeof v === 'object' ? Object.values(v).map(first).find(Boolean) : undefined);
  const path = first(one)?.replace(/^\.\//, '');
  return path && files.includes(path) ? path : undefined;
}

/** `family`: the project and the repos it is built on, or only the project. One that can't be read says so. */
export async function codeMapOf(family: (Pick<Linked, 'name' | 'path' | 'at' | 'root'>)[]): Promise<CodeMap> {
  const all = await Promise.all(family.map(async (l) => (l.path ? made(l.path).catch(() => null) : null)));
  const places: Place[] = family.map((l, i) => ({ id: i, name: l.name, repo: i, path: '' }));
  all.forEach((m, i) => { if (m) put(places, i, m); });
  const ids = new Map(places.flatMap((p) => (p.file ? [[`${p.repo}\n${p.path}`, p.id] as const] : [])));
  const uses: CodeMap['uses'] = [];
  all.forEach((m, i) => {
    if (!m) return;
    for (const [f, to] of m.uses) for (const t of to) { const a = ids.get(`${i}\n${f}`), b = ids.get(`${i}\n${t}`); if (a !== undefined && b !== undefined) uses.push([a, b]); }
    for (const [f, specs] of m.packages) for (const s of new Set(specs)) {
      const repo = family.findIndex((l, n) => n !== i && [l.name, all[n]?.pkg.name].some((name) => name && (s === name || s.startsWith(`${name}/`))));
      if (repo < 0) continue;
      const name = [family[repo]!.name, all[repo]?.pkg.name].find((n) => n && (s === n || s.startsWith(`${n}/`)))!;
      const its = all[repo], file = its && handedOut(its, s === name ? '.' : `.${s.slice(name.length)}`);
      uses.push([ids.get(`${i}\n${f}`)!, file ? ids.get(`${repo}\n${file}`)! : repo]);
    }
  });
  const repos = family.map((l, i): MapRepo => ({ name: l.name, ...(all[i]?.about ? { about: all[i].about } : {}), ...(l.at ? { at: l.at } : {}), ...(l.root ? { root: true } : {}), ...(l.path ? { folder: l.path } : {}), ...(l.path && !all[i] ? { unread: true } : {}) }));
  return { repos, places, uses };
}
