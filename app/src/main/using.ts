import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createSdkMcpServer, tool, type Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { theirs } from '../engine/trying';
import { BOUNDARY, goesAround, ownErrors, report, USE_HINT } from '../engine/using';
import { wayOf } from '../engine/workshop';
import { samePath } from '../engine/worktree-env';
import type { SessionInfo } from '../shared/types';
import { isSecret, markUsed, useFault, useSays, type Used, type UseStep } from '../shared/using';
import { Bridge } from './bridge';
import { act, Copy, insideOf, outline, OWN, unpoint } from './copy';
import { placeOf, type LiveApp } from './live';
import { SIZE, small } from './shoot';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  info: (session: string) => SessionInfo;
  /** The app of this session, when that is what the window shows. */
  live: (session: string) => LiveApp | null;
  /** Whether what is open there is this session's own app for sure. Only then the agent sees it without the person pointing at it. */
  sure: (session: string) => boolean;
  /** Where the app of a session answers with its newest code, started when that can be done quietly. */
  address: (info: SessionInfo) => Promise<string | null>;
  /** What the app said last. */
  said: (session: string) => string;
  /** The folder the app of this session runs from. */
  folder: (session: string) => Promise<string>;
  isGame: (folder: string) => Promise<boolean>;
  /** The agent saw the app by itself, and how it got there; null when it saw what the person has open. */
  looked: (session: string, way: { page: string; screen: 'browser' | 'phone' } | null) => void;
  /** Somebody else plays in it, and nothing of that leaves before they say yes. */
  seated: () => boolean;
  /** Something else is trying the person's app out now. */
  busy: () => boolean;
  /** Where the pictures stay. */
  keep: string;
  /** Where the program for the other agents is put. */
  door: string;
}

/** Whether this agent can use the app: it takes tools, and the project says how its app starts. */
export const canLook = (info: SessionInfo) => Boolean(info.beside) || wayOf(info.project) !== null;

/** A copy that nobody used for this long goes. */
const IDLE = 4 * 60_000;
/** So many looks and tries of one talk keep their pictures. */
const KEPT = 40, WIDE = 1280;
/** One call does no more than this, so the person is never waiting for something they can't see. */
const LONGEST = 100_000;

const STEP = z.object({
  do: z.enum(['press', 'fill', 'key', 'scroll', 'drag', 'wait', 'back']),
  on: z.string().optional().describe('The words on it, or the name of the field; for "key" the key, like ArrowLeft, Space, Enter, Escape or W; for "scroll" words to scroll to'),
  at: z.array(z.number()).optional().describe('Instead of words, or beside them when the words also stand elsewhere: a place in the picture, two numbers from 0 to 1, from the left and from the top. For what is drawn: a map, a 3D view, a game'),
  to: z.array(z.number()).optional().describe('Where a drag ends, like "at"'),
  text: z.string().optional().describe('What to fill in'),
  by: z.number().optional().describe('Pixels to scroll; down and zooming out are more than 0'),
  ms: z.number().optional().describe('How long to hold a key, or to wait'),
  right: z.boolean().optional().describe('Drag with the right button'),
});

type Answer = { content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[]; isError?: boolean };
const picture = (shot: Electron.NativeImage) => ({ type: 'image' as const, data: small(shot, WIDE).toJPEG(82).toString('base64'), mimeType: 'image/jpeg' });

