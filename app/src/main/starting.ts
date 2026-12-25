import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { app, dialog, type BrowserWindow } from 'electron';
import { invalidateCards } from '../engine/cards';
import { placeOf, servicesOf, setPlace, type Ask } from '../engine/places';
import { withShelf } from '../engine/pointed';
import { firstCardWords } from '../engine/quick';
import type { Starts } from '../engine/starting';
import type { Store } from '../engine/store';
import { isSettled } from '../shared/quick';
import { isGoal } from '../shared/scout';
import { NO_OTHERS } from '../shared/starting';
import type { About, Card, CodePlace, QuickWay, Start } from '../shared/types';
import type { Fitting } from './fitting';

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
  again: AgainTools;
  ownProgram: Ask;
  demo: boolean;
  known: (path: string) => string;
  mayChange: (path: string) => string;
  clearAdvice: () => void;
  start: (project: string, text: string, card: Card | null, title?: string, send?: (id: string) => string) => string;
}

function registerStartingFlow(handle: Handle, n: Needs, newIn: () => string): void {
  const { starts, fitting } = n;
  handle('starting', () => starts().list());
  handle('starting-begin', (words: string) => starts().begin(words));
  handle('starting-choose', (id: string, choice: string, answer: string | null) => starts().choose(id, String(choice), answer));
  handle('starting-again', (id: string, keys: unknown) => starts().again(id, Array.isArray(keys) ? keys.map(String) : null));
  handle('starting-look-back', (id: string) => starts().lookBack(id));
  handle('starting-scout', (id: string, goal: unknown, anew?: boolean) => { if (!isGoal(goal)) throw Error('Say first why you make it.'); starts().scout(id, goal, anew === true); });
  handle('starting-scout-stop', (id: string) => starts().scoutStop(id));
  handle('starting-twist', (id: string, num: unknown) => starts().twist(id, typeof num === 'number' ? num : null));
  handle('starting-unweighed', (id: string) => starts().unweighed(id));
  handle('starting-quick', (words: string) => starts().quick(words, newIn()));
  handle('starting-quick-on', (id: string) => starts().quickOn(id));
  handle('starting-another', (id: string, asked: string) => starts().another(id, asked));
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
  handle('starting-say', (id: string, text: string) => starts().say(id, text));
  handle('starting-looks', (id: string, why?: string) => starts().looks(id, String(why ?? '')));
  handle('starting-brief', (id: string, brief: unknown) => starts().brief(id, brief));
  handle('starting-pick', (id: string, version: string) => starts().pick(id, version));
  handle('starting-agree', (id: string) => starts().agree(id));
  handle('starting-drop', (id: string) => starts().drop(id));
}

/** New-project starting flow and project code/board place endpoints. */
export function handleStarting(handle: Handle, n: Needs): void {
  const newIn = () => {
    const first = n.store().projectPaths.find((p) => existsSync(p));
    return n.store().newIn ?? (first ? dirname(first) : app.getPath('documents'));
  };
  registerStartingFlow(handle, n, newIn);

  handle('starting-where', async (pick: boolean) => {
    const w = n.win(), picked = pick && w && await dialog.showOpenDialog(w, { properties: ['openDirectory', 'createDirectory'], title: 'Where do new projects go?', defaultPath: newIn() });
    if (picked && picked.filePaths[0]) n.store().newIn = picked.filePaths[0];
    return newIn();
  });
  handle('starting-make', async (id: string, name: string, place: CodePlace) => {
    const was = n.starts().get(id).path;
    await n.starts().make(id, name, newIn(), place);
    const s = n.starts().get(id);
    if (s.path && !was) try { n.starts().copying(id, n.again.copies(s)); } catch { /* then its files come as they are */ }
    if (s.path && !was) void n.fitting()?.look(s.path, 'start', [s.words, s.brief?.for, s.brief?.good].filter(Boolean).join('. '));
  });
  handle('places-services', async () => (await servicesOf(n.ownProgram, app.getPath('userData'))).map(({ cards, ...s }) => ({ ...s, ...(cards && !n.demo ? { cards } : {}) })));
  handle('places', (project: string) => placeOf(n.ownProgram, n.known(project)));
  handle('places-save', async (project: string, place: CodePlace) => { await setPlace(n.ownProgram, n.mayChange(project), n.demo ? { ...place, cards: 'cairvio' } : place); invalidateCards(project); n.clearAdvice(); return placeOf(n.ownProgram, project); });
  handle('starting-build', async (id: string, card: number) => {
    const s = n.starts().get(id), c = s.cards?.[card];
    if (!s.path || !isSettled(s) || !c) throw Error('This card isn’t there anymore.');
    if (c.session && n.store().sessions.some((x) => x.id === c.session)) return c.session;
    const bring = s.quick?.end?.way === 'repair' ? null : await n.again.bring(s);
    const twice = n.starts().get(id).cards?.[card]?.session;
    if (twice && n.store().sessions.some((x) => x.id === twice)) return twice;
    const { end, versions = [] } = s.quick ?? {}, example = versions.find((v) => v.session === end?.session);
    const words = end && example ? firstCardWords(c.title, end.way, example) : `/work Build “${c.title.replace(/[“”\s]+/g, ' ').trim()}”, one of the “First cards” in docs/PRODUCT.md of this new project. It has no number on the board. The screen I picked is docs/design/first-screen.html, ${NO_OTHERS} The project isn’t on GitHub yet, so show me the plan here.`;
    const session = n.start(s.path, words, null, c.title, bring ? (of) => withShelf(words, bring(of)) : undefined);
    n.starts().started(id, card, session);
    return session;
  });
}
