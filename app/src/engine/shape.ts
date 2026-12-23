import { spawn } from 'node:child_process';
import type { Around, Changes, Effect, Level, Moment, Neighbour, Part, Rule, Tried, Whole } from '../shared/types';
import { copiedFunctions, longFunctions } from '../../../payload/workflow/tools/lib/funclen.mjs';
import { buildGraph, projectAliases, type Graph } from '../../../payload/workflow/tools/lib/graph.mjs';
import { importCycles } from '../../../payload/workflow/tools/lib/structure.mjs';
import { areaOf, bigOf, FOLLOWS, git, mainOf, nameOf, namesAt, namesIn, type Names } from './changes';
import { breakRule, keptAt, rulesOf } from './rules';

/**
 * How the code hangs together, read from git at one moment with Cairvio's own measures. Two moments beside each other say whether
 * a change made the code simpler, also when main moved on or the session's folder is gone.
 */
interface Shape { /** Every file with the packages it uses. */ outside: Map<string, Set<string>>; graph: Graph; long: Map<string, number>; copies: string[][]; circles: string[][] }

const CODE = /\.(?:[mc]?[jt]sx?|vue|svelte|rs|py|go)$/;
// "build" is made by a program beside src, and a part of the app like any other inside it
const NOT_APP = /^(?:workflow|scripts|tools|\.[^/]+)\/|(?:^|\/)node_modules\/|^(?:(?!src\/)[^/]+\/)*(?:dist|build|out|target)\/|\.d\.[mc]?ts$|(?:^|\/)[^/]+\.config\.\w+$/;
export const isApp = (f: string) => CODE.test(f) && !NOT_APP.test(f) && !FOLLOWS.test(f);

/** Text of files by project and blob. A blob never changes, and two versions of a project share nearly all of theirs. The oldest go first. */
const texts = new Map<string, string>();
/** Blobs that are being read right now, so a second question about them waits for the same answer. */
const coming = new Map<string, Promise<Map<string, string>>>();
const ROOM = 32 << 20;
let used = 0;

/** Every file of a tree that `want` picks. What was read before comes from memory, the rest in one go. */
export async function filesAt(project: string, tree: string, want: (path: string) => boolean): Promise<Map<string, string>> {
  const list = (await git(project, ['ls-tree', '-r', '-z', '--full-tree', tree])).split('\0').flatMap((l) => {
    const m = /^100\d+ blob (\w+)\t(.+)$/s.exec(l);
    return m && want(m[2]!) ? [[m[2]!, m[1]!] as const] : [];
  });
  const found = new Map<string, string>(), waits = new Set<Promise<Map<string, string>>>(), fresh: string[] = [];
  for (const blob of new Set(list.map(([, b]) => b))) {
    const key = `${project}\n${blob}`, text = texts.get(key), busy = coming.get(key);
    if (text !== undefined) { texts.delete(key); texts.set(key, text); found.set(blob, text); } else if (busy) waits.add(busy); else fresh.push(blob);
  }
  if (fresh.length) {
    const reading = readBlobs(project, fresh).finally(() => { for (const b of fresh) coming.delete(`${project}\n${b}`); });
    for (const b of fresh) coming.set(`${project}\n${b}`, reading);
    waits.add(reading);
  }
  for (const some of await Promise.all(waits)) for (const [blob, text] of some) found.set(blob, text);
  return new Map(list.map(([path, blob]) => [path, found.get(blob)!]));
}

