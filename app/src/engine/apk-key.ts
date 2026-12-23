import { execFile } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { constants, copyFile, link, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { ApkAsk, ApkKey, ApkMade } from '../shared/apk';
import { renamed } from './rename';

// The keys that say "this app is from the same maker". Android puts a new version over the old one, with its data, only when both carry the
// same key. So a key is made once for each project, never written over, and never replaced without the person's own yes.
//
// Its password stands in the same file, readable. Windows could lock that to this one sign-in (safeStorage), but then the key would be dead
// on a new computer, also with a backup, and that is the very moment it is needed. The folder is the person's own, as for all that Cairvio
// keeps, and any program that runs as them could have opened the lock too. One file holds both, so a backup never has half of it.

interface Key { cairvio: 1; project: string; at: number; /** SHA-256 of the certificate. */ print: string; /** The key store itself, base64. */ store: string; password: string; /** Of what counts in here. Keys from before this have none. */ sum?: string }
/** How an app calls itself: in its settings, for Android, and as a package. */
export interface AppId { slug?: string; package?: string; npm?: string }
/** What is known of the app of a project. It also tells that there was a key, when that is gone. */
interface Known {
  project: string; print?: string; /** How Android knows it, for each part of the project. */ names: Record<string, string>; version: number; made?: ApkMade & { part: string; /** When its file was written: that tells it from one made with another key. */ stamp?: number };
  /** Keys the person said are not of this app, and how the app called itself then. */
  not?: { prints: string[]; app: AppId };
  /** What the app in each part of the project called itself, each time the person said that it is this one. */
  apps?: Record<string, AppId[]>;
  /** Another key for this app came back with a backup, and the person didn't say yet which one it is. */
  ask?: string;
}
/** A key that isn't in use for its app now. Android knows the app by its name too, so that stays with it. */
type Aside = Key & Partial<Pick<Known, 'names' | 'version' | 'apps' | 'made'>>;

/** Windows writes the letter of a drive either way. */
const plainly = (project: string) => project.replace(/^[a-z]:/, (d) => d.toUpperCase());
const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
export const stampOf = (project: string) => sha(plainly(project));
/** A file can carry the name of the same folder with a small letter. */
const stampsOf = (project: string) => [...new Set([stampOf(project), sha(project), sha(project.replace(/^[A-Z]:/, (d) => d.toLowerCase()))])];
const fileIn = (dir: string, project: string) => stampsOf(project).map((s) => join(dir, `${s}.json`)).find((f) => existsSync(f)) ?? join(dir, `${stampOf(project)}.json`);

const jsonOf = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };
const sumOf = (k: Key) => createHash('sha256').update(JSON.stringify([k.print, k.password, k.store])).digest('hex');
/** Only the key itself, without what is known of its app. */
const bare = ({ project, at, print, store, password }: Key): Key => { const k: Key = { cairvio: 1, project, at, print, store, password }; return { ...k, sum: sumOf(k) }; };
const keyOf = (file: string): Aside | null => {
  const k = jsonOf<Partial<Aside>>(file);
  return k && typeof k.project === 'string' && typeof k.store === 'string' && k.store && typeof k.password === 'string' && k.password && typeof k.print === 'string' && /^[0-9a-f]{64}$/.test(k.print) && (k.sum === undefined || k.sum === sumOf(k as Key)) ? k as Aside : null;
};
const listOf = (dir: string) => { try { return readdirSync(dir).filter((n) => /^[0-9a-f]{16}(?:-[0-9a-f]{16})?\.json$/.test(n)).map((n) => join(dir, n)); } catch { return []; } };
/** Writes a file whole or not at all. */
async function put(file: string, what: unknown, over: boolean) {
  const next = `${file}.${randomBytes(4).toString('hex')}.next`;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(next, JSON.stringify(what, null, 2), { mode: 0o600, flush: true });
  try {
    if (over) await renamed(next, file);
    // both refuse when something stands there after all
    else await link(next, file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') throw e; return copyFile(next, file, constants.COPYFILE_EXCL); });
  } finally { await rm(next, { force: true }); }
}

const WAYS = ['slug', 'package', 'npm'] as const;
/** The same as far as both say it, and they have to say something. */
const alike = (a: AppId, b: AppId) => WAYS.some((w) => a[w] && b[w]) && WAYS.every((w) => !a[w] || !b[w] || a[w] === b[w]);
const fits = (known: AppId[], app: AppId) => known.some((k) => alike(k, app) || WAYS.every((w) => k[w] === app[w]));

/** How the app calls itself. Settings that are a program aren't run for this, so then only the name of the package is known. */
export function appIn(root: string, part: string): AppId {
  const read = (file: string) => { try { return JSON.parse(readFileSync(join(root, part, file), 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>; } catch { return {}; } };
  const word = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : undefined);
  const all = read('app.json'), own = (all.expo && typeof all.expo === 'object' ? all.expo : all) as Record<string, unknown>;
  const slug = word(own.slug) ?? word(own.name), name = word((own.android as { package?: unknown } | undefined)?.package), npm = word(read('package.json').name);
  return { ...(slug ? { slug } : {}), ...(name && /^\w+(?:\.\w+)+$/.test(name) && !/^com\.anonymous(?:\.|$)/.test(name) ? { package: name } : {}), ...(npm ? { npm } : {}) };
}
/** Whether a part of the project still holds the app that was made from it. A folder that lost the app's settings can keep its package.json. */
const holds = (root: string, part: string, known: AppId[]) => { const app = appIn(root, part); return existsSync(join(root, part, 'package.json')) && fits(known.filter((k) => !k.slug || app.slug), app); };

export type Runs = readonly [string, ...string[]];

/** A program with its password in its surroundings, or on its input: a command line can be read by every program. */
const ask = ([program, ...first]: Runs, args: string[], env: NodeJS.ProcessEnv) => new Promise<string>((done, fail) => {
  execFile(program, [...first, ...args], { windowsHide: true, timeout: 60_000, env, encoding: 'utf8', cwd: tmpdir() }, (e, out) => (e ? fail(Error('The key for your app could not be made.')) : done(out)));
});

export class Keys {
  /** `dir`: a folder in the program's own one. */
  constructor(private readonly dir: string) {}
  private keyFile(project: string) { return fileIn(join(this.dir, 'keys'), project); }
  private knownFile(project: string) { return fileIn(join(this.dir, 'apps'), project); }
  private get asideDir() { return join(this.dir, 'keys', 'aside'); }

  known(project: string): Known { return { names: {}, version: 0, ...jsonOf<Partial<Known>>(this.knownFile(project)), project }; }
  async note(project: string, change: Partial<Known>) { await put(this.knownFile(project), { ...this.known(project), ...change }, true); }

  private read(project: string): Key | null { return keyOf(this.keyFile(project)); }
  printOf(project: string): string | null { return this.read(project)?.print ?? null; }
  /** `gone`: there was one, and now it isn't there or can't be read. */
  state(project: string): 'none' | 'here' | 'gone' {
    if (this.read(project)) return 'here';
    const known = this.knownFile(project);
    return existsSync(this.keyFile(project)) || existsSync(known) && (!jsonOf(known) || Boolean(this.known(project).print)) ? 'gone' : 'none';
  }

  /** Every key there is, with what is known of its app. */
  private every(): { k: Aside; aside: boolean; file: string }[] {
    const of = (dir: string, aside: boolean) => listOf(dir).flatMap((file) => { const k = keyOf(file); return k ? [{ k: aside ? k : this.whole(k), aside, file }] : []; });
    return [...of(this.asideDir, true), ...of(join(this.dir, 'keys'), false)];
  }
  /** The list can tell of another key than this one, when that was lost. */
  whole(k: Key): Aside { const { print, names, version, apps, made } = this.known(k.project); return print === undefined || print === k.print ? { ...k, names, version, apps, made } : k; }
  private show(k: Aside): ApkKey { return { print: k.print, name: k.made?.name ?? basename(k.project), folder: k.project, at: k.at }; }
  /** The other keys of this app, that were set aside. */
  others(project: string): ApkKey[] {
    const now = this.printOf(project), stamps = stampsOf(project);
    return this.every().filter(({ k, aside, file }) => aside && stamps.some((s) => basename(file).startsWith(s)) && k.print !== now).map(({ k }) => this.show(k));
  }
  /** Keys of an app that can be this one: its folder is gone, so it was moved or renamed, or it calls itself the same. */
  private like(project: string, app: AppId): ApkKey[] {
    const own = stampsOf(project), all = this.every().filter(({ file }) => !own.some((s) => basename(file).startsWith(s)));
    const inUse = new Set(all.filter(({ k, aside }) => !aside && existsSync(k.project)).map(({ k }) => k.print));
    const same = (k: Aside) => (k.made?.package !== undefined && k.made.package === app.package) || Object.values(k.apps ?? {}).some((a) => a.some((x) => alike(x, app)));
    return all.map(({ k }) => k).filter((k) => same(k) || (!inUse.has(k.print) && !existsSync(k.project))).sort((a, b) => b.at - a.at).map((k) => this.show(k));
  }
  /** What the person has to say about the key before there can be an app file. `app`: how the app in this part of the project calls itself now. */
  question(project: string, app: AppId = {}, part = '', root = project): ApkAsk | null {
    const state = this.state(project);
    if (state === 'here') {
      const { ask, apps = {} } = this.known(project), now = this.show(this.whole(this.read(project)!)), other = ask && this.others(project).find((k) => k.print === ask);
      if (other) return { about: 'two', keys: [now, other] };
      // another app can stand in the same folder now
      const known = apps[part], all = Object.entries(apps);
      // one in a part that is new here can be the app that was made before, moved, or another one beside it
      return (known ? !fits(known, app) : all.length > 0 && (!all.some(([p, k]) => holds(root, p, k)) || all.some(([, k]) => k.some((x) => alike(x, app))))) ? { about: 'same', keys: [now] } : null;
    }
    const { not } = this.known(project), no = state === 'none' && not && fits([not.app], app) ? not.prints : [];
    const keys = [...new Map([...this.like(project, app), ...this.others(project)].map((k) => [k.print, k])).values()].filter((k) => !no.includes(k.print));
    return state === 'gone' ? { about: 'gone', keys } : keys.length ? { about: 'moved', keys } : null;
  }
  /** Writes down how the app calls itself, so that another one in its place is noticed. */
  async accept(project: string, part: string, app: AppId): Promise<void> {
    const { apps = {} } = this.known(project), known = apps[part] ?? [];
    if (!known.some((k) => WAYS.every((w) => k[w] === app[w]))) await this.note(project, { apps: { ...apps, [part]: [...known, app].slice(-10) } });
  }
  /** The person says which key belongs to this app. The one before is set aside, and none is ever deleted. */
  async use(project: string, print: string, part?: string, app: AppId = {}, root = project): Promise<void> {
    const now = this.read(project), was = this.known(project), stamps = stampsOf(project), own = (file: string) => stamps.some((s) => basename(file).startsWith(s));
    const same = now?.print === print, mixed = was.print !== undefined && was.print !== print;
    // one that is in use is known best by the list, unless that tells of another key
    const all = this.every().filter(({ k }) => k.print === print), key = same && !mixed ? this.whole(now) : (all.find(({ file, aside }) => aside && own(file)) ?? all.find(({ aside }) => !aside) ?? all[0])?.k;
    if (!key) throw Error('That key isn’t there any more.');
    const { names, version = 0, apps, made } = part === undefined ? { names: {}, apps: {}, ...key } : moved(key, part, app, root);
    if (now && !same) await setAside(this.dir, project, this.whole(now));
    // The name for Android goes first, and the key after it. When this is cut off halfway it asks again, and then nothing is lost: until the key is there,
    // the list says of which key it tells, so that never counts for the one before.
    const before = now ? { names: {}, apps: {} } : was;
    await this.note(project, { names: { ...before.names, ...names }, version: Math.max(was.version, version), apps: { ...before.apps, ...apps }, made: now ? made : was.made ?? made, ...(now && !same ? { print, ask: print } : {}) });
    if (!same) {
      const file = this.keyFile(project);
      if (!now && existsSync(file)) await rename(file, `${file}.unreadable-${Date.now()}`);
      await put(file, bare({ ...key, project }), Boolean(now));
    }
    await this.note(project, { print, ask: undefined });
  }
  /** The person says that this is another app than before. The key and all that is known of the old one are set aside together. */
  async renew(project: string, app: AppId = {}): Promise<void> {
    const now = this.read(project);
    if (!now) return;
    await setAside(this.dir, project, this.whole(now));
    await rm(this.keyFile(project));
    await put(this.knownFile(project), { project, names: {}, version: 0, not: { prints: [now.print], app } }, true);
  }
  /** The person says that none of the keys it could be is this app's. That counts from now on, also when making the app goes wrong before there is a new key. */
  async refuse(project: string, prints: string[], app: AppId): Promise<void> { await this.note(project, { not: { prints: [...new Set([...this.known(project).not?.prints ?? [], ...prints])], app } }); }

  /** The key of a project. It is made when there never was one, or when the person said so (`again`) after it was lost. */
  async have(project: string, keytool: Runs, env: NodeJS.ProcessEnv, again = false): Promise<void> {
    const state = this.state(project);
    if (state === 'here') return;
    if (state === 'gone' && !again) throw Error('The key of this app is gone.');
    const file = this.keyFile(project), password = randomBytes(32).toString('base64url');
    const work = await mkdtemp(join(tmpdir(), 'cairvio-key-'));
    try {
      const at = join(work, 'k.p12'), own = { ...env, CAIRVIO_KEY: password };
      const of = ['-alias', 'app', '-keystore', at, '-storetype', 'PKCS12', '-storepass:env', 'CAIRVIO_KEY'];
      await ask(keytool, ['-genkeypair', ...of, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '36500', '-dname', 'CN=Made with Cairvio'], own);
      const cert = new X509Certificate(await ask(keytool, ['-exportcert', '-rfc', ...of], own));
      const key = bare({ cairvio: 1, project, at: Date.now(), print: cert.fingerprint256.replaceAll(':', '').toLowerCase(), store: (await readFile(at)).toString('base64'), password });
      // one that can't be read stays too: someone may still get it back
      if (existsSync(file)) await rename(file, `${file}.unreadable-${Date.now()}`);
      await put(file, key, false);
      await this.note(project, { print: key.print });
    } finally { await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  }

  /** Lends the key store as a file, for as long as `use` takes. Its password goes along in memory only. */
  async lend<T>(project: string, use: (file: string, password: string, print: string) => Promise<T>): Promise<T> {
    const key = this.read(project);
    if (!key) throw Error('The key of this app is gone.');
    const work = await mkdtemp(join(tmpdir(), 'cairvio-key-'));
    try {
      const file = join(work, 'k.p12');
      await writeFile(file, Buffer.from(key.store, 'base64'), { mode: 0o600 });
      return await use(file, key.password, key.print);
    } finally { await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  }

  /** The name Android gets for an app that has none of its own. It stays the same for a project, whatever happens to the list. */
  async nameFor(project: string, part: string): Promise<string> {
    const { names } = this.known(project);
    if (names[part]) return names[part];
    const word = basename(project).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
    // an app that stood in this folder before keeps its name for itself
    const taken = new Set(this.every().flatMap(({ k }) => Object.values(k.names ?? {})));
    let name = '';
    for (let i = 0; !name || taken.has(name); i++) name = `dev.cairvio.test.a${word}${stampOf(`${project}\n${part}${i ? `\n${i}` : ''}`).slice(0, 6)}`;
    await this.note(project, { names: { ...names, [part]: name } });
    return name;
  }
}

/** What is known of a key, for the app in this part of the project now. An app that moved to another part takes its name for Android along: with another one it comes beside the old app on the phone. */
function moved(key: Aside, part: string, app: AppId, root: string): Pick<Known, 'names' | 'apps' | 'made'> & { version?: number } {
  const { names = {}, apps = {}, made, version } = key, all = [...new Set([...Object.keys(names), ...Object.keys(apps)])];
  const as = { names, apps, made, version };
  if (all.includes(part)) return as;
  const gone = all.filter((p) => !(apps[p] ? holds(root, p, apps[p]) : existsSync(join(root, p, 'package.json'))));
  const from = all.find((p) => apps[p]?.some((x) => alike(x, app))) ?? gone.find((p) => p === made?.part) ?? (gone.length === 1 ? gone[0] : undefined);
  if (from === undefined) return as;
  const take = <T>(of: Record<string, T>) => Object.fromEntries(Object.entries(of).map(([p, v]) => [p === from ? part : p, v]));
  return { names: take(names), apps: take(apps), made: made?.part === from ? { ...made, part } : made, version };
}

const setAside = async (dir: string, project: string, key: Aside) => {
  const file = join(dir, 'keys', 'aside', `${stampOf(project)}-${key.print.slice(0, 16)}.json`), { names, version, apps, made } = key;
  // the same key can be set aside again, later in its life: then the newest is known of it
  const old = keyOf(file);
  if (!old || (version ?? 0) > (old.version ?? 0)) await put(file, { ...bare({ ...key, project }), names, version, apps, made }, true);
};
const keysIn = (dir: string) => { const of = (at: string) => listOf(at).flatMap((f) => { const k = keyOf(f); return k ? [{ f, k }] : []; }); return { now: of(join(dir, 'keys')), aside: of(join(dir, 'keys', 'aside')) }; };

/** A new backup takes over each key that the last one had and that isn't there now, so a lost key never rolls out of the backups. Both are the folder with the keys in it. */
export async function carryKeys(last: string, next: string): Promise<void> {
  const was = keysIn(last), here = keysIn(next), prints = new Set([...here.now, ...here.aside].map(({ k }) => k.print)), old = new Keys(last), fresh = new Keys(next);
  for (const f of listOf(join(last, 'apps'))) { const to = join(next, 'apps', basename(f)); if (jsonOf(f) && !jsonOf(to)) { await mkdir(dirname(to), { recursive: true }); await copyFile(f, to); } }
  for (const { f, k } of was.now) {
    const to = join(next, 'keys', basename(f)), { print } = fresh.known(k.project);
    if (!keyOf(to) && (print ?? k.print) === k.print) await put(to, bare(k), true); else if (!prints.has(k.print)) await setAside(next, k.project, old.whole(k));
    prints.add(k.print);
  }
  for (const { k } of was.aside) if (!prints.has(k.print)) await setAside(next, k.project, k);
}

/**
 * Puts the keys of a backup back. `place`: where a project stands here now. A key that is here and can be read stays, and another one for the same
 * app waits beside it for the person's word (`two`). So does one that isn't the key this app lost, or that can be of another app (`waits`).
 */
export async function bringKeys(from: string, to: string, place: (project: string) => string): Promise<{ back: number; two: string[]; waits: string[] }> {
  const saved = new Keys(from), mine = new Keys(to), { now, aside } = keysIn(from), two: string[] = [], waits: string[] = [];
  let back = 0;
  for (const { k } of [...now.map(({ k: one }) => ({ k: saved.whole(one) })), ...aside]) if (mine.printOf(place(k.project)) !== k.print) await setAside(to, place(k.project), k);
  for (const { k } of now) {
    const project = place(k.project), known = mine.known(project), here = mine.printOf(project), whole = saved.whole(k);
    if (here === k.print) { if (!known.print) await mine.note(project, { print: here, names: { ...whole.names, ...known.names }, version: Math.max(whole.version ?? 0, known.version), apps: { ...whole.apps, ...known.apps }, made: known.made ?? whole.made }); continue; }
    if (here) { await mine.note(project, { ask: k.print }); two.push(basename(project)); continue; }
    // the one that was lost here goes first. A folder with only the same name can hold another app: `question` sees that when it is known how the app calls itself
    const right = known.print ? mine.others(project).find((o) => o.print === known.print)?.print : plainly(project) === plainly(k.project) || Object.keys(whole.apps ?? {}).length ? k.print : undefined;
    if (right) { await mine.use(project, right); back++; } else waits.push(basename(project));
  }
  // a backup can have only a key that isn't in use: it is kept now, and the person has to say whether it is the one
  for (const { k } of aside) { const project = place(k.project); if (existsSync(project) && mine.state(project) !== 'here' && !saved.known(k.project).not?.prints.includes(k.print) && !waits.includes(basename(project))) waits.push(basename(project)); }
  // an app that is known and has no key in the backup
  for (const f of listOf(join(from, 'apps'))) { const k = jsonOf<Known>(f); if (k && typeof k.project === 'string' && !now.some((n) => plainly(n.k.project) === plainly(k.project)) && mine.state(place(k.project)) === 'none') await mine.note(place(k.project), { ...k, project: place(k.project) }); }
  return { back, two, waits };
}
export const keysOf = (dir: string) => keysIn(dir).now.length;
