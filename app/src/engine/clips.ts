import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What a game engine shows of something, kept until that something changes. One film is made at a time: each one asks a lot of the computer. */

export interface Kept<T> { /** Where its files stand. */ folder: string; what: T; at: number }
export interface Held<T> { state: 'ready' | 'making' | 'none'; /** There can be an older one, also while a new one is made. */ kept?: Kept<T>; old?: true; why?: string }

/** So many things keep a film. */
const MOST = 200;
/** After this long a film that failed is tried once more: the reason can be gone, such as an engine that wasn't there. */
const AGAIN = 60_000;
const mark = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 24);
const json = <T>(path: string): T | null => { try { return JSON.parse(readFileSync(path, 'utf8')) as T; } catch { return null; } };

export class Clips {
  private line: Promise<unknown> = Promise.resolve();
  /** How to make each film that waits or is being made. */
  private going = new Map<string, (into: string) => Promise<unknown>>();
  private failed = new Map<string, { why: string; at: number }>();
  /** `folder`: its own, in what the program keeps. */
  constructor(private readonly folder: string) {}

  /**
   * What there is of `id` now. `facts`: everything the film depends on; when one of them differs a new film is made, and the older one is given
   * until that is there. `make` puts its files in the folder it gets. Two things with the same facts share one film.
   */
  keep<T>(id: string, facts: unknown, make: (into: string) => Promise<T>): Held<T> {
    const key = mark(facts), now = this.read<T>(key);
    if (now) { this.point(id, key); return { state: 'ready', kept: now }; }
    const last = this.last<T>(id), older = last ? { kept: last, old: true as const } : {}, failed = this.failed.get(key);
    if (failed && Date.now() - failed.at < AGAIN) return { state: 'none', why: failed.why, ...older };
    // the one asked for last knows where the files are now: they can have moved while this waited
    const waits = this.going.has(key);
    this.going.set(key, make);
    if (!waits) {
      this.line = this.line.then(async () => {
        const making = join(this.folder, `.making-${key}`);
        try {
          rmSync(making, { recursive: true, force: true });
          mkdirSync(making, { recursive: true });
          const how = this.going.get(key)!;
          const what = await how(making).catch((e: unknown) => { const now = this.going.get(key)!; if (now === how) throw e; return now(making); });
          writeFileSync(join(making, 'clip.json'), JSON.stringify({ what, at: Date.now() }));
          rmSync(join(this.folder, key), { recursive: true, force: true });
          renameSync(making, join(this.folder, key));
          this.failed.delete(key);
          this.point(id, key);
        } catch (e) { this.failed.set(key, { why: e instanceof Error ? e.message : String(e), at: Date.now() }); } finally {
          try { rmSync(making, { recursive: true, force: true }); } catch { /* still held, and it is made anew each time */ }
          this.going.delete(key);
        }
      });
    }
    return { state: 'making', ...older };
  }
  /** The film `id` had last, whatever changed since. */
  last<T>(id: string): Kept<T> | null { const key = this.ids()[mark(id)]; return key ? this.read<T>(key) : null; }

  private read<T>(key: string): Kept<T> | null {
    const folder = join(this.folder, key), got = json<{ what: T; at: number }>(join(folder, 'clip.json'));
    return got ? { folder, ...got } : null;
  }
  private ids(): Record<string, string> { return json(join(this.folder, 'ids.json')) ?? {}; }
  private point(id: string, key: string) {
    const ids = this.ids(), was = ids[mark(id)];
    if (was === key) return;
    delete ids[mark(id)];
    ids[mark(id)] = key;
    // what was asked for longest ago goes first
    const gone = Object.keys(ids).slice(0, -MOST).map((k) => { const old = ids[k]!; delete ids[k]; return old; });
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(join(this.folder, 'ids.json'), JSON.stringify(ids));
    for (const old of [was, ...gone]) if (old && !Object.values(ids).includes(old)) try { rmSync(join(this.folder, old), { recursive: true, force: true }); } catch { /* an old film more does no harm */ }
  }
}
