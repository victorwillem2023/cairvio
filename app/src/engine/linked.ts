import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Linked } from '../shared/types';
import { git } from './changes';

/** A repo of the same owner that a project is built on. `at`: the version it asks for; `key`: what the project's own Cairvio calls it. */
interface Need { name: string; repo: string; at?: string; key?: string }

const PLAIN = /^[\w.-]+$/;
const repoIn = (url: string) => /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())?.slice(1).join('/') ?? null;
const remoteOf = (folder: string) => git(folder, ['remote', 'get-url', 'origin']).then(repoIn, () => null);
const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();

/** What a project is built on: the repos its Cairvio names (project.repos), its packages that come straight from a repo of the same owner, and the parts its README lists in a table. */
export async function needsOf(folder: string, owner: string): Promise<Need[]> {
  const found = new Map<string, Need>();
  const mine = (repo: string) => repo.toLowerCase().startsWith(`${owner.toLowerCase()}/`);
  const read = (file: string) => readFile(join(folder, file), 'utf8').catch(() => '');
  const [pkg, readme, own] = await Promise.all([read('package.json'), read('README.md'), read('cairvio.json')]);
  try {
    const { dependencies = {}, devDependencies = {} } = JSON.parse(pkg) as Record<string, Record<string, string>>;
    for (const [name, from] of Object.entries({ ...devDependencies, ...dependencies })) {
      const m = /^(?:github:|git\+https:\/\/github\.com\/|git\+ssh:\/\/git@github\.com\/|https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?(?:#(.+))?$/.exec(from);
      if (m && mine(m[1]!)) found.set(m[1]!.toLowerCase(), { name, repo: m[1]!, ...(m[2] && PLAIN.test(m[2]) ? { at: m[2] } : {}) });
    }
  } catch { /* no packages */ }
  for (const [, repo] of readme.matchAll(/^\|\s*\[[^\]]+\]\(https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?\)/gm)) {
    if (mine(repo!) && !found.has(repo!.toLowerCase())) found.set(repo!.toLowerCase(), { name: repo!.split('/')[1]!, repo: repo! });
  }
  try {
    const { project } = JSON.parse(own) as { project?: { repos?: Record<string, { repo?: unknown; path?: unknown } | string> } };
    for (const [key, it] of Object.entries(project?.repos ?? {})) {
      const { repo: said, path } = typeof it === 'string' ? { repo: undefined, path: it } : it ?? {};
      // Cairvio takes a folder alone too, and then the folder says which repo it is
      const repo = typeof said === 'string' ? (/^[\w.-]+\/[\w.-]+$/.test(said) ? said : null) : typeof path === 'string' && existsSync(join(folder, path, '.git')) ? await remoteOf(join(folder, path)) : null;
      if (!repo || !mine(repo) || !PLAIN.test(key)) continue;
      found.set(repo.toLowerCase(), { ...(found.get(repo.toLowerCase()) ?? { name: repo.split('/')[1]!, repo }), key });
    }
  } catch { /* no Cairvio, or settings that can't be read */ }
  return [...found.values()];
}

const numbers = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
/** Whether version `a` came after `b`. Anything that isn't a plain version is never newer. */
export function newer(a: string | undefined, b: string | undefined): boolean {
  const [x, y] = [numbers(a ?? ''), numbers(b ?? '')];
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i]! > y[i]!;
}

interface Known { path: string; repo: string; needs: Need[] }
/** The projects in the window with what each is built on, and which of them stand on top of one of them. */
async function graphOf(known: string[]) {
  const all = (await Promise.all([...new Set(known)].map(async (path) => { const repo = await remoteOf(path); return repo ? [{ path, repo, needs: await needsOf(path, repo.split('/')[0]!) }] : []; }))).flat();
  const uses = (a: Known, b: Known) => !same(a.repo, b.repo) && a.needs.some((n) => same(b.repo, n.repo));
  /** The ones on top of a project, found by going up from it. Two repos that name each other each stand on top. */
  const tops = (of: Known): Known[] => {
    const seen = new Set([of]), found: Known[] = [];
    for (const p of seen) {
      const above = all.filter((o) => uses(o, p) && !uses(p, o));
      if (!above.length && p !== of) found.push(p);
      for (const o of above) seen.add(o);
    }
    return found.sort((x, y) => all.indexOf(x) - all.indexOf(y));
  };
  return { all, tops };
}

/**
 * A project and the repos it is built on, the same list from whichever of them is open. `known`: the projects in the window; `under`:
 * the one on top the person came from, for a part that two apps use. A part of a part is in it too.
 * Everything is read on this computer, so a version that was never fetched here isn't known.
 */
export async function linkedRepos(project: string, known: string[], under?: string): Promise<Linked[]> {
  const { all, tops } = await graphOf([project, ...known]);
  const own = all.find((p) => p.path === project);
  if (!own) return [];
  const above = tops(own);
  const root = above.find((p) => p.path === under) ?? above[0] ?? own;
  const parts = new Map<string, Linked>();
  const add = async (needs: Need[], direct: boolean): Promise<void> => {
    for (const { at, key, ...n } of needs) {
      if (same(root.repo, n.repo) || parts.has(n.repo.toLowerCase())) continue;
      let path: string | undefined;
      for (const p of [project, ...known, join(dirname(root.path), n.repo.split('/')[1]!)]) if (existsSync(join(p, '.git')) && same(await remoteOf(p), n.repo)) { path = p; break; }
      // only what the one on top asks for itself has a version there
      const one: Linked = { ...n, ...(direct && at ? { at } : {}), ...(direct && key ? { key } : {}), ...(path ? { path } : {}) };
      parts.set(n.repo.toLowerCase(), one);
      if (!path || !one.at) continue;
      const tags = (await git(path, ['tag', '--list', '--sort=-v:refname', 'v[0-9]*', '[0-9]*']).catch(() => '')).split('\n').filter((t) => numbers(t));
      // git puts all names with a v before the ones without
      const latest = tags.reduce<string | undefined>((best, t) => (!best || newer(t, best) ? t : best), undefined);
      if (newer(latest, one.at)) one.latest = latest!;
    }
  };
  await add(root.needs, true);
  // the map grows while it is read, so the parts of these parts follow
  for (const p of parts.values()) if (p.path) await add((await needsOf(p.path, p.repo.split('/')[0]!)).filter((n) => !same(p.repo, n.repo)), false);
  // one that is only named in the README, and isn't here, is just a link
  const here = [...parts.values()].filter((p) => p.path || p.at);
  return here.length ? [{ name: root.repo.split('/')[1]!, repo: root.repo, path: root.path, root: true }, ...here] : [];
}

/** Which projects in the window are a part of another one there: the folder of each part, with the folder of the one on top. */
export async function groupsOf(known: string[]): Promise<Record<string, string>> {
  const { all, tops } = await graphOf(known);
  return Object.fromEntries(all.flatMap((p) => { const top = tops(p)[0]; return top ? [[p.path, top.path]] : []; }));
}