/** The person's app as a tool of the agent: it looks at the screen they have, and tries things in a copy nobody sees. */
export function handleUsing(handle: Handle, w: With) {
  const copies = new Map<string, { copy: Copy; timer?: ReturnType<typeof setTimeout> }>();
  const turns = new Map<string, Promise<unknown>>();
  /** What was held back in each talk, also in copies that are gone. */
  const holds = new Map<string, Set<string>>();
  const heldIn = (id: string) => { const all = holds.get(id) ?? new Set<string>(), c = copies.get(id)?.copy; for (const h of c ? [...c.early, ...c.held] : []) all.add(h); if (all.size) holds.set(id, all); return [...all]; };
  const drop = (id: string) => { const c = copies.get(id); if (!c) return; heldIn(id); clearTimeout(c.timer); copies.delete(id); c.copy.close(); };
  const lend = (id: string) => { const c = copies.get(id); if (!c) return; clearTimeout(c.timer); c.timer = setTimeout(() => drop(id), IDLE); c.timer.unref(); };
  /** One at a time in each talk: two helpers in one copy would press through each other. */
  const inTurn = <T>(id: string, work: () => Promise<T>): Promise<T> => { const next = (turns.get(id) ?? Promise.resolve()).then(work), over = next.then(() => undefined, () => undefined); turns.set(id, over); void over.then(() => { if (turns.get(id) === over) turns.delete(id); }); return next; };
  /** How often the copies of a talk were let go: one that was still being made then goes too. */
  const left = new Map<string, number>();
  const letGo = (id: string) => { left.set(id, (left.get(id) ?? 0) + 1); drop(id); };
  const away = (id: string) => Error(`The app isn’t running, and it can't be opened without the person.\n\n${BOUNDARY}\n${w.said(id)}`);

  const place = (session: string, id: string) => (/^[\w-]+$/.test(session) && /^[0-9a-f]{8}$/.test(id) ? join(w.keep, session, id) : null);
  async function tidy(session: string) {
    const all = await Promise.all((await readdir(join(w.keep, session)).catch(() => [])).map(async (d) => ({ d, at: (await stat(join(w.keep, session, d)).catch(() => null))?.mtimeMs ?? 0 })));
    for (const { d } of all.sort((a, b) => b.at - a.at).slice(KEPT)) await rm(join(w.keep, session, d), { recursive: true, force: true }).catch(() => undefined);
  }
  /** What was done and how it looked, for the talk. */
  async function keep(session: string) {
    const id = randomUUID().slice(0, 8), at = place(session, id);
    if (!at) throw Error('That did not work.');
    await mkdir(at, { recursive: true });
    return {
      id,
      shot: async (name: string, shot: Electron.NativeImage) => { await writeFile(join(at, `${name}.jpg`), small(shot, WIDE).toJPEG(84)); return name; },
      end: async (u: Used, steps: UseStep[] = [], began?: Began) => { await writeFile(join(at, 'used.json'), JSON.stringify({ ...u, did: steps, began })); await tidy(session); },
    };
  }

  /** What the person has in front of them, when that is this session's own app. */
  const theirsNow = async (id: string) => { const live = w.sure(id) && !w.seated() ? w.live(id) : null, now = await live?.now(true).catch(() => null), page = live?.web; return now?.shot && page && !w.seated() ? { now, page } : null; };

  async function look(id: string, stop: AbortSignal): Promise<Answer> {
    const info = w.info(id), url = await w.address(info).catch(() => null), open = await theirsNow(id);
    if (!open) {
      if (!url) throw away(id);
      return use(id, { steps: [], page: '/' }, stop);
    }
    const { now, page } = open, kept = await keep(id);
    const [o, inside, shot] = await Promise.all([outline(page), insideOf(page), kept.shot('now', now.shot!)]);
    await kept.end({ kind: 'look', page: pathOf(now.url), steps: [], shot, held: [], errors: now.errors.length, near: 'same', can: false });
    w.looked(id, null);
    return { content: [{ type: 'text', text: `${markUsed(kept.id)} ${report({ who: 'What the person has on their screen now.', title: now.title, url: now.url, errors: now.errors, said: w.said(id), outline: o, inside })}` }, picture(now.shot!)] };
  }

  interface Asked { steps: UseStep[]; go_on?: boolean | undefined; page?: string | undefined; screen?: 'browser' | 'phone' | undefined; pictures?: string | undefined }
  async function use(id: string, a: Asked, stop: AbortSignal): Promise<Answer> {
    for (const [i, s] of a.steps.entries()) { const no = useFault(s); if (no) throw Error(`Step ${i + 1}: ${no}`); }
    const info = w.info(id), signal = AbortSignal.any([stop, AbortSignal.timeout(LONGEST)]);
    const stopped = () => { if (signal.aborted) throw Error('Stopped.'); };
    stopped();
    let copy = copies.get(id)?.copy;
    /** Where the next picture for the person is made. That one opens the page for real, so only a page this copy could ask the server for. */
    let way: { page: string; screen: 'browser' | 'phone' } | null = null;
    if (a.go_on && (!copy || copy.gone)) throw Error('There is no copy to go on in: it closes after a few minutes. Call it again without "go_on".');
    if (!a.go_on) {
      drop(id);
      const gone = left.get(id), url = await w.address(info);
      stopped();
      if (!url) throw away(id);
      const fresh = a.page !== undefined || a.screen !== undefined, now = await theirsNow(id), open = fresh ? null : now;
      const start = new URL(a.page ?? '/', url);
      if (start.origin !== new URL(url).origin) throw Error('That page isn’t in this app.');
      // only the start and the page the person has open are asked of the server: any other address could do something by being opened
      const bare = (u: string) => u.replace(/#.*$/, ''), home = new URL('/', url).href, asks = now && bare(now.now.url) === bare(start.href) || bare(start.href) === home;
      const dir = await w.folder(id).catch(() => info.project);
      copy = await Copy.begin({ url, page: open && new URL(open.now.url).origin === new URL(url).origin ? open.now.url : asks ? start.href : home, ...(asks || open ? {} : { to: pathOf(start.href) }), place: placeOf(info.project, !samePath(dir, info.project) ? info.id : undefined), size: SIZE[a.screen ?? 'browser'], game: await w.isGame(dir).catch(() => false), ...(open ? { theirs: { page: open.page, shot: open.now.shot } } : {}) }, signal);
      if (left.get(id) !== gone) { copy.close(); throw Error('The work was closed meanwhile.'); }
      if (open) began.set(copy, { page: pathOf(open.now.url), size: copy.size });
      copies.set(id, { copy });
      if (fresh && asks) way = { page: pathOf(start.href), screen: a.screen ?? 'browser' };
    }
    // small models put quotes around it
    const each = /\beach\b/.test(a.pictures ?? ''), c = copy!, kept = await keep(id), shots: Electron.NativeImage[] = [];
    clearTimeout(copies.get(id)?.timer);
    try {
      await c.clock(true);
      const loads = a.go_on ? c.loaded() : 0, errors = a.go_on ? c.errors.length : 0, before = c.held.length;
      const did = await c.use(a.steps, signal, async (i, shot) => { await kept.shot(String(i), shot); if (each && shots.length < 6) shots.push(shot); });
      await c.overlay();
      if (c.gone) { drop(id); throw Error('The page of the copy stopped. The app can have crashed there.'); }
      const last = await c.shot(), [o, inside] = await Promise.all([outline(c.page), insideOf(c.page)]);
      await c.clock(false);
      const steps = did.steps.map((s, i) => (s.failed ? s : { ...s, shot: String(i) }));
      const shot = last ? await kept.shot('now', last) : undefined, held = c.held.slice(before);
      const save = () => {
        // where the app would send something, or stood elsewhere, doing it again in the person's own app could do something else than they saw
        const from = began.get(c), did = c.done.slice(0, firstStop(c.done)), can = !c.sends && c.near === 'same' && from !== undefined && did.length > 0;
        return kept.end({ kind: 'use', page: pathOf(c.page.getURL()), steps, ...(shot ? { shot } : {}), held, errors: ownErrors(c.errors.slice(errors), c.held.length + c.early.length > 0).length, near: c.near, can }, can ? did : [], from);
      };
      await save();
      // an app that saves by itself does that a second or more after the last key
      c.onSend = () => { if (!c.gone) void save().catch(() => undefined); };
      // only the page it began at: what was pressed after that isn't for the next picture
      w.looked(id, way);
      const text = report({
        who: `Your own copy of the app, which the person doesn't see.${a.steps.length ? ' It stays open for a few minutes: "go_on" does more in it.' : ''}`, ...(a.go_on ? {} : { near: c.near }), missing: a.go_on ? [] : c.lacks, title: c.page.getTitle(), url: c.page.getURL(), steps, why: did.why, loads,
        errors: c.errors, failed: c.failed, held: a.go_on ? held : [...c.early, ...held], said: w.said(id), outline: o, inside,
      });
      if (last && !each) shots.push(last);
      return { content: [{ type: 'text', text: `${markUsed(kept.id)} ${text}` }, ...shots.map(picture)] };
    } finally { lend(id); }
  }

  const answered = async (work: () => Promise<Answer>): Promise<Answer> => { try { return await work(); } catch (e) { return { isError: true, content: [{ type: 'text', text: e instanceof Error ? e.message : 'That did not work.' }] }; } };
  // it changes nothing outside the copy, and that is what these words tell an agent that asks before it uses a tool
  const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
  const serve = (id: string) => createSdkMcpServer({ name: 'cairvio', alwaysLoad: true, instructions: USE_HINT, tools: [
    tool('look', 'Shows what the person has on their screen in the app right now: a picture, the errors on the page, and what is on it. Use it first when they ask about something they see.', {}, (_a, extra) => answered(() => inTurn(id, () => look(id, signalOf(extra)))), { annotations }),
    tool('use', 'Uses the app to find something out: presses, types, scrolls, holds keys, drags to turn a 3D view or move a map. It happens in a copy that begins as the person\'s screen is now, so theirs stays as it is. The copy only gets from the server what the page asks for by itself while it opens; anything more is held back, and you hear that. Gives a picture and what is on the screen afterwards. The person sees in the chat what you did.', {
      steps: z.array(STEP).max(12).describe('What to do, in order. It stops at the first step that can\'t be done'),
      go_on: z.boolean().optional().describe('Go on in the copy as the last call left it'),
      page: z.string().optional().describe('Begin at the start of this page instead, like /plan. For a page that only the server can give, ask the person to open it'),
      screen: z.enum(['browser', 'phone']).optional().describe('Begin at the start of the page on a screen of this size'),
      pictures: z.string().optional().describe('Write each to get a picture after every step, at most 6. Leave it out for only the last'),
    }, (a, extra) => answered(() => inTurn(id, () => use(id, a, signalOf(extra)))), { annotations }),
  ] });
  const bridge = new Bridge(w.door, (id) => serve(id).instance);

  /** What an agent gets for this talk. */
  function extra(info: SessionInfo): Partial<Options> {
    if (!canLook(info)) return {};
    return { mcpServers: { cairvio: (info.agent ?? 'claude') === 'claude' ? serve(info.id) : bridge.config(info.id) }, allowedTools: ['mcp__cairvio__look', 'mcp__cairvio__use'] };
  }

  const read = async (session: string, id: string): Promise<(Used & { did: UseStep[]; began?: Began }) | null> => { const at = place(session, id); return at ? readFile(join(at, 'used.json'), 'utf8').then((t) => JSON.parse(t) as Used & { did: UseStep[]; began?: Began }, () => null) : null; };
  handle('used', async (session: string, id: string) => {
    const s = w.info(session).id, got = await read(s, String(id)), at = place(s, String(id));
    if (!got || !at) return null;
    const { did: _did, began: _began, ...used } = got, src = async (name?: string) => (name && /^(?:\d{1,2}|now)$/.test(name) ? readFile(join(at, `${name}.jpg`)).then((b) => `data:image/jpeg;base64,${b.toString('base64')}`, () => undefined) : undefined);
    return { ...used, now: await src(used.shot), pictures: await Promise.all(used.steps.map((x) => src(x.shot))) };
  });

  let showing: AbortController | null = null;
  /** Does it once more in the person's own app, because they pressed for it: with a pointer they can follow, up to where the app would send something. */
  handle('used-show', async (session: string, id: string): Promise<string | null> => {
    if (showing) { showing.abort(); return null; }
    const at = place(w.info(session).id, String(id)), done = at && await stat(join(at, 'used.json')).catch(() => null);
    // time for an app that saves by itself to have tried that in the copy
    if (done) await new Promise((r) => setTimeout(r, Math.max(0, Math.min(3000, done.mtimeMs + 3000 - Date.now()))));
    const got = await read(w.info(session).id, String(id)), live = w.live(session), page = live?.web;
    if (!got?.can || !got.began) return got ? 'In the copy your app asked for something that can save or send, so try it yourself.' : 'This isn’t kept anymore.';
    if (!live?.shown || !page) return 'Open your app beside the talk first.';
    if (w.busy() || live.marked) return 'Something else is busy in your app. Try it again in a moment.';
    const [width, height] = await page.executeJavaScript('[innerWidth, innerHeight]').catch(() => [0, 0]) as [number, number], zoom = page.getZoomFactor(), size = got.began.size;
    if (showing) return null;
    if (pathOf(page.getURL()) !== got.began.page) return `Your app is on another page now. Go to ${got.began.page} first.`;
    if (Math.abs(width * zoom - size.width) > 8 || Math.abs(height * zoom - size.height) > 8) return 'Your app has another size now, so the same places are elsewhere. Ask the agent to try it again.';
    const stop = showing = new AbortController(), hand = { x: 24, y: 24 };
    live.drives(true);
    try {
      for (const step of got.did) {
        if (stop.signal.aborted || page.isDestroyed()) return null;
        const why = await act(page, step, { hand, seen: true, may: (names) => !names.some(yours) });
        if (why === OWN) return `“${step.on ?? 'What stands there'}” is yours to press.`;
        if (why) return `It stopped at “${useSays(step)}”: your screen is different from the copy there.`;
      }
      return null;
    } catch { return 'Your app was closed halfway.'; } finally { showing = null; live.drives(false); void unpoint(page).catch(() => undefined); }
  });

  return { extra, bypass: (id: string, command: string) => goesAround(command, heldIn(id)), /** Its work is finished, or its app goes: nothing of it stays open. */ letGo, closeAll: () => { for (const id of [...copies.keys()]) letGo(id); bridge.close(); } };
}

const pathOf = (url: string) => { try { const u = new URL(url); return `${u.pathname}${u.search}${u.hash}`; } catch { return '/'; } };
/** Where the copy began, so it is only shown in an app that stands the same. */
interface Began { page: string; size: { width: number; height: number } }
const began = new WeakMap<Copy, Began>();
const signalOf = (extra: unknown) => (extra as { signal?: AbortSignal } | undefined)?.signal ?? new AbortController().signal;
/** In the person's own app these are theirs to press: what throws away, pays or sends. What the app keeps by itself is their real work too. */
const CLEARS = /\b(?:clear|reset|empty|archive|discard|overwrite|restore|leeg\w*|wissen|herstel\w*)\b/i;
const yours = (name: string) => theirs({ do: 'press' }, [name]) || (name.length <= 80 && CLEARS.test(name));
const firstStop = (all: UseStep[]) => { const at = all.findIndex((s) => isSecret(s) || (s.do === 'press' && s.on !== undefined && yours(s.on))); return at < 0 ? all.length : at; };
