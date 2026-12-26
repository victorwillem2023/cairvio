import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isOver } from '../engine/finished';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeImage } from 'electron';
import { folderOf } from '../engine/changes';
import { addressOf, answers, localAddress } from '../engine/live';
import { lookOf, newIn, SAME, startsQuietly, type Look, type Shown } from '../engine/seen';
import type { Tools } from '../engine/session';
import { mayOpen, mayVisit } from '../engine/using';
import { here, standsStill, wayOf, type Workshop } from '../engine/workshop';
import { samePath } from '../engine/worktree-env';
import type { Seen, SessionInfo } from '../shared/types';
import type { LiveApp } from './live';
import { canLook } from './using';
import { clipSheet, differs, SIZE, small, unseen } from './shoot';

interface With {
  shop: Workshop;
  /** Where the pictures stay, and where the agent of a session may read. */
  keep: string;
  notes: string;
  live: (session: string) => LiveApp | null;
  /** The app of practice answers from this very program. */
  demo?: boolean;
  /** The address the agent handed over to try. */
  handed: (session: string) => string | undefined;
  /** Once what was saved is on the screen of an app that is open beside a talk. */
  settled: (session: string) => Promise<void>;
  /** The app that slept is starting again for this session. */
  waking: (session: string) => Promise<unknown> | undefined;
  isGame: (folder: string) => Promise<boolean>;
  mayChange: (project: string) => string;
}
type Way = { page: string; screen: 'browser' | 'phone' };
interface Known { folder: string; look: Look }

/** The longest the hand-over waits for a picture. An app that needs longer to start has its picture the next time. */
const PATIENCE = 45_000;
/** An app that was started only for a picture goes again after this, so nothing holds its folder. One that starts slowly may stay longer. */
const IDLE = 90_000, SLOW = 900_000;
const KEPT = 20;
const WIDE = 1280;

