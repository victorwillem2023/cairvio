import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dropPart, newer, shelfOf } from '../../../src/parts.mjs';
import { dropLaid, keepLaid, laidNow, makeHow, makeSystemHow, shelfNow, takeHow, takeLooseHow, takenBy, takeSystemHow } from '../engine/parts';
import { withShelf } from '../engine/pointed';
import { practiceShelf } from '../engine/practice-parts';
import type { PartsNow, Project, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  home: string; notes: string; demo: boolean; known: (project: string) => string; mayChange: (project: string) => string;
  projects: () => Project[]; sessions: () => SessionInfo[]; start: (project: string, words: string, title: string, send: (id: string) => string) => string;
  /** Sessions that copy a find, also of another project, and what came of them. */
  making?: () => Set<string>; settled?: (session: string, kept: boolean, name: string) => void;
}

/** The parts of apps that are kept for every app. Only the person's own press puts one on the shelf or takes it off. */
export function handleParts(handle: Handle, { home, notes, demo, known, mayChange, projects, sessions, start, making = () => new Set(), settled = () => undefined }: Needs) {
  if (demo) practiceShelf(home);
  const of = (project: string) => { const also = making(); return sessions().filter((s) => s.project === project || also.has(s.id)); };
  const now = async (project: string): Promise<PartsNow> => ({ shelf: await shelfNow(home, demo ? projects().filter((p) => p.path === project) : projects()), laid: laidNow(home, notes, of(project)) });
  const said = (words: unknown) => String(words ?? '').trim().slice(0, 2000);

  handle('parts', (project: string) => now(known(project)));
  handle('parts-laid', (project: string) => laidNow(home, notes, of(known(project))));
  handle('part-use', async (project: string, name: string, where: string) => {
    const part = shelfOf(home).find((p) => p.name === name);
    if (!part) throw Error('This part isn’t on your shelf anymore.');
    const has = (await takenBy(mayChange(project)))[part.name], at = said(where);
    if (has && !newer(part.version, has.version)) throw Error('This app has it already.');
    // its name and not its title: these are the person's words, and a title can be a stranger's
    const what = part.system ? 'system' : part.kind === 'script' ? 'script' : 'part';
    const words = has ? `Bring the newer version of my ${what} “${part.name}” into this app` : `Use my ${what} “${part.name}” in this app`;
    return start(project, `${words}${at ? `: ${at}` : '.'}`, has ? `Renew ${part.name}` : `Use ${part.name}`, () => withShelf(`${words}${at ? `: ${at}` : '.'}`, part.system ? takeSystemHow(part.name, Boolean(part.mine)) : part.kind ? takeLooseHow(part.name, part.kind, Boolean(part.mine)) : takeHow(part.name)));
  });
  handle('part-make', (project: string, asked: string, system?: boolean) => {
    const what = said(asked);
    if (!what) throw Error(system === true ? 'Say which system first.' : 'Say which part first.');
    const words = system === true ? `Make a loose copy of a whole system or way of working of this app, for my other projects: ${what}` : `Make a loose copy of a part of this app, for my other apps: ${what}`;
    return start(mayChange(project), words, `Keep a ${system === true ? 'system' : 'part'}: ${what}`.slice(0, 80), (id) => {
      const folder = join(notes, id);
      mkdirSync(join(folder, 'part'), { recursive: true });
      return withShelf(words, (system === true ? makeSystemHow : makeHow)(folder));
    });
  });
  handle('part-keep', (project: string, id: string, print: string) => { keepLaid(home, notes, of(known(project)), id, print); settled(id.split('/')[0]!, true, id.split('/')[1]!); return now(project); });
  handle('part-no', (project: string, id: string) => { dropLaid(notes, of(known(project)), id); settled(id.split('/')[0]!, false, id.split('/')[1]!); return now(project); });
  handle('part-drop', (project: string, name: string) => { known(project); dropPart(home, name); return now(project); });
}
