import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import type { Brought, Online, OnlineProject } from '../shared/everywhere';
import { git, mainOf } from './changes';
import { secretsSent } from './keys-sent';
import { needsOf } from './linked';
import type { Gh } from './pulls';
import { renamed } from './rename';

// The projects a person has at their provider: seeing them, bringing one here, and putting one there. GitHub's own program (gh) signs in and
// answers; git does the rest, so an address anywhere else works too.

/** The same project by any way in (https, ssh, with or without .git): host/owner/name, in small letters. Null for what is no address online. */
export function keyOfAddress(url: string): string | null {
  const at = /^(?:https?|ssh|git):\/\/(?:[^/\s]*@)?([^/:@\s]+)(?::\d+)?\/(.+)$/i.exec(url.trim()) ?? /^(?:[^/@\s]+@)([^/:\s]+):(?!\/\/)(.+)$/.exec(url.trim());
  const path = at?.[2]!.replace(/\/+$/, '').replace(/\.git$/i, '').replace(/^\/+/, '');
  if (!at || !path || path.includes('\\') || path.split('/').some((p) => !p || p === '.' || p === '..')) return null;
  return `${at[1]!.replace(/^(?:ssh|www)\./i, '')}/${path}`.toLowerCase();
}

/** An address git may fetch from. "ext::" and its like start a program, and one with a dash in front would be read as an option. */
export function fetchable(typed: string): string {
  // a name or password in a web address would stay in the project's settings: git asks for it itself
  const url = String(typed ?? '').trim().replace(/^(https?:\/\/)[^/\s]*@/i, '$1').replace(/\/+$/, '');
  if (/[\s\p{Cc}\\<>"|?*]/u.test(url) || url.includes('::') || !/^(?:https:\/\/|ssh:\/\/[^-]|[\w.][\w.-]*@[\w.])/i.test(url) || !keyOfAddress(url)) throw Error('This is not an address of a project. It looks like https://gitlab.com/you/project or git@gitlab.com:you/project.git.');
  return url;
}

/** Where a folder's code goes, read from git's own file, because this is asked of many folders at once. */
export async function addressOf(folder: string): Promise<string | null> {
  const text = await readFile(join(folder, '.git', 'config'), 'utf8').catch(() => null);
  if (text === null) return (await git(folder, ['remote', 'get-url', 'origin']).catch(() => '')).trim() || null;
  return /^\[remote "origin"\][^[]*?^\s*url\s*=\s*(.+?)\s*$/m.exec(text)?.[1] ?? null;
}

/** The same folders, each with the project online that it is. */
export const withKey = <T extends { path: string }>(all: T[]): Promise<(T & { key?: string })[]> => Promise.all(all.map(async (f) => { const at = await addressOf(f.path), key = at && keyOfAddress(at); return key ? { ...f, key } : f; }));

interface Row { full_name?: string; name?: string; private?: boolean; pushed_at?: string | null; archived?: boolean; clone_url?: string }
const PAGE = 100, PAGES = 5;
/** Everything the person can work on at GitHub, the last one changed first: their own, and what they share with others. */
export async function listOnline(ask: Gh): Promise<Online> {
  const home = homedir();
  let who: string;
  try { who = (JSON.parse(await ask(home, ['api', 'user'])) as { login: string }).login; } catch (e) {
    const why = String(e);
    return { state: /ENOENT/.test(why) ? 'none' : /auth login|not logged|HTTP 401|GH_TOKEN/i.test(why) ? 'out' : 'away', list: [] };
  }
  const list: OnlineProject[] = [];
  try {
    for (let page = 1; page <= PAGES; page++) {
      const rows = JSON.parse(await ask(home, ['api', `user/repos?per_page=${PAGE}&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`])) as Row[];
      for (const r of rows) if (r.full_name && r.clone_url && !r.archived) list.push({ key: keyOfAddress(r.clone_url) ?? '', repo: r.full_name, name: r.name ?? basename(r.full_name), address: r.clone_url, open: r.private === false, at: Date.parse(r.pushed_at ?? '') || 0 });
      if (rows.length < PAGE) break;
    }
  } catch { if (!list.length) return { state: 'away', who, list }; }
  return { state: 'in', who, list };
}

export interface Bringing { into: string; /** From the person's own list, so its packages may be put in. */ own: boolean; say?: (words: string) => void; packages: (folder: string) => Promise<string | null>; stop?: AbortSignal }

/** One clone, whole or not at all: it is made under another name first. */
async function clone(address: string, to: string, say: (part: number) => void, stop?: AbortSignal): Promise<void> {
  const next = join(dirname(to), `.${basename(to)}.coming`);
  await mkdir(dirname(to), { recursive: true });
  await rm(next, { recursive: true, force: true });
  try {
    await new Promise<void>((done, fail) => {
      // nobody sits at a terminal here: a question there would never be answered
      const child = spawn('git', ['clone', '--progress', '--', address, next], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, ...(stop ? { signal: stop } : {}) });
      let said = '';
      child.stderr.on('data', (d: Buffer) => { said = (said + d.toString('utf8')).slice(-4000); const at = [...said.matchAll(/Receiving objects:\s+(\d+)%/g)].at(-1); if (at) say(Number(at[1])); });
      child.on('error', (e) => fail(stop?.aborted ? Error('Stopped. Nothing was left behind.') : e));
      child.on('close', (code) => (code === 0 ? done() : fail(Error(stop?.aborted ? 'Stopped. Nothing was left behind.' : whyNot(said)))));
    });
    if (existsSync(to)) throw Error(`There is a folder ${to} by now.`);
    await renamed(next, to);
  } catch (e) { await rm(next, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined); throw e; }
}
function whyNot(said: string): string {
  if (/could not read Username|Authentication failed|Permission denied|terminal prompts disabled|HTTP Basic|403/i.test(said)) return 'Git isn’t signed in there on this computer, or this project isn’t shared with you.';
  if (/not found|does not exist|does not appear to be a git/i.test(said)) return 'There is no project at this address, or you can’t see it.';
  if (/Could not resolve host|unable to access|timed out|Connection/i.test(said)) return 'This address can’t be reached now.';
  if (/No space left/i.test(said)) return 'There is no room left on this disk.';
  return said.trim().split('\n').findLast((l) => /^(?:fatal|error):/.test(l))?.replace(/^\w+:\s*/, '') ?? 'Git couldn’t bring it over.';
}

/** Where a project comes to stand, or null when it stands there already. A folder that is something else is never written in. */
async function placeFor(address: string, into: string): Promise<{ to: string; there: boolean }> {
  const key = keyOfAddress(address)!, to = join(into, address.replace(/\/+$/, '').replace(/\.git$/i, '').split(/[/:]/).at(-1)!);
  if (!existsSync(to)) return { to, there: false };
  const has = await addressOf(to);
  if (has && keyOfAddress(has) === key) return { to, there: true };
  throw Error(`There is already another folder ${to}. Give that one another name, or choose where projects go under “Start a new project”.`);
}

/** What stands there itself. A project from someone else can hold a link to any place on this computer. */
const kind = (file: string): 'file' | 'other' | null => { try { return lstatSync(file).isFile() ? 'file' : 'other'; } catch { return null; } };
/** The settings of the person's own that the project says it can use, when their file isn't here. */
export async function keysOf(folder: string): Promise<Brought['keys']> {
  if (kind(join(folder, '.env')) !== null) return undefined;
  const text = kind(join(folder, '.env.example')) === 'file' ? await readFile(join(folder, '.env.example'), 'utf8').catch(() => '') : '';
  const names = [...new Set([...text.matchAll(/^(?:#\s?)?(?:export\s+)?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]!))];
  return names.length ? { names } : undefined;
}
/** Makes that file. Only where git leaves it alone, or the next commit would take the keys along. */
export async function makeKeys(folder: string): Promise<string> {
  const to = join(folder, '.env');
  const has = kind(to), from = join(folder, '.env.example');
  if (has === 'other' || (!has && kind(from) !== 'file')) throw Error('This project has something else under the name .env, so Cairvio leaves it alone.');
  // on a Mac and on Windows .ENV is the same file, so it can be there and still go along
  const taken = (await git(folder, ['ls-files', '--', ':(icase).env'])).trim();
  if (has && !taken) return to;
  if (taken || !await git(folder, ['check-ignore', '-q', '.env']).then(() => true, () => false)) throw Error('Git would take the file .env along with your code, and it is for keys. Ask an agent to put .env in .gitignore first.');
  writeFileSync(to, readFileSync(from), { flag: 'wx', mode: 0o600 });
  return to;
}

/** Brings a project here, with the projects of the same owner it is built on beside it. */
export async function bring(typed: string, { into, own, say = () => undefined, packages, stop }: Bringing): Promise<Omit<Brought, 'boards'>> {
  const address = fetchable(typed), { to, there } = await placeFor(address, into), name = basename(to);
  if (!there) { say(`Bringing ${name} here`); await clone(address, to, (n) => say(`Bringing ${name} here, ${n}%`), stop); }
  const parts: string[] = [], missed: string[] = [], seen = new Set([keyOfAddress(address)]), row = [to];
  const host = /^(https:\/\/|git@)github\.com/i.exec(address);
  for (let i = 0; host && i < row.length; i++) {
    const owner = keyOfAddress((await addressOf(row[i]!)) ?? '')?.split('/')[1];
    // one that is only named in a README is a link, not a part
    for (const n of owner ? (await needsOf(row[i]!, owner)).filter((x) => x.at || x.key) : []) {
      const its = host[1] === 'git@' ? `git@github.com:${n.repo}.git` : `https://github.com/${n.repo}.git`, key = keyOfAddress(its);
      if (seen.has(key)) continue;
      seen.add(key);
      const called = n.repo.split('/')[1]!;
      stop?.throwIfAborted();
      try {
        const at = await placeFor(its, into);
        if (!at.there) { say(`Bringing ${called} here, which ${name} uses`); await clone(its, at.to, (p) => say(`Bringing ${called} here, ${p}%`), stop); }
        parts.push(called); row.push(at.to);
      } catch { if (stop?.aborted) break; missed.push(called); }
    }
  }
  const lock = existsSync(join(to, 'package-lock.json'));
  let state: Brought['packages'] = lock ? 'wait' : 'none';
  // packages can run something of their own while they are put in, so only for what the person works on already
  if (lock && own && !stop?.aborted) { say(`Getting the packages of ${name}`); state = await packages(to).then((why) => (why === null ? 'in' : 'failed'), () => 'failed' as const); }
  const keys = await keysOf(to);
  return { path: to, name, parts, missed, packages: state, ...(keys ? { keys } : {}) };
}

/** Does something at GitHub with git, and lets git ask GitHub's own program when it isn't signed in there itself. */
export async function signedIn<T>(ask: Gh, folder: string, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) {
    if (!/could not read Username|Authentication failed|terminal prompts disabled|Git isn’t signed in/i.test(String(e))) throw e;
    if (!await ask(folder, ['auth', 'setup-git', '--hostname', 'github.com']).then(() => true, () => false)) throw e;
    return run();
  }
}

/** Its place was made, and sending didn't work yet. */
const HALF = 'cairvio.unsent';
/** Only while its code still goes to the place that was made for it. */
const halfway = async (folder: string, address: string) => { const made = (await git(folder, ['config', '--local', '--get', HALF]).catch(() => '')).trim(); return made !== '' && keyOfAddress(made) === keyOfAddress(address); };
/** The commits a project has, and none of them online. Null when it has a place online, or no commit yet. */
export async function stepsOf(folder: string): Promise<number | null> {
  const at = await addressOf(folder);
  if (at && !await halfway(folder, at)) return null;
  return Number((await git(folder, ['rev-list', '--count', '--all']).catch(() => '')).trim()) || null;
}

/** Puts a project that is only here on the person's GitHub, where only they see it. `place` says in the project where its code goes. */
export async function putOnline(ask: Gh, folder: string, place: (address: string) => Promise<void>): Promise<string> {
  const begun = await addressOf(folder);
  if (begun && !await halfway(folder, begun)) throw Error('This project has a place online already.');
  const main = await mainOf(folder), branch = /^refs\/heads\/(.+)$/.exec(main)?.[1];
  if (!branch) throw Error('This project has no main branch yet, so there is nothing to send.');
  const bad = await secretsSent(folder, [main]);
  if (bad) throw Error(`Nothing was sent: ${bad.file} holds what looks like ${bad.kind}, now or in an earlier version. Ask an agent to take it out first.`);
  const name = begun ? keyOfAddress(begun)!.split('/').at(-1)! : basename(resolve(folder)).normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 90) || 'project';
  const { login } = JSON.parse(await ask(folder, ['api', 'user'])) as { login: string }, repo = `${login}/${name}`, address = `https://github.com/${repo}`;
  if (begun && keyOfAddress(begun) !== keyOfAddress(address)) throw Error(`This project goes to ${begun}, and you are signed in at GitHub as ${login}. Nothing was sent.`);
  const there = await ask(folder, ['api', `repos/${repo}`]).then((t) => JSON.parse(t) as { private?: boolean; full_name?: string }, (e) => { if (/HTTP 404/.test(String(e))) return null; throw e; });
  if (there) {
    // an earlier try can have stopped halfway: an empty private one of theirs is the one we made
    const empty = await ask(folder, ['api', `repos/${repo}/branches`]).then((t) => (JSON.parse(t) as unknown[]).length === 0);
    if (!empty || !there.private || there.full_name?.toLowerCase() !== repo.toLowerCase()) throw Error(`You already have a project called ${name} on GitHub. Give this folder another name first.`);
  } else await ask(folder, ['api', '-X', 'POST', 'user/repos', '-f', `name=${name}`, '-F', 'private=true']);
  if (!begun) { await git(folder, ['config', '--local', HALF, address]); await place(address); }
  const goes = await addressOf(folder);
  if (!goes || keyOfAddress(goes) !== keyOfAddress(address)) throw Error('This project goes somewhere else by now, so nothing was sent.');
  // what `place` committed goes along; to the address that was looked at, whatever the project's own settings say
  await signedIn(ask, folder, () => git(folder, ['push', address, `${main}:${main}`], { GIT_TERMINAL_PROMPT: '0' }, 30 * 60_000)).catch((e) => { throw Error(`Its place on GitHub is there, but sending didn’t work: ${whyNot(String((e as Error).message))}`); });
  await git(folder, ['update-ref', `refs/remotes/origin/${branch}`, main]);
  await git(folder, ['branch', `--set-upstream-to=origin/${branch}`, branch]).catch(() => undefined);
  await git(folder, ['config', '--local', '--unset', HALF]).catch(() => undefined);
  return address;
}

/** Signs in with GitHub's own program. It gives a code, which the person fills in on GitHub's page. */
export function signInAt(tell: (code: string, page: string) => void, start: typeof spawn = spawn): { done: Promise<boolean>; stop: () => void } {
  // `project` for a board there, `workflow` because a project can hold checks that GitHub runs
  const child: ChildProcess = start('gh', ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--scopes', 'project,workflow'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '', told = false;
  const hear = (d: Buffer) => {
    said += d.toString('utf8');
    const code = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/.exec(said)?.[1];
    if (code && !told) { told = true; tell(code, 'https://github.com/login/device'); }
  };
  child.stdout?.on('data', hear); child.stderr?.on('data', hear);
  const done = new Promise<boolean>((end) => { child.on('error', () => end(false)); child.on('close', (code) => end(code === 0)); })
    // git asks gh from now on, for GitHub only
    .then((ok) => ok && new Promise<boolean>((end) => { execFile('gh', ['auth', 'setup-git', '--hostname', 'github.com'], { windowsHide: true, timeout: 30_000 }, () => end(true)); }));
  return { done, stop: () => { child.kill(); } };
}
export const readJson = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };
