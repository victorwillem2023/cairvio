import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Linked } from '../shared/types';
import { git } from './changes';

/** A repo of the same owner that a project is built on. `at`: the version it asks for. */
interface Need { name: string; repo: string; at?: string }

const PLAIN = /^[\w.-]+$/;
const repoIn = (url: string) => /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())?.slice(1).join('/') ?? null;
const remoteOf = (folder: string) => git(folder, ['remote', 'get-url', 'origin']).then(repoIn, () => null);
const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();

/** What a project is built on: its packages that come straight from a repo of the same owner, and the parts its README lists in a table. */
export async function needsOf(folder: string, owner: string): Promise<Need[]> {
  const found = new Map<string, Need>();
  const mine = (repo: string) => repo.toLowerCase().startsWith(`${owner.toLowerCase()}/`);
  const read = (file: string) => readFile(join(folder, file), 'utf8').catch(() => '');
  const [pkg, readme] = await Promise.all([read('package.json'), read('README.md')]);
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

/**
 * A project and the repos it is built on, the same list from whichever of them is open. `known`: the projects in the window.
 * Everything is read on this computer, so a version that was never fetched here isn't known.
 */
export async function linkedRepos(project: string, known: string[]): Promise<Linked[]> {
  const own = await remoteOf(project);
  if (!own) return [];
  const owner = own.split('/')[0]!;
  const mine = (await needsOf(project, owner)).filter((n) => !same(own, n.repo));
  let [root, rootRepo, needs] = [project, own, mine];
  // An engine shows the app it is for, also when it uses another engine itself. Two repos that name each other each stand on top.
  for (const other of known) {
    const repo = other === project ? null : await remoteOf(other);
    if (!repo || mine.some((n) => same(repo, n.repo))) continue;
    const theirs = await needsOf(other, repo.split('/')[0]!);
    if (theirs.some((n) => same(own, n.repo))) { [root, rootRepo, needs] = [other, repo, theirs.filter((n) => !same(repo, n.repo))]; break; }
  }
  if (!needs.length) return [];
  const parts = await Promise.all(needs.map(async (n): Promise<Linked> => {
    const places = [project, ...known, join(dirname(root), n.repo.split('/')[1]!)];
    let path: string | undefined;
    for (const p of places) if (existsSync(join(p, '.git')) && same(await remoteOf(p), n.repo)) { path = p; break; }
    if (!path) return n;
    const tags = (await git(path, ['tag', '--list', '--sort=-v:refname', 'v[0-9]*', '[0-9]*']).catch(() => '')).split('\n').filter((t) => numbers(t));
    // git puts all names with a v before the ones without
    const latest = tags.reduce<string | undefined>((best, t) => (!best || newer(t, best) ? t : best), undefined);
    return { ...n, path, ...(n.at && newer(latest, n.at) ? { latest: latest! } : {}) };
  }));
  // one that is only named in the README, and isn't here, is just a link
  return [{ name: rootRepo.split('/')[1]!, repo: rootRepo, path: root, root: true }, ...parts.filter((p) => p.path || p.at)];
}
