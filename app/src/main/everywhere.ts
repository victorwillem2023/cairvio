import type { droppingOf } from './drop-drawing';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import type { BrandShelf } from '../engine/brand';
import { git } from '../engine/changes';
import type { IdeaShelf } from '../engine/ideas';
import { boardAt } from '../../../payload/workflow/tools/lib/boarduse.mjs';
import { boards, brands, looks, newest } from '../engine/meeting';
import type { StyleShelf } from '../engine/style-words';
import { addressOf, keyOfAddress, putOnline, readJson, stepsOf } from '../engine/online';
import { everyoneReads } from '../engine/open-repo';
import { setPlace, type Ask } from '../engine/places';
import { practiceEverywhere } from '../engine/practice-everywhere';
import { PrivatePlace, type Paper } from '../engine/private-place';
import { gh } from '../engine/pulls';
import { saveFile } from '../engine/save';
import type { StormShelf } from '../engine/storm';
import type { Studio } from '../engine/studio';
import { sendAlong, takeOver, unfinishedIn } from '../engine/unfinished';
import type { Doing, EverywhereNow, OnlyHere } from '../shared/everywhere';
import type { Project, SessionInfo } from '../shared/types';
import type { Style } from '../shared/style';
import { handleOnline, type Handle } from './online';

interface Needs {
  demo: boolean; data: string; win: () => BrowserWindow | null; env: () => NodeJS.ProcessEnv;
  projects: () => Project[]; sessions: () => SessionInfo[]; topics: (s: SessionInfo) => string[];
  newIn: () => string; known: (path: string) => string; mayChange: (path: string) => string;
  /** Puts it in the list of projects. */ open: (path: string) => Promise<Project>;
  cairvio: Ask; start: (project: string, words: string, title: string) => string;
  storm: StormShelf; ideas: IdeaShelf; brand: BrandShelf; styles: StyleShelf; studio: Studio; dropping: ReturnType<typeof droppingOf>; boardChanged: (project: string) => void;
}
const EVERY = 5 * 60_000, SOON = 20_000;

