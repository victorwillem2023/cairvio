import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { app, dialog, type BrowserWindow } from 'electron';
import { COVERS } from '../engine/covered';
import { withShelf } from '../engine/pointed';
import { firstCardWords } from '../engine/quick';
import { firstCardStackHint } from '../engine/stack-page';
import type { Starts } from '../engine/starting';
import type { Store } from '../engine/store';
import { isSettled } from '../shared/quick';
import { isGoal } from '../shared/scout';
import { NO_OTHERS } from '../shared/starting';
import type { About, Card, CodePlace, Feel, Heard, MadeHow, QuickWay, Start, StartTool } from '../shared/types';
import { madeWith } from '../shared/ways';
import type { Fitting } from './fitting';
import type { handleLoose } from './storm-loose';
import { madeOf } from './ways';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface AgainTools {
  copies: (s: Start) => { key: string; into: string }[];
  bring: (s: Start) => Promise<((session: string) => string) | null>;
}
interface Needs {
  starts: () => Starts;
  store: () => Store;
  win: () => BrowserWindow | null;
  fitting: () => Fitting | undefined;
  /** What a plugin can start a project in, now. */
  startTools: () => Promise<StartTool[]>;
  again: AgainTools;
  demo: boolean;
  known: (path: string) => string;
  mayChange: (path: string) => string;
  /** Lets a start know the wall it comes from. */
  fromBoard: ReturnType<typeof handleLoose>['from'];
  /** Throws away the examples of a start that is gone. */
  tidy: () => void;
  start: (project: string, text: string, card: Card | null, title?: string, send?: (id: string) => string) => string;
}

const kindOf = (v: unknown) => (v === 'game' || v === 'app' ? v : undefined);
/** A Godot project never starts without the person's yes to “May Cairvio add this?”. */
const noUnaskedGodot = (words: string, heard: Heard | undefined, made: MadeHow | undefined): MadeHow | undefined =>
  made ?? (madeWith({ words, ...(heard ? { heard } : {}) }) === 'godot' ? { with: 'code', add: [] } : undefined);
function registerStartingFlow(handle: Handle, n: Needs, newIn: () => string): void {
  const { starts, fitting } = n;
  const made = async (m: unknown) => madeOf(m, (m as { start?: unknown } | null | undefined)?.start ? await n.startTools() : []);
  handle('starting', () => starts().list());
  // what was understood is there before anything is decided with it; pressed too soon, it waits for that a moment
  handle('starting-understand', (words: string) => starts().heard.soon(String(words)));
  handle('starting-begin', async (words: string, board?: string, picked?: unknown, kind?: unknown) => { const pickedHow = await made(picked); await starts().heard.soon(String(words)); const how = noUnaskedGodot(String(words), starts().heard.known(String(words)), pickedHow); return n.fromBoard(board, (given) => starts().begin(words, given, how, kindOf(kind))); });
  handle('starting-board', (id: string, words: string) => { const key = starts().get(id).board?.key; if (key) n.fromBoard(key, (given) => { starts().board(id, words, given!); return id; }); });
  handle('starting-choose', (id: string, choice: string, answer: string | null) => starts().choose(id, String(choice), answer));
  handle('starting-again', (id: string, keys: unknown) => starts().again(id, Array.isArray(keys) ? keys.map(String) : null));
  handle('starting-look-back', (id: string) => starts().lookBack(id));
  handle('starting-scout', (id: string, goal: unknown, anew?: boolean) => { if (!isGoal(goal)) throw Error('Say first why you make it.'); starts().scout(id, goal, anew === true); });
  handle('starting-scout-stop', (id: string) => starts().scoutStop(id));
  handle('starting-twist', (id: string, num: unknown) => starts().twist(id, typeof num === 'number' ? num : null));
  handle('starting-players', (id: string) => starts().players.read(id));
  handle('starting-players-stop', (id: string) => starts().players.stop(id));
  handle('starting-lesson', (id: string, lesson: string, on: unknown) => starts().players.take(id, String(lesson), on === true));
  handle('starting-feel', (id: string, feel: Feel | null) => starts().feel(id, feel));
  handle('starting-unweighed', (id: string) => starts().unweighed(id));
  handle('starting-quick', async (words: string, board?: string, picked?: unknown, kind?: unknown) => { const pickedHow = await made(picked); await starts().heard.soon(String(words)); const how = noUnaskedGodot(String(words), starts().heard.known(String(words)), pickedHow); return n.fromBoard(board, (given) => starts().quick(words, newIn(), given, how, kindOf(kind))); });
  handle('starting-quick-on', (id: string) => starts().quickOn(id));
  handle('starting-another', (id: string, asked: string, from?: string) => starts().another(id, asked, from));
  handle('starting-build-on', (id: string, session: string) => starts().buildOn(id, session));
  handle('starting-unlooked', (id: string) => starts().unlooked(id));
  handle('starting-play-on', (id: string) => starts().playOn(id));
  handle('starting-settle', (id: string, item: string, choice: unknown) => starts().settle(id, String(item), choice));
  handle('starting-way', (id: string, way: QuickWay) => starts().way(id, way));
  handle('starting-go-on', async (id: string) => {
    await starts().goOn(id);
    const s = starts().get(id);
    if (s.path && s.quick?.end) void fitting()?.look(s.path, 'start', s.words);
  });
  handle('starting-answer', (id: string, q: About, answer: string | null) => starts().answer(id, q, answer));
  handle('starting-stack', async (id: string, picked?: unknown) => starts().stack(id, picked === null ? null : (await made(picked)) ?? null));
  handle('starting-say', (id: string, text: string) => starts().say(id, text));
  handle('starting-redo', (id: string) => starts().redo(id));
  handle('starting-looks', (id: string, why?: string) => starts().looks(id, String(why ?? '')));
  handle('starting-brief', (id: string, brief: unknown) => starts().brief(id, brief));
  handle('starting-pick', (id: string, version: string) => starts().pick(id, version));
  handle('starting-agree', (id: string) => starts().agree(id));
  handle('starting-drop', (id: string) => { starts().drop(id); n.tidy(); });
}

