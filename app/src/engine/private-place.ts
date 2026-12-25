import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Elsewhere, Together, Unfinished } from '../shared/everywhere';
import { git } from './changes';
import { secretIn } from './keys-sent';
import { digest, pretty, PrivateDrawings, type DrawingsHere, type Seen } from './private-drawings';
import { onlyMine, type There } from './only-mine';
import { readJson, signedIn } from './online';
import type { Gh } from './pulls';
import { saveFile } from './save';

// One private project at the person's own GitHub, where all their computers keep what isn't code: ideas boards, drawings, the brand and the cards
// on Cairvio's own board. It is apart from the projects themselves, because one of those can be public or shared with others. git does the
// work, so everything that was ever there can be found back. What is written over here was read a moment before, and what changed since waits a round.

export const REPO = 'cairvio-boards';
/** Where what belongs to the person stands. No project has this key: those have a / in them. */
const OWN = 'own';

/** One thing that is a file of its own on each computer. */
export interface Paper<T = unknown> {
  name: string; called: string;
  /** Null when there is none. It fails when it can't be read, so that never counts as empty. */
  read(path: string): T | null;
  write(path: string, now: T): void;
  meet(was: T | null, here: T, there: T): T;
  /** When a damaged one was last set aside here: what is missing since then wasn't thrown away. */
  broken?(path: string): number;
}
export interface Sources {
  /** Only projects with a place online: that is how another computer knows which one it is. */
  projects(): Promise<{ path: string; name: string; key: string }[]>;
  papers: Paper<never>[];
  /** What belongs to the person and not to one project. */ own?: Paper<never>[];
  drawings: DrawingsHere;
  cards: { /** Whether this project has its cards on Cairvio's own board. */ takes?(path: string): Promise<boolean>; read(path: string): Promise<string | null>; write(path: string, text: string): Promise<void> };
  unfinished(path: string, key: string): Promise<Unfinished[]>;
}
interface State { on?: { repo: string; address: string }; /** What the place held after the last round. */ tip?: string; at?: number; projects: Record<string, Seen> }
interface Computer { name: string; at: number; work: Unfinished[] }

const dirOf = (key: string) => key.replace(/[^a-z0-9._-]/g, '~');
/** The cards apart from which board a project works on: that is a choice of each computer. */
const markOf = (text: string) => { try { const { data } = JSON.parse(text) as { data: Record<string, unknown> }; const { inUse: _use, name: _name, ...rest } = data; return digest(JSON.stringify(rest)); } catch { return digest(text); } };
export class PrivatePlace {
  private readonly clone: string;
  private readonly drawings: PrivateDrawings;
  private readonly state: State;
  private running: Promise<void> | null = null;
  private again = false;
  private why?: string;
  private stayed: string[] = [];
  private clash: { path: string; name: string }[] = [];
  private others: Elsewhere[] = [];
  /** What came from there and couldn't be put here. */
  private failed: string[] = [];

  constructor(private readonly folder: string, private readonly computer: { id: string; name: string }, private readonly ask: Gh, private readonly from: Sources, private readonly tell: () => void = () => undefined) {
    this.drawings = new PrivateDrawings(folder, from.drawings, () => { this.again = true; }, async (at) => /^From (.+)/.exec(await this.git(['log', '-1', '--format=%s', '--', at]))?.[1] ?? 'the other computer');
    this.clone = join(folder, 'place');
    this.state = readJson<State>(join(folder, 'state.json')) ?? { projects: {} };
  }

  get now(): Together { const { on, at } = this.state; return { on: Boolean(on), busy: Boolean(this.running), ...(on ? { repo: on.repo } : {}), ...(at ? { at } : {}), ...(this.why ? { why: this.why } : {}), stayed: on ? this.stayed : [], clash: on ? this.clash : [] }; }
  get elsewhere(): Elsewhere[] { return this.state.on ? this.others : []; }

