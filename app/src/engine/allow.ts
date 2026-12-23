import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { audienceOf } from '../../../payload/workflow/tools/lib/audience.mjs';
import { matchesAny } from '../../../payload/workflow/tools/lib/glob.mjs';
import { rewriteJson } from '../../../payload/workflow/tools/lib/jsonlayout.mjs';
import { flatNames, nameProblem, sortedNamesText } from '../../../payload/workflow/tools/lib/names.mjs';
import { allowed } from '../../../payload/workflow/tools/lib/network.mjs';
import { byKind, limitOf as mostOf, measureOf, oversize } from '../../../payload/workflow/tools/lib/size.mjs';
import { limitOf } from '../../../payload/workflow/tools/lib/speed.mjs';
import type { Allowing, AllowPlan, Gauge, OldOnes, Source } from '../shared/types';
import { areaOf, FOLLOWS, git, mainOf, nameOf, namesIn, type Names } from './changes';
import type { Asked } from './grow';
import { mayUse, momentOf, type Entry, type Moment } from './reach';
import { blocked } from './settings';
import { isApp } from './shape';

/**
 * What an app may do: which services and data it uses, the limits it stays under and the exceptions that were accepted. All of it
 * is read from main with Cairvio's own measures. Only a press of the person writes here, one file at a time and as one commit.
 */

const CONFIG = 'cairvio.json', NAMES = '.cairvio/names.json', BASELINE = '.cairvio/baseline.json', UNUSED = '.cairvio/unused-baseline.json', SPEED = '.cairvio/speed-baseline.json';
type Loose = Record<string, unknown>;
const object = (text: string | null | undefined): Loose => { try { const v: unknown = JSON.parse((text ?? '{}').replace(/^\uFEFF/, '')); return v && typeof v === 'object' && !Array.isArray(v) ? v as Loose : {}; } catch { return {}; } };
const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const stampOf = (text: string | null) => (text === null ? 'none' : createHash('sha256').update(text).digest('hex').slice(0, 16));
const unique = (list: string[]) => [...new Set(list)];
const folderOf = (f: string) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');

/** What was measured on main, and the services the person said yes to in a session of a project that keeps no list. Kept by the app, outside the project. */
export interface Kept { at?: number; /** The commit of main it was measured on. */ code?: string; weight?: string; speed?: string; unused?: string; yes?: string[] }
export class AllowShelf {
  constructor(private readonly folder: string) {}
  private file(project: string) { return join(this.folder, `${stampOf(project)}.json`); }
  get(project: string): Kept { return object(read(this.file(project))) as Kept; }
  keep(project: string, more: Kept) {
    mkdirSync(this.folder, { recursive: true });
    const file = this.file(project);
    writeFileSync(`${file}.next`, JSON.stringify({ ...this.get(project), ...more }));
    renameSync(`${file}.next`, file);
  }
}

/** Where something is used, by the names the project gave its parts. */
const partsOf = (files: string[], names: Names) => unique(files.map((f) => nameOf(f.replace(/:\d+$/, ''), names)));
const plainHost = (host: string) => host.replace(/^(?:www|api|cdn)\./, '');

const SAYS = { no: 'May not be used', both: 'Not looked at yet', yes: 'Waits for your yes', licence: 'Licence not checked' };

