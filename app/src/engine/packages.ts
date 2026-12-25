import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bump, judge, runtimeNode } from '../../../payload/workflow/tools/lib/updates.mjs';
import type { Update } from '../shared/types';
import { git, mainOf } from './changes';
import { needsOf, newer } from './linked';

/**
 * Which packages of a project have a newer version, read from its main branch and asked at npm, and for the packages of the person's
 * own at GitHub. It only looks. Cairvio's own rules say what is small and what needs a look (updates.mjs); a press starts a session.
 */

const REGISTRY = 'https://registry.npmjs.org';
/** A version that was taken over by someone is mostly found within days, so a fresh one waits, unless it closes a hole. */
const REST = 7 * 24 * 60 * 60_000;
const AGAIN = 6 * 60 * 60_000;
/** An answer with something missing is asked for again sooner. */
const SOON = 10 * 60_000;
const AT_ONCE = 6;
const NAME = /^(?:@[\w.-]+\/)?[\w.-]+$/;
const STABLE = /^\d+\.\d+\.\d+$/;
const WORST = ['critical', 'high', 'moderate', 'low'] as const;
type Severity = (typeof WORST)[number];

type Loose = Record<string, unknown>;
type Aside = { kind: string; weight: number };
const object = (v: unknown): Loose => (v && typeof v === 'object' && !Array.isArray(v) ? v as Loose : {});
const parse = (text: string): Loose => { try { return object(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { return {}; } };

/** How the outside world is asked. Tests give their own. */
export interface World { ask(path: string, body?: unknown, short?: boolean): Promise<unknown>; tags(folder: string, repo: string): Promise<string[]>; now(): number }
export const world: World = {
  async ask(path, body, short) {
    const said = await fetch(`${REGISTRY}/${path}`, {
      signal: AbortSignal.timeout(45_000), headers: { ...(short ? { accept: 'application/vnd.npm.install-v1+json' } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
    if (said.status === 404) return {}; // npm doesn't have it, and that is an answer
    if (!said.ok) throw Error(`npm said ${said.status}`);
    return said.json();
  },
  // it never asks the person to sign in for this: without access the tags in the folder on this computer still count
  tags: async (folder, repo) => [...(await git(folder, ['ls-remote', '--tags', '--refs', `https://github.com/${repo}.git`], { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' })).matchAll(/refs\/tags\/(\S+)/g)].map((m) => m[1]!),
  now: Date.now,
};

async function each<A, B>(all: A[], run: (one: A) => Promise<B>): Promise<(B | null)[]> {
  const out: (B | null)[] = new Array<B | null>(all.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, all.length) }, async () => {
    while (next < all.length) { const i = next++; out[i] = await run(all[i]!).catch(() => null); }
  }));
  return out;
}

/** `loose`: only the range is known, not the version that is used, so nothing can be said about holes in it or steps inside that range. */
interface Direct { at: string; loose: boolean }
interface Read { direct: Map<string, Direct>; /** Every other version in the list of exact versions, by name. */ inside: Map<string, Set<string>>; hold: Record<string, string>; node: ReturnType<typeof runtimeNode>; mark: string }

/** Names that npm.js doesn't know, because the project fetches them somewhere else, are never sent there. */
const elsewhere = (npmrc: string, yarnrc: string, bunfig: string, locks: string) => {
  const other = [...npmrc.matchAll(/^\s*(?:(@[\w.-]+):)?registry\s*=\s*["']?(\S+?)["']?\s*$/gm)].filter((m) => !/^https?:\/\/registry\.npmjs\.org\/?$/.test(m[2]!));
  const scopes = new Set(other.map((m) => m[1]));
  // Yarn has more ways to say it, so there any other address keeps everything at home
  const yarn = [...yarnrc.matchAll(/(?:npmRegistryServer:|registry["']?)\s*["']?(https?:\/\/[^\s"']+)/g)].some((m) => !/^https?:\/\/registry\.(?:npmjs\.org|yarnpkg\.com)\/?$/.test(m[1]!));
  // Bun's settings can name an address in many ways, and a list of exact versions says where each package came from
  const outside = (all: IterableIterator<RegExpExecArray>) => [...all].some((m) => !/^registry\.(?:npmjs\.org|yarnpkg\.com)$/.test(m[1]!));
  const home = yarn || outside(bunfig.matchAll(/https?:\/\/(?:[^\s"'/@]*@)?([^\s"'/]+)/g)) || outside(locks.matchAll(/https?:\/\/([^\s"'/]+)\/[^\s"')]*(?:\/-\/|\.tgz)/g));
  return (name: string) => home || scopes.has(undefined) || scopes.has(name.split('/')[0]);
};

interface Locked { name: string; version?: string | undefined; resolved?: string | undefined; link?: boolean; top: boolean }
/** What npm's list of exact versions holds, in its old and its new form. */
function lockedIn(lock: Loose): Locked[] {
  const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
  if (lock.packages) return Object.entries(object(lock.packages)).flatMap(([path, v]) => {
    const one = object(v);
    return path.includes('node_modules/') ? [{ name: path.split('node_modules/').at(-1)!, version: text(one.version), resolved: text(one.resolved), link: one.link === true, top: path.lastIndexOf('node_modules/') === 0 }] : [];
  });
  const walk = (all: Loose, top: boolean): Locked[] => Object.entries(all).flatMap(([name, v]) => { const one = object(v); return [{ name, version: text(one.version), resolved: text(one.resolved), top }, ...walk(object(one.dependencies), false)]; });
  return walk(object(lock.dependencies), true);
}

async function readProject(project: string): Promise<Read | null> {
  const main = await mainOf(project);
  const show = (file: string) => git(project, ['show', `${main}:${file}`]).catch(() => '');
  const here = (file: string) => readFile(file, 'utf8').catch(() => '');
  const env = (name: string) => Object.entries(process.env).find(([k]) => k.toLowerCase() === name)?.[1];
  const [text, lockText, settings, toolVersions, dockerfile, nvmrc] = await Promise.all(['package.json', 'package-lock.json', 'cairvio.json', '.tool-versions', 'Dockerfile', '.nvmrc'].map(show)) as [string, string, string, string, string, string];
  if (!text) return null;
  // a file with a key in it is often kept out of git, so the ones in the folder count too
  const npmrc = await Promise.all([show('.npmrc'), here(join(project, '.npmrc')), here(env('npm_config_userconfig') ?? join(homedir(), '.npmrc'))]);
  const yarnrc = await Promise.all([show('.yarnrc.yml'), show('.yarnrc'), ...['.yarnrc.yml', '.yarnrc'].flatMap((f) => [here(join(project, f)), here(join(homedir(), f))])]);
  const bunfig = await Promise.all([show('bunfig.toml'), here(join(project, 'bunfig.toml')), here(join(homedir(), '.bunfig.toml'))]);
  const locks = await Promise.all(['yarn.lock', 'pnpm-lock.yaml', 'bun.lock'].map(show));
  const away = elsewhere([...npmrc, env('npm_config_registry') ? `registry=${env('npm_config_registry')}` : ''].join('\n'), yarnrc.join('\n'), bunfig.join('\n'), locks.join('\n'));
  const pkg = parse(text), locked = lockedIn(parse(lockText)), top = new Map(locked.filter((l) => l.top).map((l) => [l.name, l]));
  // packages of this very repo, that it uses by their names
  // git on a Mac doesn't know \s, and a name that isn't found here is asked for at npm
  const own = new Set([...(await git(project, ['grep', '-h', '-E', '^[[:space:]]*"name"[[:space:]]*:', main, '--', ':(glob)**/package.json']).catch(() => '')).matchAll(/"name"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!));
  const direct = new Map<string, Direct>(), inside = new Map<string, Set<string>>();
  for (const [name, range] of Object.entries({ ...object(pkg.devDependencies), ...object(pkg.optionalDependencies), ...object(pkg.dependencies) })) {
    // a folder, a repo or a workspace isn't npm's
    if (typeof range !== 'string' || !NAME.test(name) || own.has(name) || away(name) || !/^[\^~>=\sv]*\d[\w.+-]*$/.test(range)) continue;
    const lock = top.get(name);
    if (locked.length ? !lock || lock.link || (lock.resolved && !lock.resolved.startsWith(REGISTRY)) : false) continue;
    const at = lock?.version ?? /\d+\.\d+\.\d+\S*/.exec(range)?.[0];
    if (at && /^\d+\.\d+\.\d+/.test(at)) direct.set(name, { at, loose: !lock?.version && !/^[=v\s]*\d/.test(range) });
  }
  for (const { name, version, resolved, link, top: first } of locked) {
    if (link || !version || (first && direct.has(name)) || own.has(name) || !NAME.test(name) || away(name) || !resolved?.startsWith(REGISTRY)) continue;
    inside.set(name, (inside.get(name) ?? new Set()).add(version));
  }
  return {
    direct, inside, hold: object(object(parse(settings).updates).hold) as Record<string, string>, node: runtimeNode({ pkg, toolVersions, dockerfile, nvmrc }),
    mark: createHash('sha256').update([text, lockText, settings, toolVersions, dockerfile, nvmrc].join('\0')).digest('hex'),
  };
}

interface Hole { severity: Severity; id: number; url?: string }
/** The known holes in these versions, the worst one of each package. npm gives back only what is about the versions it was asked for. */
async function holesIn(ask: World['ask'], versions: Map<string, Iterable<string>>): Promise<Map<string, Hole>> {
  const out = new Map<string, Hole>();
  if (!versions.size) return out;
  const said = object(await ask('-/npm/v1/security/advisories/bulk', Object.fromEntries([...versions].map(([n, v]) => [n, [...v]]))));
  for (const [name, list] of Object.entries(said)) {
    const all = (Array.isArray(list) ? list : []).map(object).map((a): Hole => ({ severity: WORST.find((s) => s === a.severity) ?? 'low', id: Number(a.id) || 0, ...(typeof a.url === 'string' && /^https:\/\/github\.com\/advisories\//.test(a.url) ? { url: a.url } : {}) }));
    all.sort((a, b) => WORST.indexOf(a.severity) - WORST.indexOf(b.severity));
    if (all[0]) out.set(name, { ...all[0], id: Math.max(...all.map((a) => a.id)) });
  }
  return out;
}

const licenceOf = (v: unknown): string => { const l = object(v).license; return typeof l === 'string' ? l : String(object(l).type ?? ''); };

type Way = 'small' | 'big';
/** The newest small step and the newest big one, of the versions npm itself calls ready. `fresh`: also the ones of the last days. */
function steps(name: string, { at, loose }: Direct, doc: Loose, p: Read, now: number, fresh: boolean): Partial<Record<Way, string>> {
  const versions = object(doc.versions), time = object(doc.time), latest = String(object(doc['dist-tags']).latest ?? ''), from = base(at);
  const good = Object.keys(versions).filter((v) => STABLE.test(v) && after(v, at) && !newer(v, latest) && !object(versions[v]).deprecated
    && (fresh || now - Date.parse(String(time[v] ?? '')) >= REST) && judge({ name, from, to: v }, { hold: p.hold, node: p.node }).verdict !== 'hold');
  const best = (list: string[]) => list.reduce<string | undefined>((b, v) => (!b || newer(v, b) ? v : b), undefined);
  const small = loose ? undefined : best(good.filter((v) => bump(from, v) !== 'major')), big = best(good.filter((v) => bump(from, v) === 'major'));
  return { ...(small ? { small } : {}), ...(big ? { big } : {}) };
}

/** Packages of the person's own: they come from a repo of the same owner, at one of its versions. */
async function ownOnes(project: string, w: World, known: Record<string, string>): Promise<Update[]> {
  const owner = /github\.com[:/]([\w.-]+)\//.exec(await git(project, ['remote', 'get-url', 'origin']).catch(() => ''))?.[1];
  const needs = owner ? (await needsOf(project, owner)).filter((n) => n.at && NAME.test(n.name)) : [];
  return (await each(needs, async ({ name, repo, at }) => {
    const tags = await w.tags(project, repo).catch(() => []);
    const to = [...tags, ...(known[repo] ? [known[repo]] : [])].reduce((b, t) => (newer(t, b) ? t : b), at!);
    return to === at ? null : { name, from: at!, to, kind: 'own' as const, page: `https://github.com/${repo}/compare/${at}...${to}` };
  })).filter((u) => u !== null);
}

/** `known`: a newer version of a repo of the person that is on this computer, for when GitHub can't be asked. `whole`: everything that was asked for came. */
async function look(project: string, known: Record<string, string>, w: World, p: Read | null): Promise<{ found: Update[]; whole: boolean }> {
  const own = await ownOnes(project, w, known);
  if (!p) return { found: own, whole: true };
  let whole = true;
  const holesOf = (versions: Map<string, Iterable<string>>) => holesIn(w.ask, versions).catch(() => { whole = false; return null; });
  const names = [...p.direct.keys()];
  const [open, within, shorts] = await Promise.all([
    holesOf(new Map([...p.direct].filter(([, d]) => !d.loose).map(([n, d]) => [n, [d.at]]))), holesOf(p.inside), each(names, (n) => w.ask(n.replace('/', '%2f'), undefined, true)),
  ]);
  const holes = open ?? new Map<string, Hole>();
  // the long answer, with the days and the licences, is megabytes for some, so only for what moved
  const moved = names.filter((n, i) => Object.keys(object(object(shorts[i]).versions)).some((v) => STABLE.test(v) && after(v, p.direct.get(n)!.at)));
  const docs = new Map<string, Loose>();
  const long = await each(moved, async (n) => { docs.set(n, object(await w.ask(n.replace('/', '%2f')))); return true; });
  if ([...shorts, ...long].some((d) => !d)) whole = false;
  const pick = (fresh: boolean) => new Map([...docs].map(([n, doc]) => [n, steps(n, p.direct.get(n)!, doc, p, w.now(), fresh)]));
  const rested = pick(false), fresh = pick(true), closes = new Map<string, Way>();
  // the smallest step that closes a hole is enough, and only that one may be days old
  for (const [way, from] of [['small', rested], ['small', fresh], ['big', rested], ['big', fresh]] as const) {
    const tries = new Map([...holes.keys()].flatMap((n) => { const to = from.get(n)?.[way]; return to && !closes.has(n) ? [[n, [to]] as const] : []; }));
    const still = await holesOf(tries);
    for (const [n, [to]] of tries) if (still && !still.has(n)) { closes.set(n, way); rested.set(n, { ...rested.get(n), [way]: to! }); }
  }
  const found = [...rested].flatMap(([name, ways]): Update[] => {
    const from = p.direct.get(name)!.at, versions = object(docs.get(name)!.versions), was = licenceOf(versions[from]) || licenceOf(versions[base(from)]);
    const offers = (['small', 'big'] as const).flatMap((way): Update[] => {
      const to = ways[way];
      if (!to) return [];
      const is = licenceOf(versions[to]), take = judge({ name, from: base(from), to }).verdict === 'take' && is === was, hole = closes.get(name) === way ? holes.get(name) : undefined;
      return [{ name, from, to, kind: take ? 'small' : 'big', page: `https://www.npmjs.com/package/${name}/v/${to}`, ...(is === was ? {} : { licence: [was || 'none', is || 'none'] }), ...(hole ? { closes: hole.severity, mark: hole.id } : {}) }];
    });
    // two steps that both need a look are one question: about the one that closes a hole, or else the newest
    const looks = offers.filter((u) => u.kind === 'big'), one = looks.find((u) => u.closes) ?? looks.at(-1);
    return offers.filter((u) => u.kind === 'small' || u === one);
  });
  const deep = [...within ?? []].map(([name, h]): Update => ({ name, from: [...p.inside.get(name)!].join(', '), to: '', kind: 'inside', closes: h.severity, mark: h.id, ...(h.url ? { page: h.url } : {}) }));
  const rank = (u: Update) => (u.closes ? WORST.indexOf(u.closes) : 9);
  return { found: [...own, ...[...deep, ...found].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))], whole };
}
export const updatesOf = async (project: string, known: Record<string, string> = {}, w = world) => (await look(project, known, w, await readProject(project))).found;
/** "2.0.0-beta.3" is measured as 2.0.0, and 2.0.0 itself comes after it. */
const base = (v: string) => /^\d+\.\d+\.\d+/.exec(v)![0];
const after = (v: string, at: string) => newer(v, base(at)) || (v === base(at) && at.startsWith(`${v}-`));

/** One answer per state of the project, for some hours. */
export class Packages {
  private readonly kept = new Map<string, { mark: string; until: number; found: Promise<Update[]> }>();
  constructor(private readonly known: (project: string) => Promise<Record<string, string>>, private readonly w: World = world) {}
  async of(project: string): Promise<Update[]> {
    const read = await readProject(project), mark = read?.mark ?? '', last = this.kept.get(project);
    if (last?.mark === mark && this.w.now() < last.until) return last.found;
    const one = { mark, until: this.w.now() + AGAIN, found: this.known(project).catch(() => ({})).then((known) => look(project, known, this.w, read)).then(({ found, whole }) => { if (!whole) one.until = this.w.now() + SOON; return found; }) };
    this.kept.set(project, one);
    one.found.catch(() => { if (this.kept.get(project) === one) this.kept.delete(project); });
    return one.found;
  }
}

/** What was put aside stays away until there is something newer, or until it turns out to close a hole. */
export const ASIDE = 'package ';
export const asideOf = (u: Update): Aside => {
  const [a = 0, b = 0, c = 0] = u.to.replace(/^v/, '').split('.').map(Number);
  return { kind: u.closes ? `hole ${u.mark ?? ''}` : 'new', weight: a * 1e10 + b * 1e5 + c };
};
export const asideName = (u: Update) => `${ASIDE}${u.kind === 'big' || u.kind === 'inside' ? `${u.kind} ` : ''}${u.name}`;
export const isNews = (u: Update, then: Aside | undefined) => { const now = asideOf(u); return !then || now.weight > then.weight || (now.kind !== 'new' && then.kind !== now.kind); };

/** Said by the buttons. The names of the packages stand in a file, because others chose them. */
const AFTER = 'Use the package manager of this project, so the list of exact versions moves along. Run all tests, and see that my app still opens.';
export const TAKE = {
  small: `/work Bring the packages in the list to the versions it names. One without a version in the list comes in through another package: move only that one, as little as closes its security hole. ${AFTER} Also check the licence of every package that is new here. When one breaks something, leave that one out and tell me which and why.`,
  own: `/work Bring the packages of my own in the list to the versions it names. Look first at what changed in each since the version we use, and what my app has to change for it. ${AFTER} Tell me what is different in my app.`,
  big: `/work Move my app to a big new version of one package, together with what has to move along with it. Read first, on the page of whoever makes it, what changes in that version. Then make a plan: what I gain, what changes in my app and what could break. When its licence changed, tell me first whether my app may still use it. ${AFTER}`,
};

/** What a press starts. Only what stands in the list now, and only what goes together. */
export function begunWith(all: Update[], names: string[], kind: Update['kind']): { words: string; title: string; about: unknown; took: Update[] } {
  const group = kind === 'inside' ? 'small' : kind;
  const took = all.filter((u) => (u.kind === 'inside' ? 'small' : u.kind) === group && names.includes(u.name));
  if (!took.length || (group === 'big' && took.length > 1)) throw Error('This is not up to date anymore. Open “What’s next” again.');
  const one = took.length === 1 ? took[0]! : null;
  return {
    words: TAKE[group], took, title: (one ? (one.to ? `Update ${one.name} to ${one.to}` : `Close the hole in ${one.name}`) : `Update ${took.length} packages`).slice(0, 80),
    about: { packages: took.map(({ name, from, to, closes, licence, page }) => ({ name, from, ...(to ? { to } : { comesInThroughAnother: true }), ...(closes ? { closesSecurityHole: closes } : {}), ...(licence ? { licenceChanges: licence } : {}), ...(page ? { page } : {}) })) },
  };
}

/** For practice. */
export const practicePackages = (): Update[] => [
  { name: 'route-engine', from: 'v0.8.1', to: 'v0.9.0', kind: 'own', page: 'https://github.com/' },
  { name: 'tiny-server', from: '2.4.1', to: '2.4.6', kind: 'small', closes: 'high' },
  { name: 'map-view', from: '6.13.0', to: '6.15.2', kind: 'small' },
  { name: 'react', from: '19.3.1', to: '19.3.4', kind: 'small' },
  { name: 'vite', from: '8.3.5', to: '9.0.2', kind: 'big' },
  { name: 'chart-kit', from: '3.1.0', to: '4.0.0', kind: 'big', licence: ['MIT', 'BUSL-1.1'] },
];
