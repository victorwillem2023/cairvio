import { mkdirSync, writeFileSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { askAdvice } from '../engine/advice';
import { screensOf } from '../engine/alike';
import { addCard, boardRepo, cardsHere, listCards } from '../engine/cards';
import { git, nameOf, namesIn } from '../engine/changes';
import { lookAtFirst, makeFirst } from '../engine/first';
import { twinOf } from '../engine/grow';
import { askHealth, rebuildCard, rebuildOf, STARTS, worse } from '../engine/health';
import { groupsOf, linkedRepos } from '../engine/linked';
import { MENU_TITLES, menusOf } from '../engine/menus';
import { withMeasured } from '../engine/pointed';
import { practiceBoard, practiceCard, practiceHealth } from '../engine/practice';
import { practiceMenus } from '../engine/practice-menus';
import { around, momentsOf, tryRule, wholeOf } from '../engine/shape';
import { shippedLately, takeBack } from '../engine/shipped';
import { splitOf } from '../engine/split';
import type { Starts } from '../engine/starting';
import type { Store } from '../engine/store';
import type { Studio } from '../engine/studio';
import { begunBy, practiceSuggested, toDraw } from '../engine/suggested';
import { lookAtSwitch, switchOn } from '../engine/switchon';
import type { BrowserWindow } from 'electron';
import type { Advice, Advised, Agent, Card, CardList, Linked, NewCard, PartCards, Phase, Picks, Project, Rule } from '../shared/types';
import type { Fitting } from './fitting';
import { approve } from './looser';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  store: () => Store;
  starts: () => Starts;
  studio: Studio;
  win: () => BrowserWindow | null;
  fitting: () => Fitting | undefined;
  program: string;
  notes: string;
  demo: boolean;
  known: (path: string) => string;
  mayChange: (path: string) => string;
  always: () => Agent[];
  ownCairvio: (cwd: string, args: string[]) => Promise<string>;
  cardsOf: (project: string) => Promise<CardList>;
  openRepo: (path: string) => Promise<Project>;
  start: (project: string, text: string, card: Card | null, title?: string, send?: (id: string) => string) => string;
}

/** A choice of board that can't be read is no reason to stop: the list of cards says so. */
export const ownBoard = (project: string) => { try { return cardsHere(project); } catch { return false; } };
const linesOf = (project: string, path: string) => git(project, ['show', `HEAD:${path}`]).then((t) => t.split('\n').filter((l) => l.trim()).length, () => 0);

function makeReviewer(n: Needs, measured: Map<string, { head: string; found: Promise<Advised[]> }>) {
  const { store, starts, program, demo, known } = n;
  const reviews = async (project: string): Promise<Advised[]> => {
    const proposals = join(known(project), 'docs', 'architecture', 'proposals');
    const written = await readdir(proposals).then((l) => Promise.all(l.map(async (f) => `${f} ${(await stat(join(proposals, f))).mtimeMs}`))).catch(() => []);
    const head = [await git(project, ['rev-parse', 'HEAD']).catch(() => ''), ...written].join('\n');
    const last = measured.get(project);
    if (last?.head === head) return last.found;
    const found = demo ? (starts().list().some((s) => s.path === project) ? Promise.resolve([]) : practiceHealth().then((all) => [...all, ...practiceSuggested(), ...practiceMenus])) : Promise.all([
      askHealth(project, program), twinOf(project).catch(() => []),
      splitOf(project, store().projects.filter((p) => p.path !== project)).catch(() => []),
      screensOf(project).catch(() => []), menusOf(project).catch(() => []),
    ]).then((all) => all.flat());
    measured.set(project, { head, found });
    found.catch(() => measured.delete(project));
    return found;
  };
  /** One at a time, and never one that was set aside and isn't clearly worse since. */
  const nextReview = async (project: string): Promise<Advised | null> => {
    const a = (await reviews(project)).find((r) => worse(r, store().aside(project, r.id)));
    if (!a) return null;
    if (a.do === 'decide') {
      const page = (await git(project, ['ls-files', 'docs/architecture/proposals'])).split('\n').find((f) => Number(/\/(\d+)-[^/]+\.md$/.exec(f)?.[1]) === a.proposal);
      return { ...a, ...(page ? { page } : {}) };
    }
    if (a.do !== 'review-part') return a;
    const near = await around(project, a.id).catch(() => null);
    const name = near?.name ?? (a.id.includes('/') ? nameOf(a.id, await namesIn(project)) : a.id);
    const rebuild = rebuildOf(a, near ? await linesOf(project, a.id) : 0, (near?.usedBy ?? []).reduce((m, u) => m + u.files.length, 0));
    return { ...a, title: a.kind === 'busy' ? `${name} is outgrowing its design` : `${name} keeps causing extra work`, ...(near ? { around: near } : {}), ...(rebuild ? { rebuild } : {}) };
  };
  return { reviews, nextReview };
}