  /** Makes the place, or finds the one another computer made. */
  async turnOn(): Promise<void> {
    // a round from before it was turned off can still be writing down what it knew
    await this.running;
    this.state.projects = {}; delete this.state.tip;
    const { login } = JSON.parse(await this.ask(this.folderThere(), ['api', 'user'])) as { login: string }, repo = `${login}/${REPO}`;
    // one that got another name answers to the old one too: that isn't ours to use anymore
    const there = await this.ask(this.folder, ['api', `repos/${repo}`]).then((t) => { const r = JSON.parse(t) as There; return r.full_name?.toLowerCase() === repo.toLowerCase() ? r : null; }, (e) => { if (/HTTP 404/.test(String(e))) return null; throw e; });
    const made = there ?? JSON.parse(await this.ask(this.folder, ['api', '-X', 'POST', 'user/repos', '-f', `name=${REPO}`, '-F', 'private=true', '-f', 'description=Ideas boards and drawings of Cairvio, for your own computers'])) as There;
    const on = { repo, address: made.clone_url ?? `https://github.com/${repo}.git` };
    await onlyMine(this.ask, this.folder, on, made);
    this.state.on = on;
    await rm(this.clone, { recursive: true, force: true });
    this.save();
  }
  /** Stops here. What is at GitHub stays there. */
  turnOff(): void { delete this.state.on; delete this.state.tip; this.state.projects = {}; delete this.why; this.save(); }

  /** One round. Asked for while one goes on, another follows. */
  sync(): Promise<void> {
    if (!this.state.on) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    this.running = this.rounds().finally(() => { this.running = null; this.tell(); });
    this.tell();
    return this.running;
  }
  /** Says which cards count, where both computers changed them. */
  async choose(path: string, mine: boolean): Promise<void> {
    await this.running;
    const p = (await this.from.projects()).find((x) => x.path === path), seen = p && this.state.projects[p.key], cards = p && await this.from.cards.read(path), there = p && await readFile(join(this.clone, 'projects', dirOf(p.key), 'cards.json'), 'utf8').catch(() => null);
    if (seen && cards && there) {
      const bad = mine ? null : secretIn('cards.json', cards);
      if (bad) throw Error(`The cards here hold what looks like ${bad}, so they can’t be kept in your private project. Take it out first.`);
      seen.digest.cards = markOf(mine ? there : cards);
      if (mine) delete seen.aside; else seen.aside = true;
      this.save();
    }
    await this.sync();
  }

  private folderThere() { saveFile(join(this.folder, 'state.json'), JSON.stringify(this.state)); return this.folder; }
  private save() { saveFile(join(this.folder, 'state.json'), JSON.stringify(this.state)); }
  private git(args: string[], cwd = this.clone, timeout = 120_000) {
    // the person's own hooks, name and signature aren't for this one
    const own = [`core.hooksPath=${join(this.folder, 'none')}`, `core.excludesFile=${join(this.folder, 'none')}`, `core.attributesFile=${join(this.folder, 'none')}`, 'user.name=Cairvio', 'user.email=cairvio@localhost', 'commit.gpgsign=false', 'core.autocrlf=false', 'core.longpaths=true', 'gc.autoDetach=false'];
    return git(cwd, [...own.flatMap((c) => ['-c', c]), ...args], { GIT_TERMINAL_PROMPT: '0' }, timeout);
  }

  private async rounds(): Promise<void> {
    try {
      do { this.again = false; for (let i = 0; !await this.whole(); i++) if (i === 3) throw Error('Another computer kept sending at the same time. Cairvio tries again soon.'); } while (this.again && this.state.on);
      if (!this.state.on) return;
      this.state.at = Date.now();
      delete this.why;
      if (this.failed.length) this.why = `This couldn’t be put here from your other computer: ${this.failed.join(', ')}. Cairvio tries again soon.`;
      this.save();
    } catch (e) {
      const said = e instanceof Error ? e.message : String(e);
      if (!this.state.on) { delete this.why; return; }
      this.why = /auth login|HTTP 401|could not read Username|Authentication failed/i.test(said) ? 'GitHub doesn’t know you here anymore. Connect it again.' : /remote rejected|pre-receive|declined/i.test(said) ? 'GitHub didn’t take what was sent, perhaps because it saw a key in it. Nothing new is there.' : /^Command failed|HTTP|ENOENT/.test(said) ? 'Your private place can’t be reached now. Cairvio tries again soon.' : said;
    }
  }

