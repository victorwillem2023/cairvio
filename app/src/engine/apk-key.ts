import { execFile } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { constants, copyFile, link, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import type { ApkAsk, ApkKey, ApkMade } from '../shared/apk';
import { renamed } from './rename';

// The keys that say "this app is from the same maker". Android puts a new version over the old one, with its data, only when both carry the
// same key. So a key is made once for each app, never written over, and never replaced without the person's own yes.
//
// An app is known by its place: its own folder in the project. Two apps in one project share nothing here, so an answer about one never counts
// for the other. What makes an app itself for Android, the key and its name, stands in one file that is written in one go.
//
// Its password stands in the same file, readable. Windows could lock that to this one sign-in (safeStorage), but then the key would be dead
// on a new computer, also with a backup, and that is the very moment it is needed. The folder is the person's own, as for all that Cairvio
// keeps, and any program that runs as them could have opened the lock too. One file holds both, so a backup never has half of it.

/** How an app calls itself: in its settings, for Android, and as a package. */
export interface AppId { slug?: string; package?: string; npm?: string }
interface Key {
  cairvio: 1; /** The place of its app. */ project: string; at: number; /** SHA-256 of the certificate. */ print: string; /** The key store itself, base64. */ store: string; password: string; /** Of what counts in here. */ sum?: string;
  /** How Android knows an app that has no name of its own. It belongs to the key: with another one the phone sees another app. */
  name?: string;
  /** What the app called itself, each time the person said that it is this one. */
  apps?: AppId[];
}
/** What else is known of the app in a place. It also tells that there was a key, when that is gone. */
interface Known {
  project: string; print?: string; name?: string; version: number;
  /** Where it was seen last: the folder of a session can have an app that the project itself doesn't have yet. */
  seen?: string;
  /** `stamp`: when its file was written. With `print` that tells it from one made with another key. */
  made?: ApkMade & { print?: string; stamp?: number };
  /** Keys the person said are not of the app that stood here, and how that one called itself. A key in use that stands in here is in use no more. */
  not?: { print: string; app: AppId }[];
  /** The key that was gone when the person said that a new one may be made. */
  again?: string;
  /** Other places with an app that had the same key when the person said yes here. */
  with?: string[];
  /** Another key for this app came back with a backup, and the person didn't say yet which one it is. */
  ask?: string;
}
/** A key with what is known of its app. */
type Aside = Key & Partial<Pick<Known, 'version' | 'made' | 'seen'>>;

/** The folder of an app: that is how it is known here. */
export const placeOf = ({ project, part }: { project: string; part: string }) => (part ? join(project, part) : project);
/** Windows writes the letter of a drive either way. */
export const plainly = (project: string) => project.replace(/^[a-z]:/, (d) => d.toUpperCase());
const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
export const stampOf = (project: string) => sha(plainly(project));
/** A file can carry the name of the same folder with a small letter. */
const stampsOf = (project: string) => [...new Set([stampOf(project), sha(project), sha(project.replace(/^[A-Z]:/, (d) => d.toLowerCase()))])];
const fileIn = (dir: string, project: string) => stampsOf(project).map((s) => join(dir, `${s}.json`)).find((f) => existsSync(f)) ?? join(dir, `${stampOf(project)}.json`);

const jsonOf = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };
const sumOf = (k: Key) => createHash('sha256').update(JSON.stringify([k.print, k.password, k.store])).digest('hex');
/** Only what belongs in the file of a key. */
const bare = ({ project, at, print, store, password, name, apps }: Key): Key => { const k: Key = { cairvio: 1, project, at, print, store, password }; return { ...k, sum: sumOf(k), ...(name ? { name } : {}), ...(apps?.length ? { apps } : {}) }; };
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
/** They both say something, and none of it is the same. */
const strange = (known: AppId[], app: AppId) => known.length > 0 && known.every((k) => WAYS.some((w) => k[w] && app[w]) && !WAYS.some((w) => k[w] && k[w] === app[w]));
const fits = (known: AppId[], app: AppId) => known.some((k) => alike(k, app) || WAYS.every((w) => k[w] === app[w]));