function registerReviews(handle: Handle, n: Needs, advising: Map<string, Promise<Advice | null>>, measured: Map<string, { head: string; found: Promise<Advised[]> }>): void {
  const { store, studio, win, program, notes, demo, known, mayChange, start } = n;
  const { reviews, nextReview } = makeReviewer(n, measured);

  handle('review-next', nextReview);
  handle('review-later', async (project: string, id: string) => {
    const a = (await reviews(project)).find((r) => r.id === id);
    if (a) store().setAside(project, id, a);
    return nextReview(project);
  });
  handle('review-card', async (project: string, id: string) => {
    const a = await nextReview(project);
    if (a?.id !== id || !a.rebuild) throw Error('This is not up to date anymore. Open “What’s next” again.');
    const card = rebuildCard(a.around?.name ?? a.id, a);
    // on GitHub others see it, so an agent adds it where the person can follow that
    if (boardRepo(project) || !ownBoard(project)) { const session = start(project, `/idea ${card.body}`, null, `Add a card: ${card.title}`); store().setAside(project, id, a); return { session }; }
    await addCard(mayChange(project), program, { ...card, kind: 'feature' });
    advising.clear();
    store().setAside(project, id, a);
    return { next: await nextReview(project), cards: await listCards(project, program) };
  });
  handle('review-draw', async (project: string, id: string) => {
    const words = toDraw((await reviews(project)).find((r) => r.id === id) ?? ({} as Advised));
    if (!words) throw Error('This is not up to date anymore. Open “What’s next” again.');
    return studio.make(known(project), 'screen', words);
  });
  handle('review-start', async (project: string, id: string, other?: boolean): Promise<string | null> => {
    const a = (await reviews(project)).find((r) => r.id === id);
    if (!a) throw Error('This is not up to date anymore. Open “What’s next” again.');
    // Only the person can change the map, by clicking here; never an agent. They see it first.
    if (a.do === 'decide') { if (!demo && a.proposal !== undefined) await approve(win(), mayChange(project), a.proposal); measured.delete(project); return null; }
    const own = begunBy(a, other === true), words = own?.words ?? STARTS[a.do as keyof typeof STARTS];
    const name = a.do === 'review-part' && a.id.includes('/') ? nameOf(a.id, await namesIn(project)) : a.id;
    const started = start(project, words, null, own ? own.title : MENU_TITLES[a.do] ?? (a.do === 'review-part' ? `Review the design: ${name}` : a.do === 'review-map' ? 'Review the architecture' : a.do === 'first-map' ? 'Agree on the shape of the app' : a.do === 'one-home' ? 'Make two pieces one' : 'Bring the map back'), (session) => {
      if (!own && a.do !== 'review-part' && a.do !== 'one-home' && !a.spots) return words;
      const folder = join(notes, session); mkdirSync(folder, { recursive: true });
      const file = join(folder, `measured-${Date.now()}.json`);
      writeFileSync(file, JSON.stringify(a.spots ? { places: a.spots, measured: a.facts } : { part: a.id, measured: a.facts }, null, 2));
      return withMeasured(words, file);
    });
    store().setAside(project, id, a);
    return started;
  });
}

