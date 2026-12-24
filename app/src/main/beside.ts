import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createSdkMcpServer, tool, type Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { theirs as notMine } from '../engine/trying';
import { treeOf } from '../engine/changes';
import { firstRules } from '../engine/quick';
import { bringIn, Settling } from '../engine/fresh';
import { freshen, houseRules, isCairvio, linkPackages, makeFolder, ownPackages, runOnce, standsStill, upToDate, wayOf, type Workshop } from '../engine/workshop';
import { runsIn } from '../engine/whose';
import type { SessionInfo, TryStep } from '../shared/types';
import type { LiveApp, PointedAt } from './live';
import { SIZE, small, unseen } from './shoot';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  shop: Workshop;
  notes: string;
  known: (project: string) => string;
  mayChange: (project: string) => string;
  info: (session: string) => SessionInfo;
  sessions: () => SessionInfo[];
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
  /** The agent saw the app by itself, and how it got there; null when it saw what the person has open. */
  looked: (session: string, way: { page: string; screen: 'browser' | 'phone' } | null) => void;
  /** Cairvio's own code, or null when the person chose none. */
  source: () => Promise<string | null>;
  /** The window itself, as the person sees it now. */
  self: () => Promise<Electron.NativeImage | null>;
  forWindow: (p: PointedAt) => { id: string; label: string; picture?: string };
  env: () => NodeJS.ProcessEnv;
  install: (file: string) => Promise<void>;
}

/** The name of a talk until something is said in it. */
export const UNNAMED = 'Change it live';

