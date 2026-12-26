import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dropPart, isSeen, newer, readPart, shelfOf } from '../../../src/parts.mjs';
import { sharePart } from '../../../src/parts-share.mjs';
import { followStudio, setStudio, studioOf } from '../../../src/studio.mjs';
import { followRules } from '../../../src/studio-rules.mjs';
import type { Clips } from '../engine/clips';
import { clipOf, keepEffectHow, makeEffectHow, methodOf, takeEffectHow, type Filmer } from '../engine/effects';
import { godotIn } from '../engine/engine';
import { apart, dropLaid, keepLaid, laidIn, laidNow, makeHow, makeSystemHow, shelfNow, takeHow, takeLooseHow, takenBy, takeSystemHow } from '../engine/parts';
import { withShelf } from '../engine/pointed';
import { practiceShelf } from '../engine/practice-parts';
import type { ClipHow } from '../shared/clip';
import type { PartsNow, Project, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  home: string; notes: string; demo: boolean; known: (project: string) => string; mayChange: (project: string) => string;
  projects: () => Project[]; sessions: () => SessionInfo[]; start: (project: string, words: string, title: string, send: (id: string) => string) => string;
  /** Sessions that copy a find, also of another project, and what came of them. */
  /** Shows effects and materials as Godot does. `script`: what an agent films one with. */
  films?: Filmer & { clips: Clips; script: string };
  /** Asks the person for the folder of their studio. */
  pickStudio?: () => Promise<string | null>;
  onRules?: () => Promise<unknown>;
  making?: () => Set<string>; settled?: (session: string, kept: boolean, name: string) => void;
}

interface Studio { home: string; known: Needs['known']; now: (project: string) => Promise<PartsNow>; pickStudio: () => Promise<string | null>; follow: () => Promise<void>; onRules: () => Promise<unknown>; there: () => void }
/** Only the person's own press shares a part, or says where their studio keeps them. */
function handleStudio(handle: Handle, { home, known, now, pickStudio, follow, onRules, there }: Studio) {
  handle('part-share', async (project: string, name: string) => { known(project); await sharePart(home, name); there(); return now(project); });
  handle('parts-studio', async (project: string, off?: boolean) => {
    known(project);
    const folder = off === true ? null : await pickStudio();
    if (off === true || folder) { await setStudio(home, folder); if (folder) await follow(); else await onRules(); }
    return now(project);
  });
}

/** The parts of apps that are kept for every app. Only the person's own press puts one on the shelf or takes it off. */
export function handleParts(handle: Handle, { home, notes, demo, known, mayChange, projects, sessions, start, films, pickStudio = async () => null, onRules = () => followRules(home), making = () => new Set(), settled = () => undefined }: Needs) {
  if (demo) practiceShelf(home);
  const of = (project: string) => { const also = making(); return sessions().filter((s) => s.project === project || also.has(s.id)); };
  let reached = false;
  const now = async (project: string): Promise<PartsNow> => ({ ...(studioOf(home) ? { studio: { folder: studioOf(home)!, there: reached } } : {}), shelf: await shelfNow(home, demo ? projects().filter((p) => p.path === project) : projects()), laid: laidNow(home, notes, of(project)), ...(godotIn(project) ? { godot: true as const } : {}) });
  /** A drive can take long to say that it isn't there. Then the page goes on with what it has. */
  const follow = async () => { void onRules(); reached = await Promise.race([followStudio(home).then(Boolean, () => false), new Promise<boolean>((r) => { setTimeout(() => r(false), 4000).unref(); })]); };
  const said = (words: unknown) => String(words ?? '').trim().slice(0, 2000);

  handle('parts', async (project: string) => { known(project); if (studioOf(home)) await follow(); return now(project); });
  handleStudio(handle, { home, known, now, pickStudio, follow, onRules, there: () => { reached = true; } });
  handle('parts-laid', (project: string) => laidNow(home, notes, of(known(project))));
  handle('part-use', async (project: string, name: string, where: string) => {
    const part = shelfOf(home).find((p) => p.name === name);
    if (!part) throw Error('This part isn’t on your shelf anymore.');
    const has = (await takenBy(mayChange(project)))[part.name], at = said(where);
    if (has && !newer(part.version, has.version)) throw Error('This app has it already.');
    // its name and not its title: these are the person's words, and a title can be a stranger's
    const what = part.system ? 'system' : part.kind && part.kind !== 'media' ? part.kind : 'part';
    const words = has ? `Bring the newer version of my ${what} “${part.name}” into this app` : `Use my ${what} “${part.name}” in this app`;
    return start(project, `${words}${at ? `: ${at}` : '.'}`, has ? `Renew ${part.name}` : `Use ${part.name}`, () => withShelf(`${words}${at ? `: ${at}` : '.'}`, part.system ? takeSystemHow(part.name, Boolean(part.mine)) : isSeen(part.kind) ? takeEffectHow(part.name, part.kind) : part.kind ? takeLooseHow(part.name, part.kind, Boolean(part.mine)) : takeHow(part.name)));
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
  handle('part-effect', (project: string, asked: string, fresh: boolean) => {
    const what = said(asked), web = methodOf(mayChange(project)) === 'gl_compatibility';
    if (!what) throw Error(fresh ? 'Say how it should look first.' : 'Say which effect or material first.');
    if (!films || !godotIn(project)) throw Error('There is no Godot game in this project.');
    const words = fresh ? `Make a new effect or material for my games in Godot: ${what}` : `Make a loose copy of an effect or a material of this game, for my other games: ${what}`;
    return start(project, words, `${fresh ? 'Make' : 'Keep'} an effect: ${what}`.slice(0, 80), (id) => {
      const folder = join(notes, id);
      mkdirSync(join(folder, 'part'), { recursive: true });
      return withShelf(words, (fresh ? makeEffectHow : keepEffectHow)(folder, films.script, web));
    });
  });
  handle('part-clip', async (project: string, which: { name?: unknown; id?: unknown }, how: ClipHow) => {
    const method = methodOf(known(project)), on = which?.name === undefined ? null : shelfOf(home).find((p) => p.name === which.name);
    const folder = on ? on.folder : which?.id === undefined ? '' : laidIn(notes, ...apart(which.id, of(project)));
    if (!films || !folder) throw Error('This part isn’t there anymore.');
    const part = on ?? readPart(folder);
    if (!isSeen(part.kind)) throw Error('Only an effect or a material has a film.');
    return clipOf(films.clips, films, on ? `shelf ${part.name}` : `laid ${String(which.id)}`, folder, part, method, how === 'day' ? 'day' : 'dark');
  });
  handle('part-keep', (project: string, id: string, print: string) => { keepLaid(home, notes, of(known(project)), id, print); settled(id.split('/')[0]!, true, id.split('/')[1]!); return now(project); });
  handle('part-no', (project: string, id: string) => { dropLaid(notes, of(known(project)), id); settled(id.split('/')[0]!, false, id.split('/')[1]!); return now(project); });
  handle('part-drop', (project: string, name: string) => { known(project); dropPart(home, name); return now(project); });
}