function registerLinkedAndShipped(handle: Handle, n: Needs, family: (project: string, under?: string) => Promise<Linked[]>): void {
  const { store, known, mayChange, always, ownCairvio, cardsOf, openRepo, start } = n;
  const oneOf = async (project: string, repo: string, under?: string) => {
    const all = await family(project, under), one = all.find((l) => l.repo === repo);
    if (!one) throw Error('This repo isn’t linked to the project anymore.');
    return { all, one };
  };
  handle('linked', (project: string, under?: string) => family(project, under));
  handle('linked-groups', () => groupsOf(store().projectPaths));
  /** One board for a project and its parts: each part keeps its cards where they are, and here they stand together. */
  handle('linked-cards', async (project: string, under?: string): Promise<PartCards[]> => {
    const parts = (await family(project, under)).flatMap((l) => (l.path ? [{ ...l, path: l.path }] : []));
    return Promise.all(parts.map(async (part) => ({ part, list: await cardsOf(part.path) })));
  });
  handle('linked-open', async (project: string, repo: string, under?: string) => {
    const { one } = await oneOf(project, repo, under);
    if (!one.path) throw Error('This repo isn’t on this computer.');
    return store().projects.find((p) => p.path === one.path) ?? openRepo(one.path);
  });
  handle('linked-update', async (project: string, repo: string) => {
    const { all, one } = await oneOf(project, repo), root = all.find((l) => l.root)?.path;
    if (!one.latest || !root) throw Error('It already uses the newest version.');
    if (!store().projectPaths.includes(root)) throw Error('Open the project that uses it first.');
    return start(root, `/work Move ${one.name} from ${one.at} to ${one.latest}, and check what changed in it for this app.`, null, `Use ${one.name} ${one.latest}`);
  });
  handle('whole', async (project: string, moment?: string, before?: string) => (moment ? wholeOf(known(project), [], { commit: moment, before }) : wholeOf(known(project), (await family(project)).filter((l) => !l.root).map((l) => l.name))));
  handle('moments', (project: string) => momentsOf(known(project)));
  handle('try-rule', (project: string, name: string, kind: Rule['kind']) => tryRule(known(project), name, kind));
  handle('first-look', (project: string) => lookAtFirst(known(project)));
  handle('first-make', (project: string) => makeFirst(mayChange(project)));
  handle('switch-look', (project: string, picks?: Picks) => lookAtSwitch(ownCairvio, known(project), always(), picks));
  handle('switch-on', async (project: string, phase: Phase, picks?: Picks) => { const r = await switchOn(ownCairvio, mayChange(project), always(), (['pilot', 'production'] as const).find((p) => p === phase) ?? 'prototype', picks); store().invalidateProject(project); return r; });
  handle('shipped', (project: string) => shippedLately(known(project)));
  handle('shipped-back', async (project: string, id: string, later: boolean) => {
    const one = (await shippedLately(known(project))).find((s) => s.id === id);
    if (!one) throw Error('This change isn’t in the list anymore.');
    return start(project, takeBack(one.id, later === true && one.onTop.length > 0), null, `Take back: ${one.name}`);
  });
}

/** Board cards, ranking advice, health reviews, linked repos, architecture shape, switch-on, and shipped history. */
export function handleBoard(handle: Handle, n: Needs): { clearAdvice: () => void; clearMeasured: (project: string) => void; family: (project: string, under?: string) => Promise<Linked[]>; adviceOf: (project: string) => Promise<Advice | null> } {
  const { store, starts, fitting, program, demo, known, mayChange, cardsOf } = n;
  const advising = new Map<string, Promise<Advice | null>>();
  /** Measuring a big project takes some seconds, and it only changes with the code, so one commit is measured once. An answer to a proposal is written in its file before it is committed. */
  const measured = new Map<string, { head: string; found: Promise<Advised[]> }>();
  const family = (project: string, under?: string) => linkedRepos(known(project), store().projectPaths, under);

  handle('cards', (project: string) => cardsOf(known(project)));
  handle('add-card', async (project: string, card: NewCard) => {
    const title = String(card.title);
    if (demo) practiceCard({ title, body: '' }); else await addCard(mayChange(project), program, { title, kind: card.kind });
    advising.clear();
    void fitting()?.look(project, 'card', title);
    return cardsOf(project);
  });
  /** Cairvio takes a while to rank a big board, so asking twice shares one answer. */
  const adviceOf = async (project: string): Promise<Advice | null> => {
    if (starts().list().some((s) => s.path === project) && !boardRepo(project) && (demo || !ownBoard(project))) return null;
    if (demo) return practiceBoard(store().sessions).advice;
    const asked = advising.get(project) ?? askAdvice(known(project), program);
    advising.set(project, asked);
    // a card that was added meanwhile starts a question of its own
    return asked.finally(() => { if (advising.get(project) === asked) advising.delete(project); });
  };
  handle('advice', (project: string) => adviceOf(project).catch(() => null));

  registerReviews(handle, n, advising, measured);
  registerLinkedAndShipped(handle, n, family);
  return { clearAdvice: () => advising.clear(), clearMeasured: (project) => measured.delete(project), family, adviceOf };
}