async function readBlobs(project: string, blobs: string[]): Promise<Map<string, string>> {
  const out = await new Promise<Buffer>((done, fail) => {
    const p = spawn('git', ['cat-file', '--batch'], { cwd: project, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const parts: Buffer[] = [];
    p.stdout.on('data', (d: Buffer) => parts.push(d));
    p.on('error', fail);
    p.on('close', (code) => (code ? fail(Error('git could not read the files')) : done(Buffer.concat(parts))));
    p.stdin.on('error', () => undefined);
    p.stdin.end(blobs.join('\n') + '\n');
  });
  const files = new Map<string, string>();
  let at = 0;
  for (const blob of blobs) {
    const end = out.indexOf(10, at);
    const [id, kind, long] = out.toString('latin1', at, end).split(' ');
    const size = Number(long);
    // it is kept, so half an answer may not pass for a file
    if (id !== blob || kind !== 'blob' || out[end + size + 1] !== 10) throw Error('git could not read the files');
    const text = out.toString('utf8', end + 1, end + 1 + size);
    files.set(blob, text);
    if (size <= ROOM / 8) { texts.set(`${project}\n${blob}`, text); used += text.length; }
    at = end + size + 2;
  }
  for (const [key, text] of texts) { if (used <= ROOM) break; texts.delete(key); used -= text.length; }
  return files;
}

const LONG = 60;
const PACKAGE = /(?:\bfrom|\bimport|\brequire\()\s*\(?['"]((?:@[\w.-]+\/)?\w[\w.-]*)/g;
const known = new Map<string, Promise<Shape>>();
function shapeOf(project: string, tree: string): Promise<Shape> {
  const key = `${project}\n${tree}`;
  const asked = known.get(key) ?? (async () => {
    const all = await filesAt(project, tree, (f) => isApp(f) || /(?:^|\/)tsconfig[^/]*\.json$/.test(f) || f === 'cairvio.json');
    const code = new Map([...all].filter(([f]) => isApp(f)));
    const settings = (() => { try { return JSON.parse(all.get('cairvio.json') ?? '{}') as { apps?: { root?: string }[]; functions?: { maxLines?: number } }; } catch { return {}; } })();
    const graph = buildGraph(code, [], { aliases: projectAliases(settings.apps, (f) => all.get(f) ?? null) });
    const outside = new Map([...code].map(([f, text]) => [f, new Set([...text.matchAll(PACKAGE)].map((m) => m[1]!))]));
    return { outside, graph, long: new Map(Object.entries(longFunctions(code, settings.functions?.maxLines ?? LONG))), copies: copiedFunctions(code), circles: importCycles(graph.imports) };
  })();
  known.delete(key);
  known.set(key, asked);
  asked.catch(() => known.delete(key));
  // the two sides of the last few changes, or a walk through time
  if (known.size > 10) known.delete(known.keys().next().value!);
  return asked;
}

const fileOf = (entry: string) => /^(.+?\.\w+)(?::|\||$)/.exec(entry)?.[1] ?? entry;

/** Files as the parts of the app they are in, most first. */
function parts(files: Iterable<string>, names: Names, nameOfPart = (f: string) => areaOf(f, names).name): Neighbour[] {
  const found = new Map<string, string[]>();
  for (const f of files) { const name = nameOfPart(f); found.set(name, [...(found.get(name) ?? []), nameOf(f, names)]); }
  return [...found].map(([name, list]) => ({ name, files: list.sort() })).sort((a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name));
}

/** One file with what uses it and what it uses. Null when it isn't code of the app. */
export async function around(project: string, path: string, tree = 'HEAD'): Promise<Around | null> {
  const at = (await git(project, ['rev-parse', `${tree}^{tree}`])).trim();
  const [{ graph }, names] = await Promise.all([shapeOf(project, at), namesIn(project)]);
  if (!graph.files.has(path)) return null;
  return { name: nameOf(path, names), usedBy: parts(graph.importedBy.get(path) ?? [], names), uses: parts(new Set(graph.imports.get(path) ?? []), names) };
}

/** Which part uses which, and with how many files. */
function linksOf({ graph }: Shape, nameOfPart: (file: string) => string): Map<string, { from: string; to: string; files: number }> {
  const area = new Map([...graph.files.keys()].map((f) => [f, nameOfPart(f)]));
  const found = new Map<string, { from: string; to: string; files: number }>();
  for (const [file, uses] of graph.imports) {
    const from = area.get(file) ?? nameOfPart(file);
    for (const to of new Set(uses.map((f) => area.get(f) ?? nameOfPart(f)))) {
      if (to === from) continue;
      const key = `${from}\n${to}`;
      found.set(key, { from, to, files: (found.get(key)?.files ?? 0) + 1 });
    }
  }
  return found;
}

/** The numbers that moved between two moments, and the parts that didn't use each other before. */
function compared(was: Shape, now: Shape, names: Names): Pick<Effect, 'moved' | 'links'> {
  const moved: Effect['moved'] = [];
  const count = (what: string, before: string[], after: string[]) => {
    if (before.length === after.length) return;
    const grew = after.length > before.length;
    const others = new Set(grew ? before : after);
    const where = (grew ? after : before).filter((x) => !others.has(x)).flatMap((x) => x.split('\n').map((f) => nameOf(fileOf(f), names)));
    moved.push({ what, before: before.length, after: after.length, where: [...new Set(where)].slice(0, 6) });
  };
  const groups = (g: string[][]) => g.map((x) => [...x].sort().join('\n'));
  count('Files tied in a circle', was.circles.flat(), now.circles.flat());
  count('Very long functions', [...was.long.keys()], [...now.long.keys()]);
  count('Copied functions', groups(was.copies), groups(now.copies));
  const area = (f: string) => areaOf(f, names).name;
  const before = linksOf(was, area);
  return { moved, links: [...linksOf(now, area)].flatMap(([key, { from, to }]) => (before.has(key) ? [] : [{ from, to }])) };
}

/** What a change did to the shape of the code. Null when it touched no code of the app. */
export async function effectOf(project: string, c: Changes): Promise<Effect | null> {
  const changed = c.areas.flatMap((a) => a.files).map((f) => f.path).filter(isApp);
  if (!changed.length) return null;
  const base = (await git(project, ['rev-parse', `${c.base}^{tree}`])).trim();
  const [was, now, names] = await Promise.all([shapeOf(project, base), shapeOf(project, c.tree), namesIn(project)]);
  const mine = new Set(changed);
  const { moved, links: fresh } = compared(was, now, names);
  const users = new Set(changed.flatMap((f) => [...(now.graph.importedBy.get(f) ?? []), ...(was.graph.importedBy.get(f) ?? [])]).filter((f) => !mine.has(f) && now.graph.files.has(f)));
  const up = moved.some((m) => m.after > m.before), down = moved.some((m) => m.after < m.before);
  return {
    topic: c.topic, code: c.code ?? c.tree, result: up && down ? 'mixed' : up ? 'tangled' : down ? 'simpler' : 'same',
    moved, links: fresh, parts: parts(changed, names).map((p) => p.name), usedBy: parts(users, names),
  };
}

const MONTH = 30 * 24 * 3600;

const COMMIT = /^[\da-f]{40}$/;
const treeAt = async (project: string, commit: string) => (await git(project, ['rev-parse', `${commit}^{tree}`])).trim();

const MOMENTS = 9;
/** Moments of main with about as much work between them, from the first commit to now: at most one a day, unless the project is only a few days old. */
export async function momentsOf(project: string): Promise<Moment[]> {
  const main = await mainOf(project);
  const days = new Map<string, Moment>(), each: Moment[] = [];
  for (const line of (await git(project, ['log', '--first-parent', '--format=%H %ct %cs', main])).split('\n')) {
    const [commit, at, day] = line.split(' ');
    // the last commit of a day comes first in the list
    if (!commit || !day) continue;
    each.push({ commit, at: Number(at) * 1000 });
    if (!days.has(day)) days.set(day, each.at(-1)!);
  }
  const all = (days.size < 4 ? each : [...days.values()]).reverse();
  const steps = Math.min(MOMENTS, all.length);
  return steps < 2 ? all : Array.from({ length: steps }, (_, i) => all[Math.round((i * (all.length - 1)) / (steps - 1))]!);
}

async function rulesHere(project: string) {
  const main = await mainOf(project);
  const [shape, names, kept] = await Promise.all([treeAt(project, main).then((t) => shapeOf(project, t)), namesAt(project, main), keptAt(project, main)]);
  return { graph: shape.graph, names, kept, partOf: (f: string) => areaOf(f, names).name };
}
/** Lets one file break a rule of the project, in the picture of the code only. */
export async function tryRule(project: string, name: string, kind: Rule['kind']): Promise<Tried | null> {
  const { graph, names, kept, partOf } = await rulesHere(project);
  return breakRule(graph, kept, name, kind, partOf, (f) => nameOf(f, names));
}

/** The whole app on main: its parts, what uses what, and what is new since a month ago. `then`: at an earlier moment, and what was new since the one before it. */
export async function wholeOf(project: string, engines: string[] = [], then?: { commit: string; before?: string | undefined }): Promise<Whole> {
  if (then && ![then.commit, then.before ?? then.commit].every((c) => COMMIT.test(c))) throw Error('This moment isn’t known.');
  const today = await mainOf(project);
  const main = then?.commit ?? today;
  const at = Math.floor(Date.now() / 1000) - MONTH;
  const old = then ? then.before ?? '' : (await git(project, ['rev-list', '-1', `--before=${at}`, main])).trim();
  const [now, was, names, renamed] = await Promise.all([
    treeAt(project, main).then((t) => shapeOf(project, t)), old ? treeAt(project, old).then((t) => shapeOf(project, t)) : null, namesAt(project, today),
    old ? git(project, ['diff', '--name-status', '-M', '--diff-filter=R', '-z', old, main]) : '',
  ]);
  const tied = new Set(now.circles.flat());
  const long = [...now.long.keys()].map(fileOf);
  // A file that only moved is not new, and neither is a part made of files that moved.
  const moves = renamed.split('\0');
  const movedTo = new Map(moves.flatMap((_, i) => (i % 3 === 2 ? [[moves[i - 1]!, moves[i]!] as const] : [])));
  const there = new Set([...(was?.graph.files.keys() ?? []), ...movedTo.values()]);

  const level = (nameOfPart: (file: string) => string, group?: (file: string) => string): Level => {
    const found = new Map<string, string[]>();
    for (const f of now.graph.files.keys()) { const name = nameOfPart(f); found.set(name, [...(found.get(name) ?? []), f]); }
    const before = was && {
      parts: new Set([...was.graph.files.keys()].map(nameOfPart)),
      // a link is as old as its files, also when one of them stands in another part now
      links: new Set([...linksOf(was, nameOfPart).keys(), ...linksOf(was, (f) => nameOfPart(movedTo.get(f) ?? f)).keys()]),
    };
    return {
      parts: [...found].map(([name, files]): Part => {
        const own = new Set(files);
        return {
          name, long: long.filter((f) => own.has(f)).length, tied: files.filter((f) => tied.has(f)).length,
          files: files.map((path) => ({ path, name: nameOf(path, names), users: now.graph.importedBy.get(path)?.size ?? 0 })).sort((a, b) => b.users - a.users || a.name.localeCompare(b.name)),
          ...(before && !before.parts.has(name) && files.filter((f) => there.has(f)).length * 2 < files.length ? { fresh: true } : {}),
          ...(group ? { group: group(files[0]!) } : {}),
        };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      // What a new or renamed part uses says nothing new about the parts that were there.
      links: [...linksOf(now, nameOfPart)].map(([key, l]) => ({ ...l, ...(before && before.parts.has(l.from) && before.parts.has(l.to) && !before.links.has(key) ? { fresh: true } : {}) })),
    };
  };
  const big = (f: string) => bigOf(f, names);
  const kept = then ? null : await keptAt(project, main);
  return {
    ...(kept ? { rules: rulesOf(now.graph, kept, (f) => areaOf(f, names).name) } : {}),
    big: level(big), small: level((f) => areaOf(f, names).name, big),
    engines: engines.map((name) => {
      const users = [...now.outside].flatMap(([f, uses]) => (uses.has(name) ? [f] : []));
      return { name, big: parts(users, names, big), small: parts(users, names) };
    }),
    ...(was && !then ? { since: { at: at * 1000, moved: compared(was, now, names).moved } } : {}),
  };
}