/** How the app calls itself. Settings that are a program aren't run for this, so then only the name of the package is known. */
export function appIn(root: string, part: string): AppId {
  const read = (file: string) => { try { return JSON.parse(readFileSync(join(root, part, file), 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>; } catch { return {}; } };
  const word = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : undefined);
  const all = read('app.json'), own = (all.expo && typeof all.expo === 'object' ? all.expo : all) as Record<string, unknown>;
  const slug = word(own.slug) ?? word(own.name), name = word((own.android as { package?: unknown } | undefined)?.package), npm = word(read('package.json').name);
  return { ...(slug ? { slug } : {}), ...(name && /^\w+(?:\.\w+)+$/.test(name) && !/^com\.anonymous(?:\.|$)/.test(name) ? { package: name } : {}), ...(npm ? { npm } : {}) };
}
/** Whether an Expo app stands in this folder. */
export function isApp(folder: string): boolean {
  try { return 'expo' in ((JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8').replace(/^\uFEFF/, '')) as { dependencies?: object }).dependencies ?? {}) && ['app.json', 'app.config.js', 'app.config.ts'].some((f) => existsSync(join(folder, f))); } catch { return false; }
}

/** Whether an app stands in this place, as the project is now: `root` is where it stands, and in the folder of a session an app can have moved already. */
function standsIn(place: string, from?: { project: string; root: string }): boolean {
  return isApp(from && inside(from.project, place) ? join(from.root, relative(from.project, place)) : place);
}
/** A folder keeps the moment it was made when it gets another name, so one that is younger than a key was not there before under another name. */
const olderThan = (folder: string, at: number) => { try { return statSync(folder).birthtimeMs <= at; } catch { return false; } };
const inside = (project: string, place: string) => { const at = relative(project, place); return !/^\.\.(?:[\\/]|$)/.test(at) && !isAbsolute(at); };

export type Runs = readonly [string, ...string[]];

/** A program with its password in its surroundings, or on its input: a command line can be read by every program. */
const ask = ([program, ...first]: Runs, args: string[], env: NodeJS.ProcessEnv) => new Promise<string>((done, fail) => {
  execFile(program, [...first, ...args], { windowsHide: true, timeout: 60_000, env, encoding: 'utf8', cwd: tmpdir() }, (e, out) => (e ? fail(Error('The key for your app could not be made.')) : done(out)));
});

export class Keys {
  /** `dir`: a folder in the program's own one. */
  constructor(private readonly dir: string) {}
  private keyFile(place: string) { return fileIn(join(this.dir, 'keys'), place); }
  private knownFile(place: string) { return fileIn(join(this.dir, 'apps'), place); }
  private get asideDir() { return join(this.dir, 'keys', 'aside'); }

  known(place: string): Known { return { version: 0, ...jsonOf<Partial<Known>>(this.knownFile(place)), project: place }; }
  /** The list always says which key is in use, also when it was cut off before it could. */
  async note(place: string, change: Partial<Known>) { const k = this.read(place); await put(this.knownFile(place), { ...this.known(place), ...(k ? { print: k.print, name: k.name } : {}), ...change }, true); }

  private refused(place: string, print: string) { return this.known(place).not?.some((n) => n.print === print) ?? false; }
  private read(place: string): Key | null { const k = keyOf(this.keyFile(place)); return k && !this.refused(place, k.print) ? k : null; }
  printOf(place: string): string | null { return this.read(place)?.print ?? null; }
  /** `gone`: there was one, and now it isn't there or can't be read. */
  state(place: string): 'none' | 'here' | 'gone' {
    if (this.read(place)) return 'here';
    const file = this.keyFile(place), list = this.knownFile(place), { print } = this.known(place);
    if (existsSync(file)) return keyOf(file) ? 'none' : 'gone';
    return existsSync(list) && (!jsonOf(list) || (print !== undefined && !this.refused(place, print))) ? 'gone' : 'none';
  }

  /** Every key there is, with what is known of its app. `aside`: it isn't in use. */
  every(): { k: Aside; aside: boolean; file: string }[] {
    const of = (dir: string, aside: boolean) => listOf(dir).flatMap((file) => { const k = keyOf(file); return k ? [{ k: aside ? k : this.whole(k), aside: aside || this.refused(k.project, k.print), file }] : []; });
    return [...of(this.asideDir, true), ...of(join(this.dir, 'keys'), false)];
  }
  private whole(k: Key): Aside { const { print, version, made, seen } = this.known(k.project); return { ...k, ...(print === undefined || print === k.print ? { version } : {}), seen, ...(made && (made.print ?? k.print) === k.print ? { made } : {}) }; }
  private show(k: Aside): ApkKey { return { print: k.print, name: k.made?.name ?? basename(k.project), folder: k.project, at: k.at }; }
  private own(place: string) { const stamps = stampsOf(place); return (file: string) => stamps.some((s) => basename(file).startsWith(s)); }
  /** The other keys of this app, that were set aside. */
  others(place: string): ApkKey[] {
    const now = this.printOf(place), own = this.own(place);
    return this.every().filter(({ k, aside, file }) => aside && own(file) && basename(dirname(file)) === 'aside' && k.print !== now).map(({ k }) => this.show(k));
  }
  /** The last number a version with this key got: the same app can stand in two places for a while. */
  version(place: string): number { const now = this.printOf(place); return Math.max(this.known(place).version, ...this.every().map(({ k }) => (k.print === now ? k.version ?? 0 : 0))); }
  /** Keys of an app that can be this one: it isn't in its place any more, so it was moved or renamed, or it calls itself the same. `any`: also when they have nothing in common. */
  private like(place: string, app: AppId, stands: (k: Aside) => boolean, any: (k: Aside) => boolean): ApkKey[] {
    const own = this.own(place), all = this.every().filter(({ file }) => !own(file));
    const inUse = new Set(all.filter(({ k, aside }) => !aside && stands(k)).map(({ k }) => k.print));
    const same = (k: Aside) => (k.made?.package !== undefined && k.made.package === app.package) || (k.apps ?? []).some((x) => alike(x, app));
    return all.map(({ k }) => k).filter((k) => same(k) || (!inUse.has(k.print) && !stands(k) && (any(k) || !strange(k.apps ?? [], app)))).sort((a, b) => b.at - a.at).map((k) => this.show(k));
  }
  /**
   * What the person has to say about the key before there can be an app file. `app`: how the app in this place calls itself now. `from`: the project,
   * and where it stands now: in the folder of a session an app can have moved already that the project still has in its old place.
   */
  question(place: string, app: AppId = {}, from?: { project: string; root: string }): ApkAsk | null {
    const stands = (k: Aside) => (isApp(k.project) ? standsIn(k.project, from) : k.seen !== undefined && isApp(k.seen));
    const { not = [], ask, again, print } = this.known(place), state = this.state(place), now = this.read(place), no = new Set(not.filter((n) => fits([n.app], app)).map((n) => n.print));
    if (state === 'gone' && again === (print ?? '')) return null;
    const could = (first: ApkKey[]) => [...new Map([...first, ...this.like(place, app, stands, (k) => state === 'gone' || inside(from?.project ?? place, k.project) || olderThan(place, k.at))].map((k) => [k.print, k])).values()].filter((k) => state === 'gone' || !no.has(k.print));
    if (now) {
      const mine = this.show(this.whole(now)), other = ask && this.others(place).find((k) => k.print === ask);
      if (other) return { about: 'two', keys: [mine, other] };
      // another app can stand in the same folder now
      if (now.apps?.length && !fits(now.apps, app)) return { about: 'same', keys: could([mine, ...this.others(place)]) };
      // the app that got this key can stand elsewhere now, and this is a new one that only has the same name
      const moved = this.twins(place, now.print).find((p) => !this.known(place).with?.includes(p) && standsIn(p, from));
      return moved === undefined ? null : { about: 'same', keys: could([mine, ...this.others(place)]), moved };
    }
    const keys = could(this.others(place));
    return state === 'gone' ? { about: 'gone', keys } : keys.length ? { about: 'moved', keys } : null;
  }
  /** The other places where this key is in use. */
  private twins(place: string, print: string) { const own = this.own(place); return this.every().filter(({ k, aside, file }) => !aside && k.print === print && !own(file)).map(({ k }) => k.project); }
  /** Writes down how the app calls itself, so that another one in its place is noticed, and where it was seen. */
  async accept(place: string, app: AppId, seen = place): Promise<void> {
    const now = this.read(place), apps = now?.apps ?? [];
    if (now && !apps.some((k) => WAYS.every((w) => k[w] === app[w]))) await put(this.keyFile(place), bare({ ...now, apps: [...apps, app].slice(-10) }), true);
    if (this.known(place).seen !== seen) await this.note(place, { seen });
  }
  /** The person says which key belongs to this app. The one before is set aside, and none is ever deleted. */
  async use(place: string, print: string, from?: { project: string; root: string }): Promise<void> {
    const now = this.read(place), own = this.own(place), { version, not } = this.known(place), twins = this.twins(place, print).filter((p) => standsIn(p, from));
    if (now?.print === print) { await this.note(place, { ask: undefined, with: twins }); return; }
    const all = this.every().filter(({ k }) => k.print === print), key = (all.find(({ file, aside }) => aside && own(file)) ?? all.find(({ aside }) => !aside) ?? all[0])?.k;
    if (!key) throw Error('That key isn’t there any more.');
    const last = Math.max(version, ...all.map(({ k }) => k.version ?? 0));
    await this.clear(place);
    await put(this.keyFile(place), bare({ ...key, project: place }), true);
    await this.note(place, { print, name: key.name, version: last, made: key.made, ask: undefined, again: undefined, with: twins, not: not?.filter((n) => n.print !== print) });
  }
  /** Keeps what stands in the way of another key: one that can be read is set aside, and of one that can't someone may still get something back. */
  private async clear(place: string): Promise<void> {
    const file = this.keyFile(place), there = keyOf(file);
    if (there) await setAside(this.dir, place, this.whole(there)); else if (existsSync(file)) await rename(file, `${file}.unreadable-${Date.now()}`);
  }
  /** The person says that none of these keys is of the app that stands here now. That counts at once, also when making the app goes wrong before it has a key of its own. */
  async refuse(place: string, prints: string[], app: AppId): Promise<void> {
    const now = this.read(place), { not = [], seen } = this.known(place);
    const all = [...not.filter((n) => !(prints.includes(n.print) && fits([n.app], app))), ...prints.map((print) => ({ print, app }))];
    if (!now || !prints.includes(now.print)) { await this.note(place, { not: all }); return; }
    // all that is known goes with the old key. From the moment the list says so that one isn't in use, so it doesn't matter when its file goes
    await setAside(this.dir, place, this.whole(now));
    await put(this.knownFile(place), { project: place, version: 0, seen, not: all }, true);
    await rm(this.keyFile(place));
  }

  /** The person says that a new key may take the place of the one that is gone. That stays so until there is one, also when making the app goes wrong first. */
  async renew(place: string): Promise<void> { await this.note(place, { again: this.known(place).print ?? '' }); }

  /** The key of an app. It is made when there never was one, or when the person said so (`again`) after it was lost. */
  async have(place: string, keytool: Runs, env: NodeJS.ProcessEnv, again = false, app?: AppId): Promise<void> {
    const state = this.state(place), known = this.known(place);
    if (state === 'here') return;
    if (state === 'gone' && !again && known.again !== (known.print ?? '')) throw Error('The key of this app is gone.');
    const password = randomBytes(32).toString('base64url'), work = await mkdtemp(join(tmpdir(), 'cairvio-key-'));
    try {
      const at = join(work, 'k.p12'), own = { ...env, CAIRVIO_KEY: password };
      const of = ['-alias', 'app', '-keystore', at, '-storetype', 'PKCS12', '-storepass:env', 'CAIRVIO_KEY'];
      await ask(keytool, ['-genkeypair', ...of, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '36500', '-dname', 'CN=Made with Cairvio'], own);
      const cert = new X509Certificate(await ask(keytool, ['-exportcert', '-rfc', ...of], own));
      // an app that lost its key is still the same app
      const name = (state === 'gone' && known.name) || this.fresh(place);
      const key = bare({ cairvio: 1, project: place, at: Date.now(), print: cert.fingerprint256.replaceAll(':', '').toLowerCase(), store: (await readFile(at)).toString('base64'), password, name, ...(app ? { apps: [app] } : {}) });
      await this.clear(place);
      await put(this.keyFile(place), key, Boolean(keyOf(this.keyFile(place))));
      await this.note(place, { again: undefined, with: undefined });
    } finally { await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  }

  /** Lends the key store as a file, for as long as `use` takes. Its password goes along in memory only. */
  async lend<T>(place: string, use: (file: string, password: string, print: string) => Promise<T>): Promise<T> {
    const key = this.read(place);
    if (!key) throw Error('The key of this app is gone.');
    const work = await mkdtemp(join(tmpdir(), 'cairvio-key-'));
    try {
      const file = join(work, 'k.p12');
      await writeFile(file, Buffer.from(key.store, 'base64'), { mode: 0o600 });
      return await use(file, key.password, key.print);
    } finally { await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  }

  /** The name Android gets for an app that has none of its own. It stays the same for as long as the app has this key. */
  async nameFor(place: string): Promise<string> {
    const now = this.read(place), name = now?.name ?? this.fresh(place);
    if (now && !now.name) await put(this.keyFile(place), bare({ ...now, name }), true);
    return name;
  }
  /** One that no app has, also not one that stood in this place before. */
  private fresh(place: string): string {
    const word = basename(place).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20), taken = new Set(this.every().map(({ k }) => k.name));
    let name = '';
    for (let i = 0; !name || taken.has(name); i++) name = `dev.cairvio.test.a${word}${stampOf(`${place}${i ? `\n${i}` : ''}`).slice(0, 6)}`;
    return name;
  }
}

const setAside = async (dir: string, place: string, key: Aside) => {
  const file = join(dir, 'keys', 'aside', `${stampOf(place)}-${key.print.slice(0, 16)}.json`), { version, made, seen } = key, old = keyOf(file);
  // the same key can be set aside again, later in its life: then the newest is known of it
  if (!old || (version ?? 0) >= (old.version ?? 0)) await put(file, { ...bare({ ...key, project: place }), version, made, seen }, true);
};

/** A new backup takes over each key that the last one had and that isn't there now, so a lost key never rolls out of the backups. Both are the folder with the keys in it. */
export async function carryKeys(last: string, next: string): Promise<void> {
  const was = new Keys(last).every(), fresh = new Keys(next), prints = new Set(fresh.every().map(({ k }) => k.print));
  for (const f of listOf(join(last, 'apps'))) { const to = join(next, 'apps', basename(f)); if (jsonOf(f) && !jsonOf(to)) { await mkdir(dirname(to), { recursive: true }); await copyFile(f, to); } }
  for (const { k, aside } of [...was].sort((a, b) => Number(a.aside) - Number(b.aside))) {
    const to = fileIn(join(next, 'keys'), k.project), { print, not } = fresh.known(k.project);
    if (!aside && !keyOf(to) && (print ?? k.print) === k.print && !not?.some((n) => n.print === k.print)) await put(to, bare(k), true);
    else if (!prints.has(k.print)) await setAside(next, k.project, k);
    prints.add(k.print);
  }
}

/**
 * Puts the keys of a backup back. `place`: where an app stands here now. A key that is here and can be read stays, and another one for the same
 * app waits beside it for the person's word (`two`). So does one that isn't the key this app lost, or that can be of another app (`waits`).
 */
export async function bringKeys(from: string, to: string, place: (was: string) => string): Promise<{ back: number; two: string[]; waits: string[] }> {
  const saved = new Keys(from), mine = new Keys(to), all = saved.every(), two = new Set<string>(), waits = new Set<string>();
  // one that was set aside here before had its question already
  const known = new Set(all.filter(({ k }) => mine.others(place(k.project)).some((o) => o.print === k.print)).map(({ k }) => k));
  let back = 0;
  for (const { k } of all) if (mine.printOf(place(k.project)) !== k.print) await setAside(to, place(k.project), k);
  for (const { k } of all.filter((x) => !x.aside)) {
    const at = place(k.project), list = mine.known(at), here = mine.printOf(at);
    if (here === k.print) { if ((k.version ?? 0) > list.version) await mine.note(at, { version: k.version }); continue; }
    // the person said here that it isn't this app's
    if (list.not?.some((n) => n.print === k.print)) continue;
    if (here && known.has(k)) continue;
    if (here) { await mine.note(at, { ask: k.print }); two.add(basename(at)); continue; }
    // the one that was lost here goes first. A folder with only the same name can hold another app: `question` sees that when it is known how the app calls itself
    const right = list.print ? mine.others(at).find((o) => o.print === list.print)?.print : plainly(at) === plainly(k.project) || k.apps?.length ? k.print : undefined;
    if (right) { await mine.use(at, right); await mine.note(at, { with: [...new Set([...list.with ?? [], ...(saved.known(k.project).with ?? []).map(place)])] }); back++; } else { await mine.note(at, { again: undefined }); waits.add(basename(at)); }
  }
  // a backup can have only a key that isn't in use: it is kept now, and the person has to say whether it is the one
  for (const { k, aside } of all) { const at = place(k.project); if (aside && existsSync(at) && mine.state(at) !== 'here' && ![saved.known(k.project), mine.known(at)].some((x) => x.not?.some((n) => n.print === k.print))) { await mine.note(at, { again: undefined }); waits.add(basename(at)); } }
  // an app that is known and has no key in the backup
  for (const f of listOf(join(from, 'apps'))) { const k = jsonOf<Known>(f); if (k && typeof k.project === 'string' && !saved.printOf(k.project) && mine.state(place(k.project)) === 'none' && !mine.known(place(k.project)).not?.length) await mine.note(place(k.project), { ...k, project: place(k.project) }); }
  return { back, two: [...two], waits: [...waits] };
}
export const keysOf = (dir: string) => new Keys(dir).every().filter((x) => !x.aside).length;
