import { dirname } from 'node:path';
import type { Advised } from '../shared/types';
import { copiedFunctions } from '../../../payload/workflow/tools/lib/funclen.mjs';
import { buildGraph, projectAliases } from '../../../payload/workflow/tools/lib/graph.mjs';
import { lookAlikes } from '../../../payload/workflow/tools/lib/likeness.mjs';
import { git, mainOf, namesAt, titleOf } from './changes';
import { filesAt, isApp } from './shape';

/**
 * A part of the app that would do better in a repo of its own, by the signs of Cairvio's guide about splitting. Everything here is
 * counted on main and in git; whether its rules are general is for the agent and the person to judge.
 */

/** `alone`: how much of the changes to it touch nothing else. `busy`: above this share of all changes, features keep going through it. */
const FEW = { files: 3, lines: 120, doors: 2, changes: 6, shared: 2 }, ALONE = 0.6, BUSY = 0.4, HALF = 0.5, FRESH = 0.3;
const HISTORY = 300, MONTH = 30 * 24 * 3600;
const TEST = /\.(?:test|spec)\.\w+$|_test\.(?:go|py)$|(?:^|\/)(?:tests?|__tests__|spec)\/.*\.(?:[mc]?[jt]sx?|rs|py|go)$/;
const SCREEN = /\.(?:[jt]sx|vue|svelte)$/;
const LANGUAGE: Record<string, string> = { rs: 'Rust', py: 'Python', go: 'Go' };
const languageOf = (f: string) => LANGUAGE[f.slice(f.lastIndexOf('.') + 1)] ?? '';

/** Long measuring lets go now and then, so the window never waits for it. */
export function breather(every = 25): () => Promise<void> {
  let last = Date.now();
  return async () => { if (Date.now() - last < every) return; await new Promise((r) => setImmediate(r)); last = Date.now(); };
}

interface Part {
  dir: string; files: string[]; lines: number; users: string[];
  /** Its files that the rest of the app uses. */
  doors: string[];
  /** Files of the app it uses itself. */
  needs: string[];
  tests: number; language: string;
  touched: number; alone: number;
  /** Too new, or in the way of most work: the guide says to wait. */
  wait: boolean;
}
interface Commit { at: number; files: { path: string; edit: boolean }[] }
/** What goes along with any change, and so says nothing about where it belongs. */
const ALONG = /(?:^|\/)docs?\/|\.(?:md|mdx|txt)$|(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|go\.sum)$/i;

async function historyOf(project: string, main: string): Promise<Commit[]> {
  const out = await git(project, ['log', '--no-merges', '--no-renames', '-n', String(HISTORY), '--format=%x01%ct', '--name-status', '-z', main]);
  return out.split('\x01').slice(1).map((c) => {
    const [at, ...rest] = c.split('\0');
    const files: Commit['files'] = [];
    for (let i = 0; i + 1 < rest.length; i++) {
      const status = rest[i]!.trim();
      if (/^[A-Z]$/.test(status)) files.push({ path: rest[++i]!, edit: status === 'M' });
    }
    return { at: Number(at), files: files.filter((f) => !TEST.test(f.path) && !ALONG.test(f.path)) };
  }).filter((c) => c.files.some((f) => isApp(f.path)));
}