/** The folder new projects go in: beside the one the person worked on last, unless they chose another. */
export function newIn(store: Store): string {
  const first = store.projectPaths.find((p) => existsSync(p));
  return store.newIn ?? (first ? dirname(first) : app.getPath('documents'));
}

/** New-project starting flow and project code/board place endpoints. */
export function handleStarting(handle: Handle, n: Needs): void {
  const into = () => newIn(n.store());
  registerStartingFlow(handle, n, into);

  handle('starting-where', async (pick: boolean) => {
    const w = n.win(), picked = pick && w && await dialog.showOpenDialog(w, { properties: ['openDirectory', 'createDirectory'], title: 'Where do new projects go?', defaultPath: into() });
    if (picked && picked.filePaths[0]) n.store().newIn = picked.filePaths[0];
    return into();
  });
  handle('starting-make', async (id: string, name: string, place: CodePlace, made?: unknown) => {
    const s0 = n.starts().get(id), how = madeOf(made, (made as { start?: unknown } | null | undefined)?.start ? await n.startTools() : []), was = s0.path;
    if (!was && madeWith(how ? { ...s0, made: how } : s0) === 'godot' && (how ?? s0.made)?.with !== 'godot') throw Error('Say first whether Cairvio may add Godot.');
    await n.starts().make(id, name, into(), place, how);
    const s = n.starts().get(id);
    // the project is there either way
    if (s.path && !was) try { n.starts().copying(id, n.again.copies(s)); } catch { /* then its files come as they are */ }
    if (s.path && !was) void n.fitting()?.look(s.path, 'start', [s.words, s.brief?.for, s.brief?.good].filter(Boolean).join('. '));
  });
  handle('starting-build', async (id: string, card: number) => {
    const s = n.starts().get(id), c = s.cards?.[card];
    if (!s.path || !isSettled(s) || !c) throw Error('This card isn’t there anymore.');
    const at = c.session ?? c.covered;
    if (at && n.store().sessions.some((x) => x.id === at)) return at;
    // a version that was kept has in it what it used of their other projects
    const bring = s.quick?.end?.way === 'repair' ? null : await n.again.bring(s);
    // it could be pressed twice while that was laid ready
    const twice = n.starts().get(id).cards?.[card]?.session;
    if (twice && n.store().sessions.some((x) => x.id === twice)) return twice;
    const { end, versions = [] } = s.quick ?? {}, example = versions.find((v) => v.session === end?.session);
    const words = end && example ? firstCardWords(c.title, end.way, example) : `/work Build “${c.title.replace(/[“”\s]+/g, ' ').trim()}”, one of the “First cards” in docs/PRODUCT.md of this new project. It has no number on the board. ${COVERS} ${firstCardStackHint(s)} The screen I picked is docs/design/first-screen.html, ${NO_OTHERS} The project isn’t on GitHub yet, so show me the plan here.`;
    const session = n.start(s.path, words, null, c.title, bring ? (of) => withShelf(words, bring(of)) : undefined);
    n.starts().started(id, card, session);
    return session;
  });
}