export function handleSeen(w: With) {
  /** What could be seen at the last picture, or when the person last spoke. */
  const was = new Map<string, Known>();
  const asked = new Map<string, Promise<unknown>>();
  /** Which sessions changed something that still has no picture. */
  const owed = new Set<string>();
  /** The page the agent went to for its own work: the next picture is of that one. What it pressed there isn't pressed again, because that can add something. */
  const ways = new Map<string, Way>();
  /** The apps that couldn't be started, and the ones that needed too long. Both by session and folder, so work that moves to a folder of its own never shows the old one. */
  const failed = new Set<string>();
  const slow = new Set<string>();
  /** The app of a talk is the one the person has open. Any other is started only for pictures, beside what they open themselves. */
  const keyOf = (info: SessionInfo, folder: string) => (info.beside ? info.id : `${info.id} ${folder}`);
  /** Which one a session used last, and what stops each of them. */
  const used = new Map<string, string>();
  const ours = new Map<string, ReturnType<typeof setTimeout>>();
  const sameApp = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && URL.canParse(a) && URL.canParse(b) && new URL(a).port === new URL(b).port);
  const lend = (id: string, key: string) => {
    clearTimeout(ours.get(key));
    const timer = setTimeout(() => {
      // the agent handed this very one over, so the person can be trying it
      if (sameApp(w.handed(id), w.shop.url(key))) { lend(id, key); return; }
      ours.delete(key);
      w.shop.stop(key);
    }, slow.has(key) ? SLOW : IDLE);
    timer.unref();
    ours.set(key, timer);
  };

  const folderFor = async (info: SessionInfo, topic?: string) => {
    if (info.beside) return !isOver(info.beside.folder) ? info.beside.folder : null;
    return topic ? folderOf(info.project, topic).catch(() => null) : info.project;
  };
  const now = async (info: SessionInfo, topic?: string): Promise<Known | null> => {
    const folder = await folderFor(info, topic);
    return folder === null ? null : { folder, look: await lookOf(info.project, folder, () => w.isGame(folder)) };
  };

  /** Where the app of this work answers. `start`: it may be started, when that can be done without the person noticing. */
  async function address(info: SessionInfo, topic: string | undefined, folder: string, handed: string | undefined, start: boolean): Promise<string | null> {
    const own = topic && !info.beside ? await addressOf(info.project, topic) : null;
    const key = keyOf(info, folder);
    used.set(info.id, key);
    if (ours.has(key)) lend(info.id, key);
    const mine = w.shop.url(key);
    if (mine && await answers(mine) && await w.shop.holds(key, mine, folder)) return mine;
    // what answers there can be another project by now, and its picture is nobody's business here
    for (const at of [mine, handed, own]) if (at && localAddress(at) && await here(at, folder, w.demo)) return at;
    const way = wayOf(folder);
    if (!start || failed.has(key) || !way || !startsQuietly(folder, way)) return null;
    try { w.mayChange(info.project); } catch { return null; }
    const got = await w.shop.start(key, folder, way, !info.beside);
    if ('url' in got) { if (!info.beside && w.shop.url(key) === got.url) lend(info.id, key); return got.url; }
    failed.add(key);
    return null;
  }

  /** Whether what answers there runs the code as it is now, started again when that is ours to do. */
  async function current(info: SessionInfo, folder: string, served: number): Promise<boolean> {
    await w.settled(info.id);
    const way = wayOf(folder), key = keyOf(info, folder);
    // without a package.json nobody knows how it runs, so it can still hold the old code
    if (!served || (way ? !standsStill(folder, way) : existsSync(join(folder, 'package.json')))) return true;
    if (way && w.shop.olderThan(key, served)) { await w.shop.again(key, folder, way); return w.shop.url(key) !== null; }
    return (w.shop.since(key) ?? 0) > served;
  }

  const place = (session: string, look: string) => (/^[\w-]+$/.test(session) && /^[0-9a-f]{8}$/.test(look) ? join(w.keep, session, look) : null);
  const files = async (session: string, look: string) => { const at = place(session, look); return at ? (await readdir(at).catch(() => [])).filter((f) => /^\d+\.jpg$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => join(at, f)) : []; };

  /** One look at the app, kept. Null when it didn't answer or gave no picture. */
  async function take(info: SessionInfo, url: string, stop: AbortSignal, known: string[] = [], sessionId?: string) {
    const at = w.live(info.id)?.at, way = ways.get(info.id);
    // this window has the person's sign-in, and nobody presses anything: an address that could do something by being opened stays shut
    const theirs = at && new URL(at).origin === new URL(url).origin ? at : null, from = new URL(theirs ?? (mayVisit(url) ? url : '/'), url), page = way?.page || `${from.pathname}${from.search}${from.hash}`;
    if (!mayOpen(new URL(page, url).href)) return null;
    const got = await unseen(info.project, url, { page, clip: true, signal: stop, size: SIZE[way?.screen ?? 'browser'], sessionId });
    if (got.away || !got.shot || stop.aborted) return null;
    const name = `${page}${way?.screen === 'phone' ? ' (phone)' : ''}`;
    const of = (info.seen ?? []).filter((l) => l.page === name);
    // the person sees it beside how it was when they asked; the agent hears whether anything changed since its last picture
    const was = starts.get(`${info.id} ${name}`) ?? of.findLast((l) => !known.includes(l.id))?.id, last = of.findLast((l) => known.includes(l.id))?.id ?? was;
    const old = last ? (await files(info.id, last)).at(-1) : undefined, there = old ? nativeImage.createFromPath(old) : null, before = there?.isEmpty() ? null : there;
    const same = Boolean(before && got.frames.length === 1 && differs(before, got.shot) < SAME);
    return { got, name, was, last: before ? last : undefined, same };
  }
  /** How each page was when the person last spoke, by session and page. */
  const starts = new Map<string, string>();

  async function keep(info: SessionInfo, frames: Electron.NativeImage[]): Promise<string> {
    const id = randomUUID().slice(0, 8), at = place(info.id, id)!;
    await mkdir(at, { recursive: true });
    await Promise.all(frames.map((f, i) => writeFile(join(at, `${i}.jpg`), small(f, WIDE).toJPEG(86))));
    return id;
  }
  /** Pictures that no card can show anymore go. */
  async function tidy(info: SessionInfo) {
    const used = new Set([...(info.seen ?? []).slice(-KEPT).flatMap((l) => [l.id, l.was]), ...[...starts].filter(([k]) => k.startsWith(`${info.id} `)).map(([, id]) => id)]);
    for (const d of await readdir(join(w.keep, info.id)).catch(() => [])) if (!used.has(d)) await rm(join(w.keep, info.id, d), { recursive: true, force: true }).catch(() => undefined);
  }

  const see: NonNullable<Tools['see']> = {
    before(info, { topic, url: handed }) {
      const go = async () => {
        const n = await now(info, topic);
        if (!n) return;
        // what changed and has no picture yet stays new, and so does how it was before that
        if (owed.has(info.id) && was.has(info.id)) return;
        was.set(info.id, n);
        for (const k of [...starts.keys()]) if (k.startsWith(`${info.id} `)) starts.delete(k);
        await tidy(info);
        // how it was, while it is open anyway: nothing is started for it, but one that slept is coming back already
        await w.waking(info.id);
        const url = await address(info, topic, n.folder, handed, false);
        if (!url) return;
        const shot = await take(info, url, AbortSignal.timeout(12_000), [], !samePath(n.folder, info.project) ? info.id : undefined);
        // the agent was faster
        if (!shot || (await now(info, topic))?.look.key !== n.look.key) return;
        starts.set(`${info.id} ${shot.name}`, shot.same && shot.last ? shot.last : await keep(info, [shot.got.shot!]));
      };
      asked.set(info.id, go().catch(() => undefined));
    },
    async after(info, { topic, url: handed, known, shot: own }, stop) {
      stop.addEventListener('abort', () => owed.add(info.id));
      await Promise.race([asked.get(info.id), new Promise((r) => setTimeout(r, 12_000))]);
      const n = await now(info, topic);
      if (!n) return null;
      const last = was.get(info.id), is = newIn(last?.folder === n.folder ? last.look : null, n.look);
      if (is === 'no') { owed.delete(info.id); was.set(info.id, n); return null; }
      // it took a picture itself after its last change, and looked at it
      if (own > n.look.saved && n.look.saved > 0) { owed.delete(info.id); was.set(info.id, n); return null; }
      const late = AbortSignal.any([stop, AbortSignal.timeout(PATIENCE)]);
      const look = async () => {
        const url = await address(info, topic, n.folder, handed, is === 'yes');
        const key = keyOf(info, n.folder), ours = url === w.shop.url(key);
        if (!url || late.aborted || !(await current(info, n.folder, n.look.served)) || late.aborted) return null;
        return take(info, (ours && w.shop.url(key)) || url, late, known, !samePath(n.folder, info.project) ? info.id : undefined);
      };
      const shot = await Promise.race([look(), new Promise<null>((r) => { if (late.aborted) r(null); late.addEventListener('abort', () => r(null)); })]);
      if (stop.aborted) return null;
      // it needed too long this time, and answers the next
      if (!shot && late.aborted) { owed.add(info.id); slow.add(keyOf(info, n.folder)); return null; }
      owed.delete(info.id);
      was.set(info.id, n);
      if (!shot) return null;
      const { got, name, same } = shot;
      // code that perhaps shows, and nothing to see of it; or it looked at this very picture already
      if (is === 'perhaps' && (same || !shot.last) && !got.errors.length) { if (!shot.last) starts.set(`${info.id} ${name}`, await keep(info, [got.shot!])); return null; }
      if (same && shot.last && known.includes(shot.last)) return null;
      const id = await keep(info, got.frames), folder = join(w.notes, info.id);
      await mkdir(folder, { recursive: true });
      const at = join(folder, `look-${id}`), list = [`${at}.jpg`];
      await writeFile(list[0]!, small(got.shot!, WIDE).toJPEG(86));
      if (got.frames.length > 1) { list.push(`${at}-moving.jpg`); await writeFile(list[1]!, clipSheet(got.frames).toJPEG(84)); }
      list.push(`${at}.json`);
      await writeFile(list.at(-1)!, JSON.stringify({ page: got.url, title: got.title, errorsOnThePage: got.errors, ...(got.why ? { couldNotGetThere: got.why } : {}) }, null, 2));
      const seen: Seen = { id, at: Date.now(), page: name, frames: got.frames.length, state: 'looking', ...(shot.was && !same ? { was: shot.was } : {}), ...(got.errors.length ? { faults: got.errors.length } : {}) };
      return { seen, files: list, same, can: canLook(info) } satisfies Shown;
    },
  };

  return {
    see,
    /** The agent saw its work by itself, so the same work needs no picture from here. */
    looked(info: SessionInfo, topic: string | undefined, way: Way | null) {
      if (way) ways.set(info.id, way);
      void now(info, topic).then((n) => { if (n) { owed.delete(info.id); was.set(info.id, n); } }, () => undefined);
    },
    address: async (info: SessionInfo, topic: string | undefined, handed: string | undefined) => { const folder = await folderFor(info, topic); return folder && address(info, topic, folder, handed, true); },
    /** Where the app runs with the code as it is now, or null when that can't be without the person noticing. Asking again keeps one of ours open. */
    fresh: async (info: SessionInfo, topic: string | undefined, handed: string | undefined) => {
      const n = await now(info, topic), url = n && await address(info, topic, n.folder, handed, true);
      if (!n || !url) return null;
      const key = keyOf(info, n.folder), ours = url === w.shop.url(key);
      if (!(await current(info, n.folder, n.look.served))) return null;
      // it can have started again, at another address
      return (ours && w.shop.url(key)) || url;
    },
    /** What the app it was pictured in said last. */
    said: (id: string) => w.shop.said(used.get(id) ?? id),
    /** The work is being finished: nothing may hold its folder. */
    letGo: (id: string) => { for (const [key, timer] of ours) if (key.startsWith(`${id} `)) { clearTimeout(timer); ours.delete(key); w.shop.stop(key); } },
    pictures: async (session: string, look: string) => Promise.all((await files(session, look)).map(async (f) => `data:image/jpeg;base64,${(await readFile(f)).toString('base64')}`)),
  };
}
