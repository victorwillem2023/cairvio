import { posix } from 'node:path';
import type { Idea } from '../shared/types';
import { buildGraph, projectAliases } from '../../../payload/workflow/tools/lib/graph.mjs';
import { git, treeOf } from './changes';
import { filesAt, isApp } from './shape';

/**
 * Whether the code bears out a line on the map in "How it works". An agent told the steps, so a line between two of them is only
 * drawn when the places it named hang together in the code: one uses the other, also through files between them, or one file uses both.
 * It says that they are joined, not what goes over the line.
 */
interface Joined { lines: Map<string, number>; uses: Map<string, Set<string>>; /** Files the project has and Cairvio can't read this way, like Ruby, a table or a script of its own. */ closed: Set<string> }

const PAGE = /\.(?:html|css|scss)$/, GODOT = /\.(?:gd|tscn|tres)$/, OTHER = /(?:^|\/)(?:tsconfig[^/]*\.json|project\.godot|feel\.json)$|^cairvio\.json$/;
/** The address of something a server answers, as it stands in the code: "/api/plan". The page and the server share nothing else. */
const ADDRESS = /(['"`])(\/api(?:\/[\w-]+)+)\/?(?:\1|\?|\$\{)/g;
/** Where such an address is answered instead of asked for: compared with, a case, a name in a list, or given to a server. */
const ANSWERS = /(?:===?\s*|\bcase\s+|\b(?:app|router|server|fastify|hono)\.\w+\(\s*)$/;
const LINKED = /(?:src|href)=["']([^"'?#:]+)["']|@(?:import|use)\s+(?:url\()?["']([^"'?#:]+)["']/gi;
const RES = /["']res:\/\/([^"'\n]+)["']/g;

/** In Godot a script is used by the name it gives itself, or by its address from the folder of the game. */
function godot(all: Map<string, string>, add: (from: string, to: string) => void) {
  const games = [...all.keys()].filter((f) => f.endsWith('project.godot')).map((f) => posix.dirname(f)).sort((a, b) => b.length - a.length);
  const gameOf = (f: string) => games.find((g) => g === '.' || f.startsWith(`${g}/`)) ?? '.';
  const files = [...all].filter(([f]) => GODOT.test(f)).map(([f, text]) => ({ f, game: gameOf(f), text }));
  const named = new Map(files.flatMap(({ f, game, text }) => { const n = /^class_name\s+(\w+)/m.exec(text)?.[1]; return n ? [[`${game}\n${n}`, f] as const] : []; }));
  for (const { f, game, text } of files) {
    for (const m of text.matchAll(RES)) add(f, posix.join(game, m[1]!));
    if (f.endsWith('.gd')) for (const [word] of text.replace(/"(?:\\.|[^"\\\n])*"|#.*/g, '').matchAll(/\b[A-Z]\w*/g)) { const to = named.get(`${game}\n${word}`); if (to) add(f, to); }
  }
}

/** Without the comments that stand on lines of their own: an import in an example there is no import. */
export const uncommented = (text: string): string => text.replace(/^[ \t]*(?:\/\/.*|\/\*[\s\S]*?\*\/)/gm, '');
const COMMENTED = /\.(?:[mc]?[jt]sx?|vue|svelte|rs)$/;

/** `isCode`: which files count. `shapes`: also what a file knows only the shape of, which no line in an idea can lean on. */
export function join(all: Map<string, string>, closed: string[] = [], { isCode = isApp, shapes = false } = {}): Joined {
  const code = new Map([...all].filter(([f]) => isCode(f)));
  const settings = (() => { try { return JSON.parse(all.get('cairvio.json') ?? '{}') as { apps?: { root?: string }[] }; } catch { return {}; } })();
  const graph = buildGraph(new Map([...code].map(([f, text]) => [f, COMMENTED.test(f) ? uncommented(text) : text])), [...all.keys()].filter((f) => PAGE.test(f)), { aliases: projectAliases(settings.apps, (f) => all.get(f) ?? null) });
  const uses = new Map([...all.keys()].map((f) => [f, new Set<string>()]));
  const add = (from: string, to: string) => { if (from !== to && uses.has(to)) uses.get(from)?.add(to); };
  // what a file knows only the shape of, it doesn't use
  for (const [f, to] of graph.imports) for (const t of to) if (shapes || !graph.types?.get(f)?.has(t)) add(f, t);
  const asked = new Map<string, Set<string>>(), answered = new Map<string, Set<string>>();
  const note = (to: Map<string, Set<string>>, address: string, f: string) => to.set(address, (to.get(address) ?? new Set()).add(f));
  for (const [f, text] of all) {
    if (code.has(f)) for (const m of text.matchAll(ADDRESS)) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 9);
      note(ANSWERS.test(text.slice(Math.max(0, m.index - 40), m.index)) || (m[0].endsWith(m[1]!) && /^\s*:/.test(after)) ? answered : asked, m[2]!, f);
    }
    if (PAGE.test(f)) for (const m of text.matchAll(LINKED)) { const to = (m[1] ?? m[2])!; add(f, posix.join(posix.dirname(f), to)); if (to.startsWith('/')) add(f, to.slice(1)); }
  }
  godot(all, add);
  for (const [address, from] of asked) for (const a of from) for (const b of answered.get(address) ?? []) add(a, b);
  return { lines: new Map([...all].map(([f, text]) => [f, text.split('\n').length])), uses, closed: new Set(closed) };
}

function reaches({ uses }: Joined, from: string, to: string): boolean {
  const seen = new Set([from]), next = [from];
  for (let f = next.pop(); f; f = next.pop()) {
    if (f === to) return true;
    for (const t of uses.get(f) ?? []) if (!seen.has(t)) { seen.add(t); next.push(t); }
  }
  return false;
}

/** The file a step points at. Null: the project hasn't got it, or it isn't that long. `closed`: it is there, and can't be read this way. */
function placeOf(j: Joined, where?: string): { file: string; closed?: true } | null {
  const [, file = '', line = '1'] = /^(.+?)(?::(\d+).*)?$/.exec(where ?? '') ?? [];
  if (j.closed.has(file)) return { file, closed: true };
  const long = j.lines.get(file);
  return long !== undefined && Number(line) >= 1 && Number(line) <= long ? { file } : null;
}

/**
 * For every step but the last: does the code bear out the line to the next one? Null: nobody can tell, because a place is in code that
 * Cairvio can't read. The person isn't in the code, so a line from them asks only for a real place.
 */
export function borneOut(j: Joined, idea: Idea): (boolean | null)[] {
  const at = idea.steps.map((s) => placeOf(j, s.where));
  return idea.steps.slice(1).map((s, i) => {
    const [a, b] = [at[i], at[i + 1]], you = idea.steps[i]!.kind === 'you';
    if (you || s.kind === 'you') return Boolean(you ? b : a);
    if (!a || !b) return false;
    if (a.closed || b.closed) return a.file === b.file || null;
    return reaches(j, a.file, b.file) || reaches(j, b.file, a.file) || [...j.uses.values()].some((u) => u.has(a.file) && u.has(b.file));
  });
}

/** The code as it stands in the folder now, uncommitted too: that is what the agent read. A project can be a folder inside a bigger repo. */
async function textsOf(project: string, tree: string, reads: (file: string) => boolean): Promise<{ all: Map<string, string>; closed: string[] }> {
  const inside = (await git(project, ['rev-parse', '--show-prefix'])).trim();
  const own = (f: string) => (f.startsWith(inside) ? f.slice(inside.length) : null);
  const all = await filesAt(project, tree, (f) => { const o = own(f); return o !== null && reads(o); });
  const listed = (await git(project, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', tree])).split('\0').flatMap((f) => own(f) || []);
  return { all: new Map([...all].map(([f, text]) => [own(f)!, text])), closed: listed.filter((f) => !reads(f)) };
}
const reads = (f: string) => isApp(f) || PAGE.test(f) || GODOT.test(f) || OTHER.test(f);
const read = async (project: string, tree: string): Promise<Joined> => { const { all, closed } = await textsOf(project, tree, reads); return join(all, closed); };

/** Everything a project is made of, with its own tools and scripts: for some repos those are most of the work. */
const isMade = (f: string) => isApp(f.replace(/^(?:scripts|tools)\//, '')) && !/(?:^|\/)(?:tests?|examples|fixtures)\//.test(f);
export async function madeOf(project: string, tree: string) {
  const { all } = await textsOf(project, tree, (f) => isMade(f) || reads(f) || f === 'package.json' || f === 'README.md');
  return { all, uses: join(all, [], { isCode: isMade, shapes: true }).uses, files: [...all.keys()].filter((f) => isMade(f) || /\.(?:gd|tscn)$/.test(f)) };
}

let kept: { key: string; joined: Promise<Joined> } | null = null;
/** The ideas with what the code says about their lines. Without `sure` nobody could look, and that isn't the same as a no. */
export async function withLines(project: string, ideas: Idea[]): Promise<Idea[]> {
  const bare = ideas.map(({ sure: _sure, ...i }): Idea => i);
  if (!bare.length) return bare;
  try {
    const tree = (await treeOf(project)).trim(), key = `${project}\n${tree}`;
    if (kept?.key !== key) kept = { key, joined: read(project, tree) };
    const joined = await kept.joined;
    return bare.map((i) => ({ ...i, sure: borneOut(joined, i) }));
  } catch { kept = null; return bare; }
}