  /** A round. git can have been stopped halfway the last time; then its folder is made again, because all of it is online or on this computer. */
  private async whole(): Promise<boolean> {
    try { return await this.round(); } catch (e) {
      if (!/\.lock|not a git repository|bad object|corrupt|unable to read|not a valid object/i.test(String(e))) throw e;
      await rm(this.clone, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      return this.round();
    }
  }

  /** The newest from there in our own folder. Whatever stood there was sent already, or is read again from this computer. */
  private async fetch(): Promise<void> {
    const { address } = this.state.on!;
    await onlyMine(this.ask, this.folder, this.state.on!);
    if (!existsSync(join(this.clone, '.git'))) {
      await rm(this.clone, { recursive: true, force: true });
      await mkdir(this.clone, { recursive: true });
      await this.git(['init', '-q', '-b', 'main']);
      await this.git(['remote', 'add', 'origin', address]);
    }
    if ((await signedIn(this.ask, this.folder, () => this.git(['ls-remote', '--heads', 'origin', 'main']))).trim()) {
      await this.git(['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main'], this.clone, 30 * 60_000);
      // emptied or made anew at GitHub: what is missing there now wasn't thrown away, so everything here is new to it again
      const { tip } = this.state;
      if (tip && !await this.git(['merge-base', '--is-ancestor', tip, 'refs/remotes/origin/main']).then(() => true, () => false)) this.state.projects = {};
      await this.git(['checkout', '-q', '-f', '-B', 'main', 'refs/remotes/origin/main']);
      await this.git(['clean', '-fdxq']);
    } else {
      // nothing is there, so nothing was ever agreed on: all of this computer is new to it
      await this.git(['update-ref', '-d', 'refs/remotes/origin/main']);
      this.state.projects = {};
    }
  }

  /** False when another computer was first with sending: then it is done again on top of that. */
  private async round(): Promise<boolean> {
    await this.fetch();
    const open = await this.from.projects(), stayed: string[] = [], clash: typeof this.clash = [], jobs: { what: string; after: (() => Promise<void> | void)[] }[] = [], once = new Set<string>(), work: Unfinished[] = [];
    const job = (what: string) => { const after: (() => Promise<void> | void)[] = []; jobs.push({ what, after }); return after; };
    for (const { key } of open) {
      if (once.has(key)) continue;
      once.add(key);
      // the same project in two folders: the one that went along before goes on doing so, or what was thrown away in it would come back
      const all = open.filter((x) => x.key === key), p = all.find((x) => x.path === this.state.projects[key]?.path) ?? all[0]!;
      for (const x of all) if (x !== p) stayed.push(`the boards and drawings of ${x.path}, because the same project in ${p.path} goes along already`);
      // in another folder nothing of it was ever here, so what is missing wasn't thrown away
      const was = this.state.projects[p.key], seen: Seen = was?.path === p.path ? was : { path: p.path, digest: {} };
      this.state.projects[p.key] = seen;
      const to = join(this.clone, 'projects', dirOf(p.key));
      for (const paper of this.from.papers) this.paper(paper, p, seen, to, stayed, job(`${paper.called} of ${p.name}`));
      await this.drawings.round(p, seen, to, stayed, job(`the drawings of ${p.name}`));
      await this.cards(p, seen, to, stayed, clash, job(`the cards of ${p.name}`));
      work.push(...await this.from.unfinished(p.path, p.key).catch(() => []));
    }
    once.add(OWN);
    const mine = this.state.projects[OWN] ??= { path: '', digest: {} };
    for (const paper of this.from.own ?? []) this.paper(paper, { path: '', name: 'all your projects', key: OWN }, mine, join(this.clone, OWN), stayed, job(paper.called));
    // of a project that isn't open here anymore nothing is known, so nothing of it is thrown away there
    for (const key of Object.keys(this.state.projects)) if (!once.has(key)) delete this.state.projects[key];
    await this.computers(work);
    if (!this.state.on) return true;
    if (!existsSync(join(this.clone, 'README.md'))) saveFile(join(this.clone, 'README.md'), '# Your boards and drawings\n\nCairvio keeps your ideas boards, drawings, brands and cards here, so all your computers have them. Keep this project private.\nCairvio reads and writes it by itself. What was ever in it can be found back in its history.\n');
    await this.git(['add', '-A', '-f']);
    if ((await this.git(['status', '--porcelain'])).trim()) await this.git(['commit', '-q', '-m', `From ${this.computer.name}`]);
    const at = (ref: string) => this.git(['rev-parse', '-q', '--verify', ref]).then((t) => t.trim(), () => '');
    // also what a round before this one couldn't send
    if (await at('HEAD') !== await at('refs/remotes/origin/main')) {
      // getting and reading everything can take long, so it is asked again just before
      await onlyMine(this.ask, this.folder, this.state.on);
      try { await this.git(['push', '-q', 'origin', 'main:main'], this.clone, 30 * 60_000); } catch (e) { if (/fetch first|non-fast-forward|cannot lock ref/i.test(String((e as Error).message))) return false; throw e; }
    }
    this.state.tip = (await this.git(['rev-parse', 'HEAD'])).trim();
    // only now: what is there is safe, so what is here may follow
    this.failed = [];
    for (const { what, after } of jobs) try { for (const run of after) if (this.state.on) await run(); } catch { this.failed.push(what); }
    [this.stayed, this.clash] = [stayed, clash];
    this.save();
    return true;
  }

  private base(key: string, name: string) { return join(this.folder, 'base', dirOf(key), `${name}.json`); }

  private paper(paper: Paper<never>, p: { path: string; name: string; key: string }, seen: Seen, to: string, stayed: string[], after: (() => void)[]) {
    const { name, read, write, meet } = paper as unknown as Paper, file = join(to, `${name}.json`);
    let here: unknown;
    try { here = read(p.path); } catch { stayed.push(`${paper.called} of ${p.name}, because it can’t be read here`); return; }
    const there = existsSync(file) ? readJson<unknown>(file) : null;
    if (here === null && there === null) return;
    const broken = paper.broken?.(p.path) ?? 0, was = seen.digest[name] && (seen.broken?.[name] ?? 0) === broken ? readJson<unknown>(this.base(p.key, name)) : null;
    const both = here === null ? there : there === null ? here : meet(was, here, there), text = pretty(both), mine = here === null ? null : pretty(here);
    // both changed it: what was here is kept there as it was, also what one of the two wins
    const aside = was !== null && mine !== null && there !== null && ![mine, pretty(there)].includes(pretty(was)) && mine !== pretty(there) && mine !== text ? mine : null;
    const bad = (text === (there === null ? null : pretty(there)) ? null : secretIn(file, text)) ?? (aside && secretIn(file, aside));
    if (bad) { stayed.push(`${paper.called} of ${p.name}, because it holds what looks like ${bad}`); return; }
    saveFile(file, text);
    if (aside) saveFile(join(to, `${name}-before.json`), aside);
    after.push(() => {
      // changed here meanwhile: the next round joins that too, from what both had before
      const now = read(p.path);
      if ((now === null ? null : pretty(now)) !== mine) { this.again = true; return; }
      if (text !== mine) write(p.path, both);
      saveFile(this.base(p.key, name), text);
      seen.digest[name] = digest(text);
      if (broken) seen.broken = { ...seen.broken, [name]: broken };
    });
  }

  private async cards(p: { path: string; name: string; key: string }, seen: Seen, to: string, stayed: string[], clash: typeof this.clash, after: (() => Promise<void> | void)[]) {
    const file = join(to, 'cards.json'), here = await this.from.cards.read(p.path).catch(() => undefined), there = await readFile(file, 'utf8').catch(() => null);
    if (here === undefined) { stayed.push(`the cards of ${p.name}, because they can’t be read here`); return; }
    if (here === null && (there === null || !await (this.from.cards.takes?.(p.path) ?? true))) return;
    const [h, t, was] = [here === null ? null : markOf(here), there === null ? null : markOf(there), seen.digest.cards];
    if (h === t) { after.push(async () => { seen.digest.cards = h!; }); return; }
    if (h === null || (h === was && t !== null)) {
      if (seen.aside && here !== null) saveFile(join(to, 'cards-before.json'), here);
      after.push(async () => { if (await this.from.cards.read(p.path) !== here) { this.again = true; return; } await this.from.cards.write(p.path, there!); seen.digest.cards = t!; delete seen.aside; });
      return;
    }
    // two cards can have got the same number on two computers, and plans name them by it: so the person says which ones count
    if (t !== null && t !== was) { clash.push({ path: p.path, name: p.name }); return; }
    const bad = secretIn(file, here!);
    if (bad) { stayed.push(`the cards of ${p.name}, because they hold what looks like ${bad}`); return; }
    saveFile(file, here!);
    after.push(async () => { seen.digest.cards = h; });
  }

  /** Says what isn't online yet of this computer, and reads what the others said. */
  private async computers(work: Unfinished[]) {
    const all = join(this.clone, 'computers'), own = `${this.computer.id}.json`, was = readJson<Computer>(join(all, own));
    // the time alone is news once an hour
    if (!was || JSON.stringify(was.work) !== JSON.stringify(work) || Date.now() - was.at > 3600_000) saveFile(join(all, own), pretty({ name: this.computer.name, at: Date.now(), work } satisfies Computer));
    this.others = (await readdir(all)).filter((f) => f.endsWith('.json') && f !== own).flatMap((f) => { const c = readJson<Computer>(join(all, f)); return c && Array.isArray(c.work) ? c.work.map((w) => ({ ...w, computer: c.name, at: c.at })) : []; });
  }
}