export function handleBeside(handle: Handle, w: With) {
  const waiting = new Map<string, PointedAt[]>();
  /** Which talks have the rules already, since this program started: said twice does no harm, never does. */
  const told = new Set<string>();

  const begin = async (project: string): Promise<string> => {
    const from = w.mayChange(project);
    if (!wayOf(from)) throw Error('This project doesn’t say how it starts: it has no “dev” script in its package.json.');
    // one that was opened and never used is the same empty talk
    const empty = w.sessions().find((s) => s.project === from && s.beside && !s.agentId && !s.unheard && s.state === 'quiet' && s.title === UNNAMED && existsSync(s.beside.folder));
    if (empty) {
      const { folder } = empty.beside!;
      await freshen(from, folder).catch(() => undefined);
      await linkPackages(from, folder).catch(() => undefined);
      return empty.id;
    }
    const id = crypto.randomUUID();
    w.add(from, UNNAMED, id, await makeFolder(from, id, w.folder(from) ?? undefined));
    return id;
  };
  handle('live-can', (project: string) => ({ open: wayOf(w.known(project)) !== null }));
  handle('live-begin', begin);
  handle('live-own', async () => {
    // first of all: the window changes the moment something opens
    const shot = await w.self().catch(() => null);
    const project = await w.source();
    if (!project) return null;
    const id = await begin(project);
    if (shot && !shot.isEmpty()) {
      const file = join(w.notes, id, `cairvio-${Date.now()}.png`);
      await mkdir(join(w.notes, id), { recursive: true });
      await writeFile(file, small(shot, 1400).toPNG());
      waiting.set(id, [{ id: crypto.randomUUID(), label: 'The screen you came from', picture: small(shot, 360).toDataURL(), files: [file] }]);
    }
    return id;
  });
  handle('live-waiting', (id: string) => { const all = waiting.get(id) ?? []; waiting.delete(id); return all.map(w.forWindow); });

  const wayIn = (id: string) => { const { beside } = w.info(id); const way = beside && wayOf(beside.folder); return beside && way ? { ...beside, way } : null; };
  const fresh = new Settling(async (id, from) => {
    const at = wayIn(id);
    if (!at) return 'done';
    return bringIn(at.folder, from, w.live(id)?.page ?? null, {
      ended: () => w.shop.isOver(id), old: (then) => standsStill(at.folder, at.way) && w.shop.olderThan(id, then),
      again: () => w.shop.again(id, at.folder, at.way), quiet: () => w.shop.quiet(id),
    });
  });
  handle('live-makes', (id: string) => Boolean(wayIn(id)?.way.build));
  const making = new Map<string, Promise<string | null>>();
  /** The code each talk's new program was made of. */
  const made = new Map<string, string>();
  handle('live-make', (id: string) => {
    const at = wayIn(id);
    if (!at?.way.build) throw Error('This project doesn’t say how it becomes a program.');
    w.mayChange(w.info(id).project);
    const make = async () => {
      made.delete(id);
      if (!(await upToDate(w.info(id).project, at.folder))) return 'Newer changes came to main since this talk began, and this copy doesn’t have them. Ask here to bring them in first, or they would be gone from the program.';
      const before = await treeOf(at.folder);
      const why = await ownPackages(at.folder, w.env()) ?? await runOnce(at.folder, at.way.build!, w.env());
      if (why !== null) return why;
      if (!existsSync(join(at.folder, at.way.made!))) return `${at.way.made} isn’t there after the build.`;
      // the build reads the code minutes after the press, so it can hold half of what came in meanwhile
      if (await treeOf(at.folder) !== before) return 'Something changed while it was being made. Make it again once the agent is done.';
      made.set(id, before);
      return null;
    };
    const busy = making.get(id) ?? make().finally(() => making.delete(id));
    making.set(id, busy);
    return busy;
  });
  handle('live-install', async (id: string) => {
    const at = wayIn(id);
    w.mayChange(w.info(id).project);
    const file = at?.way.made && join(at.folder, at.way.made);
    if (!file || !existsSync(file) || !made.has(id)) throw Error('Make the new one first.');
    if (await treeOf(at.folder) !== made.get(id)) throw Error('Something changed since it was made. Make it again first.');
    await w.install(file);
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
      const file = join(folder, 'how-we-work.md');
      const sees = (info.agent ?? 'claude') === 'claude';
      await writeFile(file, playing ? firstRules({ ...info.beside, sees, others: w.others(info) }) : houseRules({ ...info.beside, cairvio: isCairvio(info.beside.folder), sees }));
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

  /** The agent's eyes, wherever there is an app to look at. The others have no way in for these yet; they get a picture with each message or after a change. */
  function eyes(info: SessionInfo): Partial<Options> {
    if (!canLook(info)) return {};
    const look = tool('look', 'Shows the app as it is now. Without anything else: what the person sees at this moment. With a page, a press or a size: the same app in a window of your own, from its start, so theirs stays where it is.', {
      page: z.string().optional().describe('A page of the app, like /plan'),
      press: z.array(z.string()).max(12).optional().describe('What to press on the way, in order, by the words on it'),
      screen: z.enum(['browser', 'phone']).optional(),
    }, async ({ page, press, screen }) => {
      try {
        // what it just saved can still be on its way to the screen
        await fresh.settled(info.id);
        await w.waking(info.id);
        const own = info.beside && w.shop.url(info.id), url = own ? (await w.shop.holds(info.id, own, info.beside!.folder) || await runsIn(own, info.beside!.folder) ? own : null) : info.beside ? null : await w.address(info.id);
        const steps = (press ?? []).map((on): TryStep => ({ do: 'press', on, say: on }));
        const no = steps.find((s) => notMine(s, [s.on]));
        if (no) throw Error(`“${no.on}” is the person’s to press.`);
        const theirs = page || steps.length || screen || !w.sure(info.id) ? null : await w.live(info.id)?.now(true).catch(() => null);
        if (!theirs?.shot && !url) throw Error(`The app isn’t running.\n${w.said(info.id)}`);
        const now = theirs?.shot ? { ...theirs, why: undefined } : await unseen(info.project, url!, { steps, page: page ?? '', size: SIZE[screen ?? 'browser'] });
        w.looked(info.id, theirs?.shot ? null : { page: page ?? '', screen: screen ?? 'browser' });
        const words = [`${theirs?.shot ? 'What the person sees' : 'Your own window'}: ${now.title} (${now.url})`, now.why, now.errors.length ? `Errors on the page:\n${now.errors.join('\n')}\n\nWhat the app said last:\n${w.said(info.id)}` : 'No errors on the page.'].filter(Boolean).join('\n');
        return { content: [{ type: 'text' as const, text: words }, ...(now.shot ? [{ type: 'image' as const, data: small(now.shot, 1280).toJPEG(82).toString('base64'), mimeType: 'image/jpeg' }] : [])] };
      } catch (e) { return { isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : 'That did not work.' }] }; }
    });
    return { mcpServers: { cairvio: createSdkMcpServer({ name: 'cairvio', alwaysLoad: true, tools: [look] }) }, allowedTools: ['mcp__cairvio__look'] };
  }
  return { /** Its new program is being made. */ makes: (id: string) => making.has(id), filesFor, eyes, settled: (id: string) => fresh.settled(id), worked: (info: SessionInfo, from: number) => { if (info.beside) fresh.saved(info.id, from); }, opened: (id: string) => fresh.opened(id) };
}

/** Whether this agent can look by itself: only Claude has a way in for a tool of this window. */
export const canLook = (info: SessionInfo) => (info.agent ?? 'claude') === 'claude' && (Boolean(info.beside) || wayOf(info.project) !== null);
