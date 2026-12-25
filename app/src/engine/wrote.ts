import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './changes';
import { readKept, saveFile } from './save';
import { blocked } from './settings';
import { commit } from './starting';

const print = (project: string, file: string) => { try { return createHash('sha256').update(readFileSync(join(project, file))).digest('hex'); } catch { return ''; } };

/**
 * Which files a page wrote and didn't commit yet. Only those go along when the person leaves it: what somebody else is still working on in the
 * same folder is theirs. With `keptIn` it also knows this after the window was closed.
 */
export class Wrote {
  private all: Record<string, Record<string, string>> = {};
  constructor(private keptIn?: string) { this.read(); }
  in(file: string) { this.keptIn = file; this.read(); }
  private read() { if (this.keptIn) try { this.all = JSON.parse(readKept(this.keptIn) ?? '{}') as typeof this.all; } catch { /* damaged: then it begins again */ } }
  private keep() { if (this.keptIn) saveFile(this.keptIn, JSON.stringify(this.all)); }
  /** Right after they were written, or taken away. */
  add(project: string, files: string[]) { if (!files.length) return; Object.assign(this.all[project] ??= {}, Object.fromEntries(files.map((f) => [f, print(project, f)]))); this.keep(); }
  /** It still is as a page left it, and waits to be committed. */
  has(project: string, file: string) { const was = this.all[project]?.[file]; return Boolean(was) && was === print(project, file); }
  /** Commits what still is as the page left it, on main only: that is where a session begins. On another branch it waits. */
  async commit(project: string, says: string): Promise<void> {
    const of = this.all[project] ?? {};
    if (!Object.keys(of).length || !(await git(project, ['rev-parse', '--git-dir']).catch(() => '')) || await blocked(project)) return;
    const mine = Object.keys(of).filter((f) => of[f] === print(project, f));
    // git counts from the top of the repository, which can be higher than this project
    const top = (await git(project, ['rev-parse', '--show-prefix'])).replace(/\r?\n$/, '');
    const changed = !mine.length ? [] : (await git(project, ['status', '--porcelain', '--no-renames', '-z', '--untracked-files=all', '--', ...mine.map((f) => `:(literal)${f}`)])).split('\0').filter(Boolean)
      // one that is staged as removed is known to git already, and can't be added
      .flatMap((l) => (l.startsWith('D ') ? [] : [l.slice(3 + top.length)]));
    if (changed.length) await commit(project, changed, says);
    // what was written meanwhile stays for the next time
    for (const f of Object.keys(of)) if (of[f] === print(project, f) || !mine.includes(f)) delete of[f];
    this.keep();
  }
}