/** Every folder of the app that is big enough to be a part, and small enough not to be the app itself. */
async function partsOf(project: string, main: string): Promise<{ parts: Part[]; code: Map<string, string> }> {
  const [all, commits] = await Promise.all([
    filesAt(project, `${main}^{tree}`, (f) => isApp(f) || TEST.test(f) || /(?:^|\/)(?:tsconfig[^/]*|package)\.json$/.test(f) || f === 'cairvio.json'), historyOf(project, main),
  ]);
  const code = new Map([...all].filter(([f]) => isApp(f)));
  const apps = (() => { try { return (JSON.parse(all.get('cairvio.json') ?? '{}') as { apps?: { root?: string }[] }).apps; } catch { return undefined; } })();
  const graph = buildGraph(new Map([...all].filter(([f]) => isApp(f) || TEST.test(f))), [], { aliases: projectAliases(apps, (f) => all.get(f) ?? null) });
  // packages of the same repo use each other by name, and those lines are in no graph
  const packs = [...all].filter(([f]) => /(?:^|\/)package\.json$/.test(f)).flatMap(([f, text]) => { try { const { name } = JSON.parse(text) as { name?: unknown }; return typeof name === 'string' && name ? [[name, dirname(f)] as const] : []; } catch { return []; } });
  const named = new Map([...code].map(([f, text]) => {
    const said = packs.length > 1 ? [...text.matchAll(/(?:\bfrom|\bimport|\brequire\(|\bimport\()\s*["']([^"'\n]+)["']/g)].map((m) => m[1]!) : [];
    return [f, new Set(packs.filter(([name, at]) => !(at === '.' || f.startsWith(`${at}/`)) && said.some((s) => s === name || s.startsWith(`${name}/`))).map(([, at]) => at))] as const;
  }));
  const folders = new Map<string, string[]>();
  for (const f of code.keys()) for (let d = dirname(f); d !== '.'; d = dirname(d)) folders.set(d, [...(folders.get(d) ?? []), f]);
  const count = (fs: string[]) => fs.reduce((n, f) => n + code.get(f)!.split('\n').filter((l) => l.trim()).length, 0);
  const total = count([...code.keys()]), newest = commits[0]?.at ?? 0;
  const rest = breather();
  const parts: Part[] = [];
  for (const [dir, files] of folders) {
    await rest();
    // screens belong to the app that shows them
    // and a folder of several packages holds parts, but is none
    if (files.length < FEW.files || files.some((f) => SCREEN.test(f)) || packs.filter(([, at]) => at.startsWith(`${dir}/`)).length > 1) continue;
    const lines = count(files);
    if (lines < FEW.lines || lines > total * HALF) continue;
    const own = new Set(files);
    const used = files.map((f) => [f, [...(graph.importedBy.get(f) ?? [])].filter((u) => !own.has(u) && code.has(u))] as const);
    const within = (at: string, d: string) => at === d || at.startsWith(`${d}/`);
    const pack = packs.map(([, at]) => at).filter((at) => at !== '.' && (within(at, dir) || within(dir, at)));
    const byName = [...named].filter(([f, to]) => !own.has(f) && pack.some((at) => to.has(at))).map(([f]) => f);
    const namesOthers = [...new Set(files.flatMap((f) => [...named.get(f)!]))].filter((at) => !within(at, dir));
    const languages = new Set(files.map(languageOf)), language = languages.size === 1 ? [...languages][0]! : '';
    const testing = [...new Set(files.flatMap((f) => [...(graph.importedBy.get(f) ?? [])]))].filter((t) => !code.has(t) && (graph.imports.get(t) ?? []).every((f) => own.has(f) || !code.has(f)));
    const mine = commits.filter((c) => c.files.some((f) => own.has(f.path) || f.path.startsWith(`${dir}/`)));
    const alone = mine.filter((c) => c.files.every((f) => f.path.startsWith(`${dir}/`))).length;
    const fresh = new Set(mine.filter((c) => newest - c.at < MONTH).flatMap((c) => c.files.filter((f) => !f.edit && f.path.startsWith(`${dir}/`)).map((f) => f.path)));
    parts.push({
      dir, files, lines, users: [...new Set([...used.flatMap(([, u]) => u), ...byName])], doors: [...used.filter(([, u]) => u.length).map(([f]) => f), ...(byName.length ? pack.slice(0, 1) : [])],
      needs: [...[...new Set(files.flatMap((f) => graph.imports.get(f) ?? []))].filter((f) => !own.has(f) && code.has(f)), ...namesOthers], tests: testing.length,
      language: language && [...code.keys()].some((f) => !own.has(f) && languageOf(f) !== language) ? language : '', touched: mine.length, alone,
      wait: fresh.size > files.length * FRESH || (mine.length - alone) > commits.length * BUSY,
    });
  }
  return { parts, code };
}

/** The first commits of a project: two folders with one of them in common are the same project twice. */
const rootsOf = async (project: string, main: string) => new Set((await git(project, ['rev-list', '--max-parents=0', main])).split('\n').filter(Boolean));

export interface Neighbours { path: string; name: string }
/** How many pieces of a part another project holds too, word for word or nearly. */
async function sharedWith(part: Part, code: Map<string, string>, theirs: Map<string, string>): Promise<number> {
  const mine = new Map(part.files.map((f) => [`own:${f}`, code.get(f)!]));
  const ends = new Set(part.files.map((f) => f.slice(f.lastIndexOf('.'))));
  const files = [...theirs].filter(([f]) => ends.has(f.slice(f.lastIndexOf('.'))));
  const rest = breather(), found = new Set<string>();
  const both = (a: string, b: string) => a.startsWith('own:') !== b.startsWith('own:');
  for (let i = 0; i < files.length; i += 30) {
    await rest();
    const beside = new Map([...mine, ...files.slice(i, i + 30).map(([f, text]) => [`their:${f}`, text] as const)]);
    for (const group of copiedFunctions(beside, 8)) if (group.some((g) => g.startsWith('their:'))) for (const g of group) if (g.startsWith('own:')) found.add(g);
    for (const { a, b } of lookAlikes(beside, { minLines: 8, min: 0.8, max: 1000 })) if (both(a.file, b.file)) { const own = a.file.startsWith('own:') ? a : b; found.add(`${own.file}:${own.name}`); }
  }
  return found.size;
}

const signsOf = (p: Part) => ({
  alone: p.touched >= FEW.changes && p.alone / p.touched >= ALONE,
  closed: !p.needs.length && p.doors.length <= FEW.doors && (p.doors.length > 0 || Boolean(p.language)),
  own: p.tests > 0 || Boolean(p.language),
});

/** At most one part. `others`: the other projects the person opened here. */
export async function splitOf(project: string, others: Neighbours[] = []): Promise<Advised[]> {
  const main = await mainOf(project);
  const [{ parts, code }, names] = await Promise.all([partsOf(project, main), namesAt(project, main)]);
  // a part the app leans on in many places, or that leans on the app, is tied too tight to take out yet
  const able = parts.filter((p) => !p.wait && p.needs.length <= 3 && p.doors.length <= 6 && (p.users.length || p.language))
    .map((p) => ({ p, signs: signsOf(p) })).map((x) => ({ ...x, n: Object.values(x.signs).filter(Boolean).length })).filter((x) => x.n)
    .sort((a, b) => b.n - a.n || b.p.lines - a.p.lines).slice(0, 6);
  if (!able.length) return [];

  const roots = await rootsOf(project, main);
  let best: { p: Part; signs: ReturnType<typeof signsOf>; n: number; other?: string; at?: string; shared: number } | null = null;
  for (const o of others.filter((x) => x.path !== project).slice(0, 8)) {
    const theirs = await (async () => {
      const at = await mainOf(o.path);
      return [...await rootsOf(o.path, at)].some((r) => roots.has(r)) ? null : filesAt(o.path, `${at}^{tree}`, (f) => isApp(f) && !SCREEN.test(f));
    })().catch(() => null);
    if (!theirs) continue;
    for (const x of able) {
      const shared = await sharedWith(x.p, code, theirs);
      if (shared >= FEW.shared && (!best || x.n > best.n || (x.n === best.n && shared > best.shared))) best = { ...x, other: o.name, at: o.path, shared };
    }
  }
  // with one app only, a folder with a front door gives most of the gain: then it has to be strong in every way, and the question is who else wants it
  best ??= able.filter((x) => x.n === 3).map((x) => ({ ...x, shared: 0 }))[0] ?? null;
  if (!best) return [];

  const { p, signs, other, shared } = best;
  // "src" is where a part keeps its code, not what it is
  const name = titleOf(/\/(?:src|lib)$/.test(p.dir) && !names[p.dir] ? dirname(p.dir) : p.dir, names), door = p.doors.length > FEW.doors;
  const facts = [
    ...(other ? [`${other} holds ${shared} pieces of it too`] : []),
    ...(signs.alone ? [`${p.alone} of its ${p.touched} changes touched nothing else`] : []),
    ...(p.language ? [`Written in ${p.language}`] : p.tests ? ['Has tests of its own'] : []),
    p.needs.length ? `Still uses ${p.needs.length} ${p.needs.length === 1 ? 'piece' : 'pieces'} of your app` : 'Uses nothing of your app',
    ...(door ? [`Your app reaches into ${p.doors.length} of its files`] : []),
  ];
  return [{
    id: `split ${p.dir}`, do: other ? 'split' : 'product', kind: 'part', weight: p.alone + shared, facts,
    title: !other ? `${name} could stand on its own` : door ? `${name}: one front door first, then a home of its own` : `${name} could be one part that both apps use`,
    why: !other ? 'Nothing else of yours needs it yet, so moving it only pays when somebody else wants it. Finding that out is a short check, and no is a good answer too.'
      : door ? 'Your app reaches it in too many ways to take it out now. The first step changes nothing you see.'
      : p.needs.length ? 'Now every improvement has to be made twice. It still leans on your app a little, so the plan starts with that. Nothing moves before you pick a card.'
      : 'Now every improvement has to be made twice. You get a plan in cards first, and nothing moves before you pick one.',
    apart: { name, files: p.files.length, ...(other ? { other } : {}), ...(door ? { door: true as const } : {}) },
    spots: [p.dir, ...p.doors.map((f) => `used by the app: ${f}`), ...p.needs.map((f) => `uses of the app: ${f}`), ...(best.at ? [`the other project: ${best.at}`] : [])],
  }];
}

/** What the press on the card says. What was measured goes in a file, because names in it come from the project. */
export const SPLIT = '/anatomy Look at how this part could move to a repo of its own, so more than one app can use it. Show me how it is now and how it could be, and what it costs me each time after. Propose it as cards in this order: first one front door the app goes through, then the split with its history and tests, then the app taking the package. If you think it should stay, say so. Move nothing yourself.';
export const DOOR = '/anatomy Look at how my app could reach this part through one front door only, as the step before it can move to a repo of its own. Show me how it is now and how it could be, and propose it as one card. Change nothing yourself.';
export const PRODUCT = 'Could this part of my app be a product of its own? Find out shortly: who else would want it, what they use today, what the smallest version is somebody would try, and what already exists. Look things up instead of guessing, and say what you could not find. End with yes, not now or no, and why. No is a good answer. Build and change nothing.';