/** The person's projects on all their computers: what is online, what comes here, and what is kept in their private place. */
export function handleEverywhere(handle: Handle, n: Needs): { begin: () => void } {
  const send = (name: string, value: unknown) => n.win()?.webContents.send(name, value);
  const doing = (d: Doing | null) => send('everywhere-doing', d);
  if (n.demo) { practiceEverywhere(handle, { folder: join(n.data, 'Brought'), open: n.open, doing, changed: (now) => send('everywhere', now), start: n.start, known: n.known, first: () => n.projects()[0]?.path }); return { begin: () => undefined }; }

  const folder = join(n.data, 'everywhere'), idFile = join(folder, 'computer.json');
  const id = () => { let own = readJson<{ id: string }>(idFile)?.id; if (!own) { own = randomUUID(); saveFile(idFile, JSON.stringify({ id: own })); } return own; };
  const placed = async () => (await Promise.all(n.projects().map(async (p) => { const at = await addressOf(p.path), key = at && keyOfAddress(at); return key ? [{ path: p.path, name: p.name, key }] : []; }))).flat();
  const papers = [
    { name: 'board', called: 'the ideas board', read: (p) => n.storm.read(p), broken: (p) => n.storm.broken(p), write: (p, k) => { n.storm.keep(p, k); n.boardChanged(p); }, meet: boards } satisfies Paper<NonNullable<ReturnType<StormShelf['read']>>>,
    { name: 'ideas', called: 'the ideas', read: (p) => n.ideas.get(p), write: (p, k) => n.ideas.keep(p, k.at, k.ideas), meet: newest } satisfies Paper<NonNullable<ReturnType<IdeaShelf['get']>>>,
    { name: 'brand', called: 'the brand', read: (p) => { const b = n.brand.read(p); if (!b) return null; const { busy: _busy, ...rest } = b; return rest; }, write: (p, k) => n.brand.change(p, () => k), meet: brands } satisfies Paper<NonNullable<ReturnType<BrandShelf['read']>>>,
  ];
  const work = async (path: string, key: string) => unfinishedIn(path, key, n.sessions(), n.topics);
  const now = async (): Promise<EverywhereNow> => {
    const all = await placed();
    const here = (await Promise.all(all.map(async (p) => { const w = await work(p.path, p.key).catch(() => []), open = w.length > 0 && await everyoneReads(p.path); return w.map((x) => ({ ...x, path: p.path, project: p.name, open })); }))).flat();
    return { together: place.now, here, elsewhere: place.elsewhere.map((w) => { const path = all.find((p) => p.key === w.key)?.path; return path ? { ...w, path } : w; }) };
  };
  const tell = () => { void now().then((v) => send('everywhere', v), () => undefined); };
  const place: PrivatePlace = new PrivatePlace(folder, { id: id(), name: hostname().replace(/\.local$/, '') }, gh, {
    projects: placed, papers: papers as unknown as Paper<never>[], own: [{ name: 'looks', called: 'your own looks', read: () => n.styles.shared(), broken: () => n.styles.broken(), write: (_p, k) => n.styles.share(k), meet: looks } satisfies Paper<Style[]>] as unknown as Paper<never>[], cards: cardsOf(n.cairvio),
    drawings: { folder: join(n.data, 'studio'), list: (p) => n.studio.list(p), busy: (d) => n.studio.isBusy(d), thrown: (d) => n.studio.thrown.has(d), needed: (d) => n.dropping.needed(d) !== null, take: (d) => n.studio.arrived(d), drop: (d) => n.dropping.drop(d) },
    unfinished: async (path, key) => (await work(path, key)).map(({ session: _session, ...w }) => w),
  }, tell);

  handleOnline(handle, { env: n.env, newIn: n.newIn, known: n.known, open: n.open, placed, place, doing });
  handle('only-here', async (): Promise<OnlyHere[]> => (await Promise.all(n.projects().map(async (p) => { const steps = await stepsOf(p.path); return steps ? [{ path: p.path, name: p.name, steps }] : []; }))).flat());
  handle('online-put', async (path: string) => {
    const at = await putOnline(gh, n.mayChange(path), async (address) => {
      if (!existsSync(join(path, 'cairvio.json'))) { await git(path, ['remote', 'add', 'origin', address]); return; }
      const has = JSON.parse(await n.cairvio(path, ['code', '--json'])) as { cards: 'cairvio' | 'github' | null };
      await setPlace(n.cairvio, path, { address, cards: has.cards ?? 'cairvio' });
    });
    void place.sync();
    return at;
  });
  handle('everywhere', now);
  handle('everywhere-together', async (on: boolean) => { if (on === true) { await place.turnOn(); void place.sync(); } else place.turnOff(); return now(); });
  handle('everywhere-sync', async () => { await place.sync(); return now(); });
  handle('everywhere-cards', async (path: string, mine: boolean) => { await place.choose(n.mayChange(path), mine === true); return now(); });
  handle('everywhere-send', async (session: string) => {
    const w = (await now()).here.find((x) => x.session === session);
    if (!w) throw Error('This work is online already, or its folder is gone.');
    await sendAlong(n.mayChange(w.path), w.topic, w.title);
    await place.sync();
    return now();
  });
  handle('everywhere-go-on', async (path: string, topic: string) => {
    const at = await addressOf(n.known(path)), key = at && keyOfAddress(at), w = place.elsewhere.find((x) => x.key === key && x.topic === topic);
    if (!w) throw Error('This work isn’t there anymore.');
    return n.start(path, await takeOver(path, topic, w.title), w.title);
  });

  let last = 0;
  const soon = () => { if (Date.now() - last < SOON) return; last = Date.now(); void place.sync(); };
  return { begin: () => { const w = n.win(); w?.on('focus', soon); w?.on('blur', soon); setInterval(soon, EVERY).unref(); setTimeout(soon, 5000).unref(); } };
}

async function inFolder<T>(run: (at: string) => Promise<T>): Promise<T> {
  const at = mkdtempSync(join(tmpdir(), 'cairvio-cards-'));
  try { return await run(at); } finally { rmSync(at, { recursive: true, force: true }); }
}

/** The cards on Cairvio's own board as text, the same each time while no card changes. */
const cardsOf = (cairvio: Ask) => ({
  async takes(path: string) {
    return boardAt(path)?.use === 'cairvio';
  },
  async read(path: string) {
    // cards at GitHub are on every computer already, and asking for them can need a version of Cairvio's checks that isn't here yet
    if (boardAt(path)?.use === 'github') return null;
    if (!existsSync(join(path, 'cairvio.json')) || !(JSON.parse(await cairvio(path, ['board', '--where', '--json'])) as { here: unknown }).here) return null;
    return inFolder(async (at) => { const file = join(at, 'cards.json'); await cairvio(path, ['board', '--export', file]); return `${JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')) as object, exportedAt: '' }, null, 1)}\n`; });
  },
  write: (path: string, text: string) => inFolder(async (at) => { const file = join(at, 'cards.json'); await writeFile(file, text); await cairvio(path, ['board', '--restore', file, '--force']); }),
});
