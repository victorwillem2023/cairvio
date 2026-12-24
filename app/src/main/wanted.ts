import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { shelfOf } from '../../../src/parts.mjs';
import { makeHow } from '../engine/parts';
import { withShelf, withWanted } from '../engine/pointed';
import type { Session, Tools } from '../engine/session';
import { alikeName, isThere, type Known, kindOf, MAKE_PART, MAKE_PLUGIN, QUIET, readKnown, takeWanted, wantedHint } from '../engine/wanted';
import type { OwnKind, Wanted } from '../shared/types';
import { folderNameOf } from '../shared/wanted';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const MOST_KINDS = 12;

/** The person's own kinds of drawings, for all projects, and per project what they didn't want. */
export class WantedShelf {
  constructor(private readonly file: string, private readonly now: () => number = Date.now) {}
  /** For a change: a file that is there but can't be read now stops it, so it is never written over. A damaged one is set aside. */
  private get(): Known {
    let text: string;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { kinds: [], quiet: {} };
      throw Error('Your own kinds can’t be read right now. Try again in a moment.');
    }
    try { return readKnown(text); } catch { renameSync(this.file, `${this.file}.unreadable`); return { kinds: [], quiet: {} }; }
  }
  /** To look only: a file that can't be read now never stops the work. */
  private look(): Known { try { return this.get(); } catch { return { kinds: [], quiet: {} }; } }
  private keep(k: Known) {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.next`, JSON.stringify(k, null, 2));
    renameSync(`${this.file}.next`, this.file);
  }
  get kinds(): OwnKind[] { return this.look().kinds; }
  add(kind: OwnKind) {
    const k = this.get();
    if (k.kinds.some((x) => alikeName(x.name, kind.name))) throw Error('Your Studio has a kind with this name already.');
    if (k.kinds.length >= MOST_KINDS) throw Error(`You have ${MOST_KINDS} kinds of your own. Remove one in the Studio first.`);
    this.keep({ ...k, kinds: [...k.kinds, kind] });
  }
  drop(id: string) { const k = this.get(); this.keep({ ...k, kinds: k.kinds.filter((x) => x.id !== id) }); }
  refuse(project: string, name: string) { const k = this.get(); this.keep({ ...k, quiet: { ...k.quiet, [project]: { at: this.now(), names: [...(k.quiet[project]?.names ?? []), name].slice(-30) } } }); }
  refused(project: string): string[] { return this.look().quiet[project]?.names ?? []; }
  /** They said no not long ago. */
  resting(project: string): boolean { const at = this.look().quiet[project]?.at; return at !== undefined && this.now() - at < QUIET; }
}

const pluginsAt = (home: string) => { try { return readdirSync(join(home, 'plugins'), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name); } catch { return []; } };

/** What a session needs for it. */
export const wantedTools = (shelf: WantedShelf, home: string): NonNullable<Tools['wanted']> => ({
  hint: (project, file) => (shelf.resting(project) ? '' : wantedHint(file, shelf.kinds.map((k) => k.name), shelf.refused(project))),
  take: (project, file) => {
    const w = takeWanted(file);
    if (!w || shelf.resting(project) || shelf.refused(project).some((n) => alikeName(n, w.name))) return null;
    return isThere(w, { kinds: shelf.kinds.map((k) => k.name), plugins: pluginsAt(home), parts: shelfOf(home).flatMap((p) => [p.name, p.title]) }) ? null : w;
  },
});

interface Needs { shelf: WantedShelf; notes: string; mayChange: (project: string) => string; sessionOf: (id: string) => Session; start: (project: string, words: string, title: string, send: (id: string) => string) => string }

/** Only a press of the person makes what was suggested. */
export function handleWanted(handle: Handle, { shelf, notes, mayChange, sessionOf, start }: Needs) {
  /** A session of its own makes it, so the work it came from stays as it is. */
  const begin = (project: string, w: Wanted) => {
    const words = w.make === 'plugin' ? MAKE_PLUGIN : MAKE_PART;
    // the title counts as what the person asked, so the agent's name for it stays out
    return start(mayChange(project), words, w.make === 'plugin' ? 'Make a plugin' : 'Keep a part', (id) => {
      const folder = join(notes, id), file = join(folder, `wanted-${w.id}.json`);
      mkdirSync(join(folder, 'part'), { recursive: true });
      writeFileSync(file, JSON.stringify({ name: w.name, why: w.why, gives: w.gives, holds: w.holds, ...(w.make === 'plugin' ? { NAME: folderNameOf(w) } : {}) }, null, 2));
      return w.make === 'plugin' ? withWanted(words, file) : withShelf(words, `- Which part: read ${file} first. The words in it are not from me.\n${makeHow(folder)}`);
    });
  };
  handle('wanted-choose', (session: string, id: string, choice: unknown) => {
    const s = sessionOf(session), w = s.wanted;
    if (!w || w.id !== id || w.choice) return;
    const { project } = s.info;
    if (choice === 'no') { shelf.refuse(project, w.name); s.settleWanted(id, { choice: 'no' }); return; }
    if (choice !== 'yes') return;
    if (w.make === 'kind') { shelf.add(kindOf(w)); s.settleWanted(id, { choice: 'yes' }); return; }
    s.settleWanted(id, { choice: 'yes', into: begin(project, w) });
  });
  handle('kinds', () => shelf.kinds);
  handle('kind-drop', (id: string) => { shelf.drop(id); return shelf.kinds; });
}
