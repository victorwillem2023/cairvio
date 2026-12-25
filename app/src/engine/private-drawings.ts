import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Drawing } from '../shared/types';
import { isMedia, secretIn } from './keys-sent';
import { readJson } from './online';
import { moveHeld, saveFile } from './save';

/** GitHub refuses a file over 100 MB. */
const LARGEST = 95 << 20;
const ID = /^[\da-f-]{36}$/;
export const digest = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
export const pretty = (v: unknown) => `${JSON.stringify(v, null, 1)}\n`;
const names = async (at: string): Promise<string[]> => (await readdir(at, { recursive: true, withFileTypes: true }).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return []; throw e; }))
  .filter((f) => f.isFile() && !f.name.endsWith('.next')).map((f) => join(f.parentPath, f.name).slice(at.length + 1).replaceAll('\\', '/')).sort();

/** A drawing without what belongs to one computer or one moment. */
const bare = ({ doing: _doing, ...d }: Drawing): Drawing => ({ ...d, project: '', rounds: d.rounds.map((r) => ({ ...r, versions: r.versions.map(({ back: _back, ...v }) => v) })) });

/** What a computer and the private place agreed on for one project. */
export interface Seen { path: string; /** For each paper, the damaged one that was counted with. */ broken?: Record<string, number>; digest: Record<string, string>; /** The cards here go aside there before the other ones take their place. */ aside?: true }
export interface DrawingsHere { folder: string; list(path: string): Drawing[]; busy(id: string): boolean; /** The person threw it away. */ thrown(id: string): boolean; /** Something here still waits for the person to pick from it, so it stays until then. */ needed(id: string): boolean; /** Puts what was just written to its folder in the list. */ take(d: Drawing): void; drop(id: string): void }

/** The drawings of a project, with all their files, between this computer and the private place. */
export class PrivateDrawings {
  /** A film isn't read again while it is the same. */
  private readonly prints = new Map<string, string>();
  constructor(private readonly folder: string, private readonly here: DrawingsHere, private readonly again: () => void, /** The computer that sent what stands there now. */ private readonly whose: (at: string) => Promise<string>) {}

  /** The files of a drawing with a mark for each, without those that are too large to send. */
  private async files(at: string, own?: string): Promise<{ files: Map<string, string>; large: boolean }> {
    const files = new Map<string, string>();
    let large = false;
    for (const f of await names(at)) {
      if (f === 'drawing.json' && own !== undefined) { files.set(f, digest(own)); continue; }
      const path = join(at, f), s = await stat(path), mark = `${path} ${s.size} ${s.mtimeMs}`;
      if (s.size > LARGEST) { large = true; continue; }
      let print = this.prints.get(mark);
      if (!print) this.prints.set(mark, print = digest(await readFile(path)));
      files.set(f, print);
    }
    return { files, large };
  }