export function sourcesOf(m: Moment, names: Names, yes: string[] = []): Source[] {
  const entries = m.config.licences ?? [], list = m.config.security?.egress;
  const forMe = audienceOf(m.config) === 'me';
  const out = new Map<string, { e?: Entry; kind: Source['kind']; name: string; hosts: string[]; files: string[]; at: string[] }>();
  const put = (id: string, base: { e?: Entry | undefined; kind: Source['kind']; name: string }, more: { host?: string; file?: string; at: string[] }) => {
    const one = out.get(id) ?? { kind: base.kind, name: base.name, ...(base.e ? { e: base.e } : {}), hosts: [], files: [], at: [] };
    if (more.host) one.hosts.push(more.host);
    if (more.file) one.files.push(more.file);
    one.at.push(...more.at);
    out.set(id, one);
  };
  for (const [host, at] of m.hosts) {
    const i = entries.findIndex((e) => allowed(host, e.hosts ?? []));
    put(i < 0 ? `host ${host}` : `entry ${i}`, { e: entries[i], kind: 'web', name: entries[i]?.name || plainHost(host) }, { host, at });
  }
  const code = [...m.files].filter(([f]) => isApp(f));
  for (const file of m.data) {
    const i = entries.findIndex((e) => matchesAny(file, e.files ?? [])), folder = folderOf(file), base = file.split('/').at(-1)!;
    put(i < 0 ? `data ${folder}` : `entry ${i}`, { e: entries[i], kind: 'data', name: entries[i]?.name || (folder ? nameOf(folder, names) : base) }, { file, at: code.filter(([, t]) => t.includes(base)).map(([f]) => f) });
  }
  // data the code reads that git doesn't hold
  for (const [ext, at] of m.kinds) {
    const i = entries.findIndex((e) => (e.files ?? []).some((g) => g.toLowerCase().endsWith(`.${ext}`)));
    put(i < 0 ? `kind ${ext}` : `entry ${i}`, { e: entries[i], kind: 'data', name: entries[i]?.name || `Its .${ext} files` }, { at });
  }
  return [...out].map(([id, { e, kind, name, hosts, files, at }]): Source => {
    const may = mayUse(e, forMe);
    const all = unique(hosts).map((host) => ({ host, ok: list ? allowed(host, list) : yes.includes(host) }));
    const waits = all.some((h) => !h.ok), open = may === 'unchecked';
    const tone = may === 'no' ? 'no' : waits || open ? 'look' : 'good';
    return {
      id, kind, name, tone, hosts: all, files, parts: partsOf(at, names), may,
      say: may === 'no' ? SAYS.no : waits && open ? SAYS.both : waits ? SAYS.yes : open ? SAYS.licence : 'Allowed',
      ...(e?.licence ? { licence: e.licence } : {}), ...(/^https?:\/\//.test(e?.terms ?? '') ? { terms: e!.terms! } : {}), ...(e?.credit ? { credit: e.credit } : {}),
      can: [...(waits && may !== 'no' ? ['allow' as const] : []), ...(open ? ['look' as const] : []), 'out'],
    };
  }).sort((a, b) => ['no', 'look', 'good'].indexOf(a.tone) - ['no', 'look', 'good'].indexOf(b.tone) || a.name.localeCompare(b.name));
}

const ms = (said: string) => { const m = /^([\d.]+) (ms|s)$/.exec(said.trim()); return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : undefined; };
/** The computer the numbers were taken on, said the way Cairvio says it: a time of another one is no measure for this one. */
const MACHINE = () => `${cpus()[0]?.model?.trim() ?? 'unknown'} x${cpus().length}`;

/** The gauge shows the page that is closest to its limit, or furthest over it. */
const tightest = (rows: Gauge['rows']) => [...rows].filter((r) => r.value !== undefined).sort((a, b) => b.value! / (b.limit ?? Infinity) - a.value! / (a.limit ?? Infinity) || b.value! - a.value!)[0];
const asGauge = (g: Pick<Gauge, 'id' | 'unit'>, rows: Gauge['rows'], more: Partial<Gauge> = {}): Gauge => {
  const top = tightest(rows);
  return { ...g, ...(top ? { value: top.value! } : {}), ...(top?.limit !== undefined ? { limit: top.limit } : {}), rows, ...more };
};

const WEIGHED = /^page weight(?: \((.+?)\))?: ([\d.]+) KB\b(.*)$/;
export function weightGauge(said: string | undefined, at: number | undefined, most: number): Gauge {
  const rows = (said ?? '').split(/\r?\n/).flatMap((line) => {
    const m = WEIGHED.exec(line);
    if (!m) return [];
    // a page that was over the budget before may stay as heavy as it was, with a little room
    const limit = /room up to ([\d.]+) KB/.exec(m[3]!)?.[1] ?? /(?:^ of|budget is) ([\d.]+) KB/.exec(m[3]!)?.[1];
    return [{ name: m[1] ?? 'All pages', value: Number(m[2]), limit: Number(limit ?? most) }];
  });
  return asGauge({ id: 'weight', unit: 'KB' }, rows, { ...(rows.length ? { at: at! } : { limit: most }), ...(said && !rows.length ? { note: 'There was nothing to weigh' } : {}) });
}

const TIMED = /^speed \((.+?)\): first screen (.+?), usable (.+?)(?:, a tap answered (.+?))? \(a slow phone on slow 4G\)/;
export function speedGauge(said: string | undefined, at: number | undefined, baseline: string | null, machine = MACHINE()): Gauge {
  const kept = object(baseline);
  const base = !kept.machine || kept.machine === machine ? object(JSON.stringify(kept.pages ?? {})) as Record<string, { usableMs?: number } | undefined> : {};
  const rows = (said ?? '').split(/\r?\n/).flatMap((line) => {
    const m = TIMED.exec(line);
    const value = m ? ms(m[3]!) : undefined;
    if (!m || value === undefined) return [];
    const was = base[m[1]!]?.usableMs;
    return [{ name: m[1]!, value, next: limitOf(value, 'usableMs'), ...(typeof was === 'number' ? { was, limit: limitOf(was, 'usableMs') } : {}) }];
  });
  // the measure is worth taking again once a page moved further than two runs of the same page differ
  const moved = rows.some((r) => r.was === undefined || Math.abs(r.value - r.was) > 100);
  return asGauge({ id: 'speed', unit: 'ms' }, rows, { ...(rows.length ? { at: at! } : {}), ...(rows.length && moved ? { take: true as const } : {}), ...(said && !rows.length ? { note: 'There was nothing to time' } : {}) });
}

export function sizeGauge(m: Moment, names: Names): Gauge {
  const base = object(m.files.get(BASELINE)) as { sizeMeasure?: string; sizes?: Record<string, number> };
  const size = { maxLines: 400, allowance: 5, ...m.config.size } as { maxLines: number; maxWorkLines?: number; include?: string[] };
  const count = measureOf(base), limit = mostOf(size, count);
  const code = new Map([...m.files].filter(([f]) => isApp(f) && (!size.include || matchesAny(f, size.include))));
  const rows = Object.entries(oversize(code, 0, byKind(count, isApp))).sort(([, a], [, b]) => b - a).slice(0, 5).map(([f, value]) => ({ name: nameOf(f, names), value, limit }));
  return asGauge({ id: 'size', unit: 'lines' }, rows, { limit });
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const LAYER = /^(.+?): (.+?)(?: imports | -> )(.+)$/;
type Items = NonNullable<OldOnes['items']>;
/** The four kinds of exceptions that a project accepted when a rule came. `undefined`: nobody counted them. */
const OLD: Record<OldOnes['id'], (base: Loose, unused: Loose | null, names: Names) => Items | undefined> = {
  layers: ({ boundaries: b }, _u, names) => (b === undefined ? undefined : list(b).map((id) => { const m = LAYER.exec(id); return { id, say: m ? m[1]! : id, where: m ? [m[2]!, m[3]!.split(' -> ').at(-1)!].map((f) => nameOf(f, names)) : [] }; })),
  sizes: ({ sizes: s }, _u, names) => (s && typeof s === 'object' ? Object.entries(s as Record<string, number>).sort(([, a], [, b]) => b - a).map(([f, n]) => ({ id: f, say: nameOf(f, names), where: [`${n} lines`] })) : undefined),
  copies: ({ copies: c }, _u, names) => (c === undefined ? undefined : list(c).map((id) => { const two = id.split(/ [=~] /).map((x) => x.split(':')); return { id, say: unique(two.map((x) => x.at(-1)!)).join(' and '), where: unique(two.map((x) => nameOf(x[0]!, names))) }; })),
  unused: (_b, unused, names) => (unused ? list(unused.unused).map((id) => { const [kind, file = '', what] = id.split(': '); return { id, say: what ?? nameOf(file, names), where: [what && kind !== 'dependencies' ? nameOf(file, names) : kind === 'dependencies' ? 'A package' : 'A whole file'] }; }) : undefined),
};

/** How many there were at up to eight moments the list changed, oldest first. */
async function past(project: string, file: string, main: string): Promise<Loose[]> {
  const commits = (await git(project, ['log', '-n', '40', '--format=%H', main, '--', file]).catch(() => '')).split('\n').filter(Boolean).reverse();
  const some = commits.length <= 8 ? commits : commits.filter((_, i) => i % Math.ceil(commits.length / 8) === 0 || i === commits.length - 1);
  return Promise.all(some.map((c) => git(project, ['show', `${c}:${file}`]).then(object, () => ({}))));
}
export async function oldOnes(project: string, base: Loose, unused: Loose | null, names: Names, main: string): Promise<OldOnes[]> {
  const [bases, lists] = await Promise.all([past(project, BASELINE, main), past(project, UNUSED, main)]);
  return (Object.keys(OLD) as OldOnes['id'][]).map((id) => {
    const items = OLD[id](base, unused, names);
    const was = (id === 'unused' ? lists.map((l) => OLD[id]({}, l, names)) : bases.map((b) => OLD[id](b, null, names))).flatMap((x) => (x ? [x.length] : []));
    return { id, ...(items ? { items } : {}), was };
  });
}

export async function allowing(project: string, kept: Kept): Promise<Omit<Allowing, 'loose' | 'measuring'>> {
  const nothing = { on: false, listed: false, sources: [], gauges: [], old: [], parts: [] };
  if (!existsSync(join(project, CONFIG))) return nothing;
  const main = await mainOf(project);
  const [m, names, why] = await Promise.all([momentOf(project, `${main}^{tree}`), namesIn(project), blocked(project)]);
  const unused = m.files.get(UNUSED);
  const parts = new Map<string, { path: string; name: string; files: number; own: boolean }>();
  const named = new Set(flatNames(names as Loose).map(([k]) => k));
  for (const f of m.files.keys()) {
    if (!isApp(f)) continue;
    const a = areaOf(f, names);
    if (!a.path) continue;
    const one = parts.get(a.path) ?? { ...a, files: 0, own: named.has(a.path) };
    parts.set(a.path, { ...one, files: one.files + 1 });
  }
  const { performance } = m.config;
  const head = (await git(project, ['rev-parse', main]).catch(() => '')).trim();
  // a new limit or name leaves the app itself as it was measured
  const since = !kept.code || kept.code === head ? [] : await git(project, ['diff', '--name-only', '-z', kept.code, head]).then((s) => s.split('\0').filter(Boolean), () => ['?']);
  const stale = since.some((f) => f !== CONFIG && !FOLLOWS.test(f));
  const fresh = (g: Gauge): Gauge => (g.value !== undefined && stale ? { ...g, stale: true } : g);
  const old = await oldOnes(project, object(m.files.get(BASELINE)), unused === undefined ? null : object(unused), names, main);
  const now = unusedNow(kept.unused, old.find((o) => o.id === 'unused')?.items?.length);
  return {
    on: true, listed: m.config.security?.egress !== undefined, sources: sourcesOf(m, names, kept.yes),
    gauges: [
      // switched off by the project: there is no limit then
      ...(performance === null ? [] : [weightGauge(kept.weight, kept.at, performance?.maxKb ?? 250), speedGauge(kept.speed, kept.at, read(join(project, SPEED)))].map(fresh)),
      sizeGauge(m, names),
    ],
    old: old.map((o) => (o.id === 'unused' && now !== undefined && !stale ? { ...o, now } : o)),
    parts: [...parts.values()].sort((a, b) => b.files - a.files), ...(why ? { why: why.replace('rules', 'nothing here').replace('can’t be', 'can be') } : {}),
  };
}

/** How much unused code Cairvio counts today, when that is fewer than were accepted: only then there is a lower limit to take. */
export function unusedNow(said: string | undefined, known: number | undefined): number | undefined {
  const n = /^unused: nothing new \((\d+) known/m.exec(said ?? '')?.[1];
  return n !== undefined && known !== undefined && Number(n) < known ? Number(n) : undefined;
}

/** One file of the project, written and committed alone. When git doesn't take it, it is as it was. */
async function saveOne(project: string, file: string, before: string | null, text: string, message: string) {
  const path = join(project, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.next`, text);
  renameSync(`${path}.next`, path);
  await commitOne(project, file, before, message);
}
async function commitOne(project: string, file: string, before: string | null, message: string) {
  const path = join(project, file);
  let added = false;
  try {
    if (!(await git(project, ['ls-files', '--', file])).trim()) { await git(project, ['add', '--', file]); added = true; }
    await git(project, ['commit', '-m', message, '--', file]);
  } catch (e) {
    if (added) await git(project, ['rm', '--cached', '-q', '--ignore-unmatch', '--', file]).catch(() => undefined);
    if (before === null) rmSync(path, { force: true }); else writeFileSync(path, before);
    const said = String((e as { stderr?: string }).stderr || (e as Error).message).trim().split('\n').at(-1);
    throw Error(`Git didn’t take it, so nothing changed: ${said}`);
  }
}
/** Someone else's unsaved edit would go into the same commit, so the file has to be as git knows it. */
async function ready(project: string, file: string) {
  const why = await blocked(project);
  if (why) throw Error(why.replace('rules', 'nothing here').replace('can’t be', 'can be'));
  if ((await git(project, ['status', '--porcelain', '--', file])).trim()) throw Error(`${file} has changes that aren’t saved in git yet. Save those first.`);
}

/** Keeps the ends of the lines and the mark at the start the way the file had them. */
const like = (before: string | null, text: string) => `${before?.startsWith('\uFEFF') ? '\uFEFF' : ''}${before?.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text}`;
const plain = (text: string) => text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');

/** What the project file becomes when these services are allowed. */
function withHosts(before: string, hosts: string[]): string {
  const config = JSON.parse(plain(before)) as Loose & { security?: { egress?: string[] } };
  const egress = Array.isArray(config.security?.egress) ? config.security.egress : [];
  const fresh = hosts.filter((h) => !allowed(h, egress));
  return fresh.length ? like(before, rewriteJson(plain(before), { ...config, security: { ...config.security, egress: [...egress, ...fresh] } })) : before;
}
/** The lines that differ, without the same ones around them. */
export function changedLines(before: string, after: string): { gone: string[]; came: string[] } {
  const a = plain(before).split('\n'), b = plain(after).split('\n');
  let from = 0, end = 0;
  while (from < Math.min(a.length, b.length) && a[from] === b[from]) from++;
  while (end < Math.min(a.length, b.length) - from && a.at(-1 - end) === b.at(-1 - end)) end++;
  return { gone: a.slice(from, a.length - end), came: b.slice(from, b.length - end) };
}

/** The services a press is about: of one source, or everything that still waits and isn't forbidden. */
function hostsFor(view: Pick<Allowing, 'sources' | 'listed'>, source: string | null, yes: string[]): string[] {
  const picked = view.sources.filter((s) => (source === null ? s.can.includes('allow') : s.id === source && s.can.includes('allow')));
  if (!picked.length) throw Error('This isn’t waiting for your yes anymore. Open the page again.');
  // the first list also takes what the person said yes to before there was one
  return unique([...picked.flatMap((s) => s.hosts.filter((h) => !h.ok).map((h) => h.host)), ...(view.listed ? [] : yes)]);
}

export async function planAllow(project: string, source: string | null, kept: Kept): Promise<AllowPlan & { text: string; before: string; hosts: string[] }> {
  const before = read(join(project, CONFIG));
  if (before === null) throw Error('This project doesn’t use Cairvio yet.');
  const main = await mainOf(project);
  const m = await momentOf(project, `${main}^{tree}`), names = await namesIn(project);
  const listed = m.config.security?.egress !== undefined;
  const hosts = hostsFor({ listed, sources: sourcesOf(m, names, kept.yes) }, source, kept.yes ?? []);
  let text: string;
  try { text = withHosts(before, hosts); } catch { throw Error('cairvio.json has a mistake in it, so nothing can be added to it.'); }
  const now = object(text) as { security?: { egress?: string[] } };
  return { file: CONFIG, ...changedLines(before, text), stamp: stampOf(`${before}\0${text}`), left: [...m.hosts.keys()].filter((h) => !allowed(h, now.security?.egress ?? [])).length, text, before, hosts };
}
/** Writes exactly what was shown: when the file, or what is added to it, moved since, it is refused. */
export async function doAllow(project: string, source: string | null, stamp: string, kept: Kept): Promise<void> {
  const plan = await planAllow(project, source, kept);
  if (plan.stamp !== stamp) throw Error('Something changed meanwhile. Look at it again first.');
  if (plan.text === plan.before) return;
  await ready(project, CONFIG);
  await saveOne(project, CONFIG, plan.before, plan.text, `Allow: ${plan.hosts.slice(0, 3).join(', ')}${plan.hosts.length > 3 ? ` and ${plan.hosts.length - 3} more` : ''}`);
}

/** A part gets another name, for everything that is said about it from now on. */
export async function renamePart(project: string, path: string, name: string): Promise<void> {
  const said = name.trim().replace(/\s+/g, ' ');
  const problem = nameProblem(said);
  if (problem) throw Error(problem.startsWith('has a') ? 'Leave out brackets and commas.' : problem === 'is empty' ? 'Give it a name first.' : 'Use four words or less.');
  const { parts } = await allowing(project, {});
  const part = parts.find((p) => p.path === path);
  if (!part) throw Error('This part isn’t there anymore. Open the page again.');
  if (part.own && part.name === said) return;
  // an older project keeps its names beside its workflow
  const file = existsSync(join(project, NAMES)) || !existsSync(join(project, 'workflow/names.json')) ? NAMES : 'workflow/names.json';
  await ready(project, file);
  const before = read(join(project, file));
  const flat = before === null ? [] : flatNames(JSON.parse(plain(before)) as Loose);
  const next = Object.fromEntries([...flat.filter(([k]) => k !== path && k !== `${path}/`), [path, said]]) as Record<string, string>;
  const tops = new Set((await git(project, ['ls-tree', '--name-only', '-z', 'HEAD'])).split('\0'));
  const text = sortedNamesText(next, (k) => k.includes('/') || tops.has(k));
  const back = new Map(flatNames(JSON.parse(text) as Loose));
  if (back.size !== Object.keys(next).length || Object.entries(next).some(([k, v]) => back.get(k) !== v)) throw Error('The list of names has two names for one thing, so it can’t be changed here.');
  await saveOne(project, file, before, like(before, text), `Name: ${part.name} is now ${said}`);
}

/** Cairvio measures the folder as it stands, so that has to be main, without code that isn't saved in git yet. */
async function asMain(project: string) {
  const why = await blocked(project);
  if (why) throw Error(why.replace('rules can’t be saved', 'your app can’t be measured'));
  // an entry is two letters, a space and the path; the old name of a moved file stands alone and counts as well
  const changed = (await git(project, ['status', '--porcelain', '-z', '--untracked-files=all'])).split('\0').filter(Boolean);
  if (changed.some((e) => { const m = /^(..) (.+)$/s.exec(e), f = m ? m[2]! : e; return m?.[1] === '??' ? isApp(f) : f !== CONFIG && !FOLLOWS.test(f); })) throw Error('The project folder has changes that aren’t saved in git yet, so this wouldn’t measure your app as it is. Save those first.');
}
/** Measures main as it is now. It builds the app, so it can take minutes. */
export async function measure(project: string, ask: Asked): Promise<Kept> {
  await asMain(project);
  const at = Date.now();
  const code = (await git(project, ['rev-parse', await mainOf(project)])).trim();
  const weight = await ask(project, ['perfbudget'], 300).catch(() => '');
  const speed = await ask(project, ['speed', ...(WEIGHED.test(weight.split(/\r?\n/)[0]!) ? ['--no-build'] : [])], 300).catch(() => '');
  // without a list there is nothing to compare with, and asking would make one
  const unused = existsSync(join(project, UNUSED)) ? await ask(project, ['unused'], 180).catch(() => '') : '';
  if (!weight && !speed && !unused) throw Error('Cairvio couldn’t measure your app this time.');
  return { at, code, weight, speed, unused };
}
/** Today's times become the measure for every change after this. Cairvio takes them itself, and only in the main folder. */
export async function takeSpeed(project: string, ask: Asked): Promise<Kept> {
  await ready(project, SPEED);
  await asMain(project);
  const before = read(join(project, SPEED));
  const speed = await ask(project, ['speed', '--update'], 300);
  if (!TIMED.test(speed.split(/\r?\n/).find((l) => l.startsWith('speed (')) ?? '')) throw Error('Cairvio couldn’t time your app, so the limit stays as it was.');
  if (read(join(project, SPEED)) !== before) await commitOne(project, SPEED, before, 'Speed: today is the new limit');
  return { speed };
}
/** What isn't there anymore leaves the list, so it can't come back unseen. */
export async function takeUnused(project: string, ask: Asked): Promise<Kept> {
  await ready(project, UNUSED);
  await asMain(project);
  const before = read(join(project, UNUSED));
  const had = list(object(before).unused).length;
  const said = await ask(project, ['unused', '--update'], 180);
  const after = read(join(project, UNUSED));
  if (after === before) throw Error('Cairvio couldn’t count it, so the list stays as it was.');
  const now = list(object(after).unused).length;
  if (now > had && before !== null) { writeFileSync(join(project, UNUSED), before); throw Error('There is more unused code now than before, so the list stays as it was.'); }
  await commitOne(project, UNUSED, before, `Unused code: ${had} to ${now}`);
  return { unused: said };
}
