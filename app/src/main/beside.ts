import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { firstRules } from '../engine/quick';
import { bringIn, Settling } from '../engine/fresh';
import { freshen, unsavedIn } from '../engine/freshen';
import { newerThan } from '../engine/newer';
import { houseRules, isCairvio, linkPackages, makeFolder, standsStill, wayOf, type Workshop } from '../engine/workshop';
import { runsIn } from '../engine/whose';
import { RULES_FILE } from '../engine/onward';
import type { SessionInfo } from '../shared/types';
import type { LiveApp } from './live';
import { small } from './shoot';
import { canLook } from './using';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  shop: Workshop;
  notes: string;
  known: (project: string) => string;
  mayChange: (project: string) => string;
  info: (session: string) => SessionInfo;
  sessions: () => SessionInfo[];
  /** Whether this commit is in the project itself. */
  onMain: (project: string, commit: string) => Promise<boolean>;
  /** Adds a talk without words yet. */
  add: (project: string, title: string, id: string, beside: NonNullable<SessionInfo['beside']>) => void;
  /** Has the project's own Cairvio make the folder; null where it isn't on. */
  folder: (project: string) => ((topic: string) => Promise<unknown>) | null;
  /** The folders of the other versions, for a talk that makes a first version of an app. */
  others: (info: SessionInfo) => string[];
  /** The app of this session, when that is what the window shows. */
  live: (session: string) => LiveApp | null;
  /** The app that slept is starting again for this session. */
  waking: (session: string) => Promise<unknown> | undefined;
  /** Whether what is open there is this session's own app for sure. Only then the agent sees it without the person pointing at it. */
  sure: (session: string) => boolean;
  /** Where the app of a session without an open page answers, started when that can be done quietly. */
  address: (session: string) => Promise<string | null>;
  /** What the app said that a session was pictured in. */
  said: (session: string) => string;
  env: () => NodeJS.ProcessEnv;
}

/** The name of a talk until something is said in it. */
export const UNNAMED = 'Change it live';

export function handleBeside(handle: Handle, w: With) {
  /** Which talks have the rules already, since this program started: said twice does no harm, never does. */
  const told = new Set<string>();

  const begin = async (project: string): Promise<string> => {
    const from = w.mayChange(project);
    if (!wayOf(from)) throw Error('This project doesn’t say how it starts: it has no “dev” script in its package.json.');
    // one that was opened and never used is the same empty talk
    const empty = w.sessions().find((s) => s.project === from && s.beside && !s.agentId && !s.unheard && s.state === 'quiet' && s.title === UNNAMED && existsSync(s.beside.folder));
    if (empty) {
      const { folder } = empty.beside!;
      // one that can't be brought up to date would show an old app as if it were this one
      if (await freshen(from, folder).catch(() => false)) {
        await linkPackages(from, folder).catch(() => undefined);
        return empty.id;
      }
    }
    const id = crypto.randomUUID();
    w.add(from, UNNAMED, id, await makeFolder(from, id, w.folder(from) ?? undefined));
    return id;
  };
  handle('live-can', (project: string) => ({ open: wayOf(w.known(project)) !== null }));
  handle('live-begin', begin);
  handle('live-newer', (id: string) => newerThan(w.info(id), w.sessions(), { onMain: w.onMain, unsaved: unsavedIn }));

  const wayIn = (id: string) => { const { beside } = w.info(id); const way = beside && wayOf(beside.folder); return beside && way ? { ...beside, way } : null; };
  const fresh = new Settling(async (id, from) => {
    const at = wayIn(id);
    if (!at) return 'done';
    return bringIn(at.folder, from, w.live(id)?.page ?? null, {
      ended: () => w.shop.isOver(id), old: (then) => standsStill(at.folder, at.way) && w.shop.olderThan(id, then),
      again: () => w.shop.again(id, at.folder, at.way), quiet: () => w.shop.quiet(id),
    });
  });

  /** What goes along with the person's words while the app is open: a picture of it, and the first time how we work. */
  async function filesFor(id: string): Promise<string[]> {
    const info = w.info(id);
    if (!info.beside) return [];
    const folder = join(w.notes, id);
    await mkdir(folder, { recursive: true });
    const files: string[] = [];
    // once a first version is built on, the rules for making one are over
    const playing = info.first && !info.first.over, rules = playing ? `${id} first` : id;
    if (!told.has(rules)) {
      told.add(rules);
      const file = join(folder, RULES_FILE);
      const sees = canLook(info);
      await writeFile(file, playing ? firstRules({ ...info.beside, sees, others: w.others(info), made: info.first?.made, game: info.first?.game }) : houseRules({ ...info.beside, cairvio: isCairvio(info.beside.folder), sees }));
      files.push(file);
    }
    const now = await (w.sure(id) ? w.live(id) : null)?.now().catch(() => null);
    if (!now) return files;
    const at = join(folder, `now-${Date.now()}`);
    await writeFile(`${at}.json`, JSON.stringify({ page: now.url, title: now.title, errors: now.errors, ...(now.errors.length ? { theAppSaid: w.shop.said(id) } : {}) }, null, 2));
    files.push(`${at}.json`);
    if (now.shot) { await writeFile(`${at}.png`, small(now.shot, 1400).toPNG()); files.push(`${at}.png`); }
    return files;
  }

  /** Where the app of this talk answers, for sure its own and with what was just saved in it. Null when it can't be opened quietly. */
  async function address(info: SessionInfo): Promise<string | null> {
    // what it just saved can still be on its way to the screen
    await fresh.settled(info.id);
    await w.waking(info.id);
    if (!info.beside) return w.address(info.id);
    const own = w.shop.url(info.id);
    return own && (await w.shop.holds(info.id, own, info.beside.folder) || await runsIn(own, info.beside.folder)) ? own : null;
  }
  return { filesFor, address, settled: (id: string) => fresh.settled(id), worked: (info: SessionInfo, from: number) => { if (info.beside) fresh.saved(info.id, from); }, opened: (id: string) => fresh.opened(id) };
}