  /** All drawings of one project. What it does here waits in `after`, until what is there is safe. */
  async round(p: { path: string; name: string; key: string }, seen: Seen, to: string, stayed: string[], after: (() => Promise<void> | void)[]) {
    const { folder, list, busy, thrown, needed, take, drop } = this.here, here = new Map(list(p.path).map((d) => [d.id, d])), all = join(to, 'drawings');
    const there = new Set((await readdir(all, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && ID.test(d.name)).map((d) => d.name));
    const sum = (files: Map<string, string>) => digest(JSON.stringify([...files]));
    const copy = async (from: string, files: Iterable<string>, into: string) => { for (const f of files) saveFile(join(into, f), await readFile(join(from, f))); };
    /** What came from there, on this computer, under this name. */
    const arrive = async (id: string, as: string, files: Map<string, string>, text: string, still?: () => Promise<boolean>) => {
      const from = join(all, id), into = join(folder, as), next = join(this.folder, 'coming', as), old = join(this.folder, 'going', as);
      const d = { ...JSON.parse(text) as Drawing, id: as, project: p.path };
      for (const x of [next, old]) await rm(x, { recursive: true, force: true });
      await copy(from, [...files.keys()].filter((f) => f !== 'drawing.json'), next);
      saveFile(join(next, 'drawing.json'), JSON.stringify(d, null, 2));
      const has = existsSync(into) ? await names(into) : [], small = has.length ? (await this.files(into)).files : new Map<string, string>();
      // looked at again now that all of it is ready: the person can have gone on drawing meanwhile. From here on nothing waits
      if (still && !await still()) return false;
      mkdirSync(folder, { recursive: true }); mkdirSync(dirname(old), { recursive: true });
      if (has.length) moveHeld(into, old);
      try { moveHeld(next, into); } catch (e) { if (has.length) moveHeld(old, into); throw e; }
      // too large to be there: it stays with the drawing here
      for (const f of has) if (!small.has(f)) { mkdirSync(dirname(join(into, f)), { recursive: true }); moveHeld(join(old, f), join(into, f)); }
      take(d);
      await rm(old, { recursive: true, force: true }).catch(() => undefined);
      return true;
    };
    // no drawing left of any project, and nobody threw these away: then the folder was lost, and they come back
    const known = Object.keys(seen.digest).filter((k) => k.startsWith('drawing ')).map((k) => k.slice(8)), lost = known.some((id) => !thrown(id)) && !(await readdir(folder).catch(() => [])).some((f) => ID.test(f));
    for (const id of new Set([...here.keys(), ...there])) {
      const mark = `drawing ${id}`, stands = () => existsSync(join(folder, id, 'drawing.json')), at = join(folder, id), from = join(all, id);
      let d = here.get(id);
      if (d && busy(id)) continue;
      // in the list, and its files are gone: that is no change to send, so what is there comes back
      const was = lost || (d && !stands()) ? undefined : seen.digest[mark];
      if (d && !stands()) d = undefined;
      else if (!d && stands()) {
        // it stands here, so it wasn't thrown away: it can't be read now, or couldn't when Cairvio started, or it is of this project in another folder
        const kept = readJson<Drawing>(join(at, 'drawing.json'));
        if (!kept) { stayed.push(`a drawing of ${p.name} that can’t be read here`); continue; }
        if (kept.project !== p.path && existsSync(kept.project)) continue;
        d = { ...kept, project: p.path };
        saveFile(join(at, 'drawing.json'), JSON.stringify(d, null, 2));
        take(d);
      }
      const own = d && pretty(bare(d)), mine = d && await this.files(at, own), theirs = there.has(id) ? await this.files(from) : undefined;
      const [h, t] = [mine && sum(mine.files), theirs && sum(theirs.files)];
      const settle = (now: string | undefined) => { if (now) seen.digest[mark] = now; else delete seen.digest[mark]; };
      const unchanged = async () => { const e = list(p.path).find((x) => x.id === id); return !busy(id) && (e && stands() ? sum((await this.files(at, pretty(bare(e)))).files) : undefined) === h; };
      if (mine?.large) stayed.push(`a film or file of over 95 MB in the drawing “${d!.name}”`);
      if (h === t) { after.push(() => settle(h)); continue; }
      if (h === undefined && t === was) { await rm(from, { recursive: true, force: true }); after.push(() => settle(undefined)); continue; }
      if (t === undefined && h === was) {
        if (needed(id)) continue;
        after.push(async () => { if (await unchanged()) { drop(id); settle(undefined); } else this.again(); }); continue; }
      const text = theirs && await readFile(join(from, 'drawing.json'), 'utf8').catch(() => null);
      if (theirs && !text) continue; // not whole there: leave both alone
      if (h === undefined || (h === was && t !== undefined)) { after.push(async () => { if (await arrive(id, id, theirs!.files, text!, unchanged)) settle(t); else this.again(); }); continue; }
      let bad: string | null = null;
      for (const f of mine!.files.keys()) if (!isMedia(f)) bad ??= secretIn(f, f === 'drawing.json' ? own! : await readFile(join(at, f), 'utf8'));
      if (bad) { stayed.push(`the drawing “${d!.name}”, because it holds what looks like ${bad}`); continue; }
      // changed on both: the other one gets a name of its own, beside this one, on every computer
      if (theirs && t !== was) {
        const next = randomUUID(), called = `${d!.name} (from ${await this.whose(from)})`, other = pretty({ ...JSON.parse(text!) as Drawing, id: next, name: called });
        await copy(from, theirs.files.keys(), join(all, next));
        saveFile(join(all, next, 'drawing.json'), other);
        const files = (await this.files(join(all, next))).files;
        after.push(async () => { await arrive(next, next, files, other); seen.digest[`drawing ${next}`] = sum(files); });
      }
      await rm(from, { recursive: true, force: true });
      await copy(at, [...mine!.files.keys()].filter((f) => f !== 'drawing.json'), from);
      saveFile(join(from, 'drawing.json'), own!);
      after.push(() => settle(h));
    }
  }
}
