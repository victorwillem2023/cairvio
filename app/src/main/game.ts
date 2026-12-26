import { randomUUID } from 'node:crypto';
import { nativeImage, type WebContents } from 'electron';
import { CLOCK, clockSource } from '../engine/clock';
import { feelOf, keepFeel, lookFeel, readFeel, turnFeel } from '../engine/feel';
import { insideNote, lookInside, pressInside, readInside } from '../engine/inside';
import { keyOf } from '../shared/keys';
import { MOST_CALL, MOST_PLAY, said, spread, type Hands, type Move, type Playtester, type Saw } from '../engine/playtest';
import { ring, Tape } from '../engine/tape';
import { theirs } from '../engine/trying';
import { clock, KINDS, type Feel, type Found, type GameNow, type Whose } from '../shared/game';
import type { Inside } from '../shared/types';
import { samePath } from '../engine/worktree-env';
import type { LiveApp, PointedAt } from './live';
import { handlePlayers, type PlayersNeed } from './players';
import { LOADING } from './shoot';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  /** The app of this session, when that is what the window shows. */
  live: (session: string) => LiveApp | null;
  /** The folder the app of this session runs from. */
  folder: (session: string) => Promise<string | null>;
  mayChange: (session: string) => void;
  isGame: (folder: string) => Promise<boolean>;
  /** Opens the app of the session again, as the person had it, on this page of it. Says whether that worked. */
  reopen: (session: string, page: string) => Promise<boolean>;
  /** The folder for what the person points at in this session. */
  notes: (session: string) => string;
  project: (session: string) => string;
  tester: Playtester;
  /** Something else tries the app out now. */
  busy: () => boolean;
  tell: (now: GameNow) => void;
  forWindow: (p: PointedAt) => { id: string; label: string; picture?: string };
  players: PlayersNeed;
}

/** How often a picture is kept while the person plays, and while the tester does. Its width in pixels, and how well it is kept. */
const EVERY = 150, TESTER_EVERY = 250, WIDE = 720, QUALITY = 72;
/** What an engine says at each start and no player notices: Godot with threads does. */
const NOTHING_WRONG = /^Blocking on the main thread is very dangerous/;
/** An export is stopped after five minutes, and then its page says so. */
const MOST_MADE = 330_000;
const MAKING = 'Your game is still being made';
const STARTING = 'Your game is still starting';
/** How long a game may be busy with its own start. A large 3D game answers nothing while it builds its world. The person can always press Stop. */
const PATIENCE = 180_000;
const FELL = 'Your game stopped by itself while it started. Maybe it needs more memory than there is.';
const FROZEN = 'Your game didn’t answer for three minutes. Maybe it froze while it started.';
/** Runs in the page: true when there is no game in it yet, only nothing or what tools/preview.mjs shows while the game is made. */
const UNMADE = `!document.body?.childElementCount || Boolean(document.getElementById('cairvio-making'))`;
/** How often the game is asked what it knows of itself. */
const ASK = 500;
/** Without a key or a click for this long nobody plays, and then nothing is kept. */
const IDLE = 45_000;
/** Runs in the page: somebody types words there, and those are nobody's business. A frame that can't be looked into counts as one too. */
const TYPING = `(() => { let e = document.activeElement; for (let i = 0; e && i < 20; i++) { let to = e.shadowRoot?.activeElement; if (!to && e.tagName === 'IFRAME') { try { to = e.contentDocument?.activeElement; } catch { /* not ours to see */ } if (!to) return true; } if (!to) break; e = to; } return Boolean(e && (e.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(e.tagName))); })()`;
/** These say nothing about what was typed. Every other key can be a letter on somebody's keyboard, also one that is called Semicolon. */
const TELLS = (key: string) => !/^(?:Arrow\w+|Space|Enter|Escape|Tab|(?:Shift|Control|Alt|Meta)(?:Left|Right)?|F\d+|Home|End|PageUp|PageDown)$/.test(key);

const small = (shot: Electron.NativeImage, width = WIDE) => (shot.getSize().width > width ? shot.resize({ width }) : shot);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A page that hangs never answers. */
const within = <T>(what: Promise<T>, ms: number): Promise<T | null> => new Promise((done) => {
  const late = setTimeout(() => done(null), ms);
  what.then((v) => { clearTimeout(late); done(v); }, () => { clearTimeout(late); done(null); });
});

/**
 * Waits until the page is in. A game made in an engine can answer at once and send its page minutes later, when it is exported, and that is
 * not a game that hangs. `there`: whether its first words came; `making`: hears it when it takes long. Says why when it doesn't come.
 */
async function arrives(page: WebContents, signal: AbortSignal, there: () => boolean, making: (what: string) => void): Promise<string | null> {
  const from = Date.now(), gone = () => Date.now() - from;
  /** When the page answered last, and since when there is something in it. */
  let heard = from, filled = 0;
  while (!signal.aborted && !page.isDestroyed() && page.isLoadingMainFrame()) {
    await wait(50);
    if (!there()) { if (gone() > PATIENCE) return 'Your game took too long to open.'; continue; }
    if (gone() < 3000) continue;
    // a page that waits for the rest of itself still answers. The page itself would only answer once it is in, so its frame is asked
    const empty = await within(page.mainFrame.executeJavaScript(UNMADE) as Promise<boolean>, 3000);
    if (empty === null) { making(STARTING); if (Date.now() - heard > PATIENCE) return FROZEN; continue; }
    heard = Date.now();
    if (empty) {
      making(MAKING);
      if (gone() > MOST_MADE) return 'Your game is still being made. Let it play once you see it.';
    } else if ((filled ||= heard) < heard - PATIENCE) return 'Something in your game never finishes loading.';
    await wait(200);
  }
  return null;
}

/** What a game gets beside it: its last minutes to go back to, its own numbers as sliders, and an agent that plays it. */
export function handleGame(handle: Handle, w: With) {
  /** The session whose game is open, once it is known to be one. */
  let on: string | null = null;
  let tapes: Record<Whose, Tape> = { you: new Tape('you'), tester: new Tape('tester', MOST_PLAY + 60_000) };
  /** What the person looks back at. It stays as it was while the game goes on. */
  let held: Tape | null = null;
  let test: { session: string; /** Where the game starts, and the page of it that the person was on. */ url: string; was: string; stop: AbortController; now: NonNullable<GameNow['tester']> } | null = null;
  /** The sliders the person moved and hasn't kept. A page that loads again would forget them. */
  let moved = new Map<string, number>();
  /** The numbers as the game's code has them, since the last look. */
  let kept = new Map<string, number>();
  /** What a moved slider was before that, for a game whose numbers aren't in a file yet. */
  let before = new Map<string, number>();
  const forget = (key: string) => { moved.delete(key); before.delete(key); };
  const withMoved = (f: Feel): Feel => { kept = new Map(f.knobs.map((k) => [k.key, k.kept])); return { ...f, knobs: f.knobs.map((k) => (moved.has(k.key) ? { ...k, moved: true as const } : k)) }; };
  const now = (session: string): GameNow => ({ session, rolling: on === session && tapes.you.frames.length > 1, tester: test?.session === session ? { ...test.now, found: [...test.now.found] } : null });
  const news = () => { for (const s of new Set([test?.session, on])) if (s) w.tell(now(s)); };

  const inside = async (page: WebContents): Promise<Inside | null> => readInside(await within(page.executeJavaScript(lookInside()), 1500));
  const feelIn = (page: WebContents) => within(page.executeJavaScript(lookFeel()), 1500);
  /** Gives the page the moved sliders again. Says whether it took them all: a game can set up its numbers long after it loaded. */
  const again = async (page: WebContents) => { let all = true; for (const k of [...moved.keys()]) { const v = moved.get(k); if (v !== undefined && await within(page.executeJavaScript(turnFeel(k, v)), 1500) !== true) all = false; } return all; };
  const againUntil = async (page: WebContents) => { for (let i = 0; i < 40 && moved.size && !page.isDestroyed(); i++) { if (await again(page).catch(() => false)) return; await wait(500); } };

  const people = handlePlayers(handle, {
    ...w, ...w.players, inside, folder: async (id) => await w.folder(id).catch(() => null) ?? w.project(id), small: (shot) => small(shot, 480).toJPEG(60),
    busy: () => (test?.now.busy ? 'An AI is playing your game. Stop that first.' : w.busy() ? 'Cairvio is trying something in your app. Wait until that is done.' : null),
  });

  /** Keeps what the person plays, for as long as this page is open. */
  function roll(page: WebContents, session: string) {
    const tape = tapes.you, live = w.live(session)!;
    let busy = false, asked = 0, told = false, played = Date.now(), last: Promise<unknown> = Promise.resolve();
    const quiet = () => test?.now.busy || people.playing() || held || !live.shown || page.isLoadingMainFrame();
    const at = () => Date.now();
    const timer = setInterval(async () => {
      if (busy || quiet() || Date.now() - played > IDLE) return;
      busy = true;
      try {
        const when = at(), shot = await within(page.capturePage(), 1500);
        if (shot && !shot.isEmpty() && !quiet()) tape.add(when, small(shot).toJPEG(QUALITY));
        if (when - asked >= ASK) { asked = when; const i = await inside(page); if (i) tape.state(when, insideNote(i)); }
        if (!told && tape.frames.length > 1) { told = true; news(); }
      } catch { /* the page went away */ } finally { busy = false; }
    }, EVERY);
    timer.unref();
    page.on('input-event', (_e, input) => {
      if (quiet()) return;
      if (!/^(?:mouseMove|mouseEnter|mouseLeave)$/.test(input.type)) played = at();
      const e = input as { type: string; key?: string; code?: string; button?: string };
      const key = e.code?.replace(/^(?:Key|Digit|Numpad(?=\d))/, '') || e.key, when = at();
      if (/^(?:rawKeyDown|keyDown)$/.test(e.type) && key) {
        // asked at the key itself, because a field can have come in front just before it
        last = last.then(async () => { if (!TELLS(key) || await within(page.executeJavaScript(TYPING), 400) === false) tape.key(when, key, true); }).catch(() => undefined);
      } else if (e.type === 'keyUp' && key) last = last.then(() => tape.key(when, key, false));
      else if (e.type === 'mouseDown' || e.type === 'mouseUp') tape.key(at(), `Mouse ${e.button ?? 'left'}`, e.type === 'mouseDown');
    });
    page.on('blur', () => { const when = at(); last = last.then(() => tape.letGo(when)); });
    page.on('console-message', (e) => { if (e.level === 'error' && !NOTHING_WRONG.test(e.message) && !test?.now.busy) tape.fault(at(), e.message); });
    page.on('did-stop-loading', () => { if (moved.size) setTimeout(() => { void againUntil(page); }, 150).unref(); });
    return () => clearInterval(timer);
  }
  let stopRolling = () => undefined as void;
  const rolled = new WeakSet<WebContents>();

  const isIt = async (session: string): Promise<boolean> => {
    // what somebody else plays never comes on the maker's own recording
    if (people.playing()) return true;
    const live = w.live(session), page = live?.web, folder = await w.folder(session).catch(() => null);
    if (!live || !page) return false;
    const game = (folder ? await w.isGame(folder).catch(() => false) : false) || Array.isArray(await feelIn(page));
    if (!game || w.live(session)?.web !== page) return game;
    if (on !== session) { on = session; tapes = { ...tapes, you: new Tape('you') }; held = null; moved = new Map(); before = new Map(); }
    if (!rolled.has(page)) {
      rolled.add(page);
      // the moment that was looked back at was of the page before this one, and nothing is kept while one is held
      held = null;
      stopRolling();
      stopRolling = roll(page, session);
      page.once('destroyed', stopRolling);
      // it loaded before anybody listened here
      void againUntil(page);
    }
    news();
    return true;
  };
  handle('game-is', isIt);
  handle('game-hold', (whose: Whose) => {
    const tape = tapes[whose === 'tester' ? 'tester' : 'you'];
    if (!tape.frames.length) return null;
    held = tape.held();
    return held.told();
  });
  const heldAt = (n: unknown) => held?.frames[Number(n)] ?? null;
  handle('game-frame', (_whose: Whose, n: number) => { const f = heldAt(n); return f ? `data:image/jpeg;base64,${f.jpeg.toString('base64')}` : ''; });
  handle('game-on', () => { held = null; });

  /** A picture with a ring where the person pointed. */
  const ringed = (jpeg: Buffer, spot: { x: number; y: number } | null) => {
    const shot = nativeImage.createFromBuffer(jpeg);
    if (!spot || !(spot.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1)) return shot;
    const { width, height } = shot.getSize();
    return nativeImage.createFromBitmap(ring(shot.toBitmap(), width, height, spot.x, spot.y), { width, height });
  };
  handle('game-moment', async (_whose: Whose, n: number, spot: { x: number; y: number } | null) => {
    const f = heldAt(n), live = on ? w.live(on) : null;
    if (!f || !held || !live) return null;
    const from = held.frames[0]!.at;
    return w.forWindow(await live.told(`Your game at ${clock(f.at - from)}`, {
      about: held.whose === 'you' ? 'A moment from my own play, picked from the recording. The picture beside this file is that moment; the others show how it came to it.' : 'A moment from what the playtester played.',
      ...(spot ? { iPointedAt: { fromTheLeft: `${Math.round(spot.x * 100)}%`, fromTheTop: `${Math.round(spot.y * 100)}%`, note: 'There is a white ring around it in the picture.' } } : {}),
      ...held.about(Number(n)),
    }, ringed(f.jpeg, spot), held.strip(Number(n)).map((s) => ({ name: `${s.off < 0 ? 'before' : 'after'}-${Math.abs(s.off)}s`, jpeg: s.jpeg }))));
  });

  handle('game-feel', async (session: string): Promise<Feel | null> => {
    const page = w.live(session)?.web;
    if (!page || page.isLoadingMainFrame()) return null;
    const folder = await w.folder(session).catch(() => null);
    let from = await feelIn(page);
    // changed code can come in without the page loading again, and brings the numbers of the code with it
    if (!test?.now.busy && readFeel(from)?.some((k) => moved.has(k.key) && moved.get(k.key) !== k.value)) { await again(page); from = await feelIn(page); }
    const feel = await feelOf(folder, from, before);
    return feel && withMoved(feel);
  });
  handle('game-turn', async (key: string, value: number, done: boolean) => {
    const page = on ? w.live(on)?.web : null;
    if (!page || !Number.isFinite(value)) return;
    const k = String(key), was = kept.get(k);
    // it counts as moved before the game answers, so Keep right after it has it too
    if (was === value) forget(k); else if (was !== undefined) { if (!moved.has(k)) before.set(k, was); moved.set(k, value); }
    await within(page.executeJavaScript(turnFeel(k, value)), 1500);
    // the keys belong to the game again, not to the slider
    if (done === true) page.focus();
  });
  handle('game-keep', async (session: string): Promise<Feel> => {
    w.mayChange(session);
    const page = w.live(session)?.web, folder = await w.folder(session);
    if (!page) throw Error('Your game isn’t running.');
    if (!folder) throw Error('This work has no folder of its own anymore, so there is no place to keep it.');
    await again(page);
    const mine = [...moved];
    if (!mine.length) throw Error('There was nothing to keep. Move a slider first.');
    const { feel, missing } = await keepFeel(folder, await feelIn(page), new Map(mine), before);
    // one that was pulled on meanwhile isn't kept yet
    for (const [k, v] of mine) if (moved.get(k) === v && !missing.includes(k)) forget(k);
    if (missing.length) throw Error(`${missing.map((k) => `“${feel.knobs.find((x) => x.key === k)?.name ?? k}”`).join(' and ')} couldn’t be kept: ${missing.length === 1 ? 'it isn’t' : 'they aren’t'} in ${feel.file} yet. Ask your agent to put ${missing.length === 1 ? 'it' : 'them'} there.`);
    return withMoved(feel);
  });

  handle('game-play', async (session: string): Promise<string | null> => {
    if (test?.now.busy) return 'It is playing already.';
    if (people.playing()) return 'Somebody is playing your game.';
    if (w.busy()) return 'Cairvio is trying something in your app. Wait until that is done.';
    const live = w.live(session), opened = live?.opened;
    if (!live || !opened) return 'Open your game first.';
    held = null;
    // somebody who looked back at a moment a second ago has the game coming back on the screen
    for (let i = 0; i < 40 && !live.shown; i++) await wait(50);
    if (!live.shown || w.live(session) !== live) return 'Open your game first.';
    if (test?.now.busy) return 'It is playing already.';
    // after the last playtest the game opened again where the person was, and a new player starts at the beginning
    const url = test?.session === session && test.was === opened ? test.url : opened;
    const was = live.at ?? opened, stop = new AbortController(), tape = new Tape('tester', MOST_PLAY + 60_000);
    test = { session, url, was, stop, now: { busy: true, doing: 'Opening your game', found: [] } };
    tapes = { ...tapes, tester: tape };
    const mine = test;
    news();
    live.drives(true);
    let page: WebContents | null = null;
    try {
      // a player of its own: nothing the person saved in the game is seen or changed
      const opening = live.open(url, w.project(session), w.notes(session), true);
      // the page there is now, and no other one: what comes in its place is the person's own, with their saved game
      page = live.web;
      if (!page) throw Error('Your game was closed.');
      page.once('destroyed', () => stop.abort('Your game was closed.'));
      const halted = new Promise<void>((r) => { stop.signal.addEventListener('abort', () => r(), { once: true }); });
      let there = false;
      page.once('did-navigate', () => { there = true; });
      const making = (what: string) => { if (mine.now.busy && mine.now.doing !== what) { mine.now.doing = what; news(); } };
      // it starts loading a moment after it is asked to
      const comes = wait(100).then(() => arrives(page!, stop.signal, () => there, making));
      const no = await Promise.race([opening.then(() => null), comes, halted.then(() => null)]);
      if (stop.signal.aborted || live.web !== page) throw Error('Your game was closed.');
      if (no) throw Error(no);
      /** A game that hangs answers nothing anymore, and Stop still has to stop it. */
      const orHalted = async <T>(what: Promise<T>): Promise<T> => { const done = await Promise.race([what, halted]); if (stop.signal.aborted) { what.catch(() => undefined); throw Error(String(stop.signal.reason)); } return done as T; };
      // a game can freeze right after it loaded
      let quiet = 0;
      const late = setInterval(() => { if (page!.isDestroyed() || page!.isLoadingMainFrame()) return; quiet += 500; if (quiet >= PATIENCE + 30_000) stop.abort(FROZEN); }, 500);
      const hands = await orHalted(handsOf(page, tape, stop.signal, inside, url, making)).finally(() => clearInterval(late));
      const end = await orHalted(w.tester({
        folder: await w.folder(session).catch(() => null) ?? w.project(session), stop, hands,
        doing: (what) => { if (mine.now.busy) { mine.now.doing = what; news(); } },
        found: (f) => {
          const at = Math.min(f.at, tape.frames.at(-1)?.at ?? 0);
          mine.now.found.push({ ...f, at, id: randomUUID() });
          tape.marks.push({ at, kind: f.kind, say: f.say });
          news();
        },
      }));
      if (end) mine.now.end = end;
    } catch (e) {
      mine.now.why = stop.signal.aborted ? String(stop.signal.reason) : e instanceof Error ? e.message : 'It stopped halfway.';
    } finally {
      mine.now.busy = false;
      live.drives(false);
      if (page && !page.isDestroyed() && page.debugger.isAttached()) page.debugger.detach();
      // only when the window still shows this game: the person can have gone somewhere else
      if (w.live(session) === live && page && live.web === page) {
        // what doesn't answer now still gets its page back: the tester's own would stand still for good
        if (!(await w.reopen(session, was).catch(() => false)) && live.web === page) void live.open(was, w.project(session), w.notes(session), false, await w.folder(session).then((f) => (f && !samePath(f, w.project(session)) ? session : undefined), () => undefined));
        for (let i = 0; i < 60 && live.web?.isLoadingMainFrame(); i++) await wait(50); await isIt(session).catch(() => false);
      }
      news();
    }
    return null;
  });
  const stopTest = (why = 'You stopped it.') => { test?.stop.abort(why); };
  handle('game-stop', () => stopTest());
  handle('game-picked', async (ids: string[]) => {
    const live = test ? w.live(test.session) : null;
    if (!test || !live) return null;
    const picks = test.now.found.filter((f) => ids.includes(f.id)), tape = tapes.tester;
    if (!picks.length) return null;
    const frameOf = (f: Found) => tape.frames.findLast((x) => x.at <= f.at) ?? tape.frames[0];
    const first = frameOf(picks[0]!);
    return w.forWindow(await live.told(picks.length === 1 ? 'What the playtester found' : `${picks.length} things the playtester found`, {
      about: 'Another agent played this game, only from its screen, and noticed these. It can be wrong: look in the code first whether it is so. Each has its own picture beside this file.',
      found: picks.map((f, i) => ({ nr: i + 1, kind: KINDS[f.kind], say: f.say, ...(f.tip ? { itsIdea: f.tip } : {}), ...tape.about(Math.max(0, tape.frames.findLastIndex((x) => x.at <= f.at))) })),
    }, null, picks.flatMap((f, i) => { const at = frameOf(f); return at ? [{ name: `found-${i + 1}`, jpeg: at.jpeg }] : []; }))
      .then((note) => ({ ...note, ...(first ? { picture: nativeImage.createFromBuffer(first.jpeg).resize({ width: 360 }).toDataURL() } : {}) })));
  });

  return {
    /** The window shows something else, or nothing. */
    closed: () => { stopTest('Your game was closed halfway.'); people.closed(); stopRolling(); on = null; held = null; moved = new Map(); before = new Map(); },
    playing: () => Boolean(test?.now.busy) || people.playing(),
    /** The window is somebody else's: they play, or answer the questions after it. */
    seated: () => people.playing() || people.asking(),
    /** It plays, and nobody stopped it: its page stays. */
    going: () => Boolean(test?.now.busy && !test.stop.signal.aborted) || people.playing(),
  };
}

/** Keys and a mouse for a page whose time is ours. They reach the page also while the window itself isn't in front. */
export async function handsOf(page: WebContents, tape: Tape, signal: AbortSignal, inside: (page: WebContents) => Promise<Inside | null>, first: string, making: (what: string) => void = () => undefined): Promise<Hands> {
  const { debugger: way } = page;
  way.attach('1.3');
  await way.sendCommand('Page.enable');
  await way.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: clockSource() });
  await way.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
  await way.sendCommand('Animation.enable').catch(() => undefined);
  page.setBackgroundThrottling(false);

  /** How long the game ran before it was started over, so the recording is one line. */
  let before = 0, loads = 0, stands = 0, played = 0;
  /** The game answers nothing anymore, so nothing is asked of it until it starts over. */
  let frozen = false, heardAt = Date.now();
  /** The page that loads now sent its first words. */
  let there = true;
  let down = new Map<string, NonNullable<ReturnType<typeof keyOf>>>(), pointer: { x: number; y: number; down: boolean } | null = null;
  const errors: string[] = [], heard = new Set<string>();
  let lastAt = 0;
  page.on('console-message', (e) => { if (e.level === 'error' && !NOTHING_WRONG.test(e.message) && !signal.aborted) { tape.fault(lastAt, e.message); if (!heard.has(e.message) && errors.length < 12) { heard.add(e.message); errors.push(e.message.slice(0, 300)); } } });
  page.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { loads++; there = false; } });
  page.on('did-navigate', () => { there = true; });

  // a message of the game holds the whole page until somebody answers it
  way.on('message', (_e, method, params: { type?: string; message?: string }) => {
    if (method !== 'Page.javascriptDialogOpening') return;
    if (params.type !== 'beforeunload') errors.push(`The game showed a message and waited for an answer: “${String(params.message).slice(0, 200)}”. It is ${params.type === 'alert' ? 'closed' : 'answered with no'}.`);
    void way.sendCommand('Page.handleJavaScriptDialog', { accept: params.type === 'alert' || params.type === 'beforeunload' }).catch(() => undefined);
  });
  // a game that asks “leave this page?” would never start over
  page.on('will-prevent-unload', (e) => e.preventDefault());
  const send = (what: string, how: object) => within(way.sendCommand(what, how), 3000);

  const stopped = () => { if (signal.aborted) throw Error(String(signal.reason)); };
  const ask = async <T>(code: string, ms = 3000) => { const said = await within(page.executeJavaScript(`window.${CLOCK}?.${code}`) as Promise<T>, ms); if (said !== null) heardAt = Date.now(); return said; };
  const still = (on: boolean) => send('Animation.setPlaybackRate', { playbackRate: on ? 0 : 1 });
  const hold = async () => { await ask('hold()'); await still(true); stands = loads; };
  const loaded = async () => {
    const why = await arrives(page, signal, () => there, making);
    stopped();
    if (why) { frozen = why === FROZEN; throw Error(why); }
  };
  /** Whether it answers nothing anymore. A big game can be busy for a while, building a level; a frozen one never comes back. */
  const stuck = async () => {
    for (let i = 0; i < 5; i++) { stopped(); await loaded(); if (typeof await ask('now()') === 'number') return (frozen = false); }
    return (frozen = true);
  };
  /**
   * Waits until the game itself runs, because its page is in long before that: an engine still fetches its parts, and a large game then builds
   * its world and answers nothing meanwhile. Only here is it that patient. Later on a game that says nothing for so long is frozen.
   */
  const started = async (from: number) => {
    for (;;) {
      stopped();
      if (page.isCrashed()) throw Error(FELL);
      await loaded();
      const loads = await within(page.executeJavaScript(LOADING) as Promise<boolean>, 3000);
      if (loads === false) { heardAt = Date.now(); return; }
      if (Date.now() - from > 3000) making(STARTING);
      if (Date.now() - from > PATIENCE) { if (loads) return; frozen = true; throw Error(FROZEN); }
      await wait(200);
    }
  };
  const time = async () => { const t = await ask<number>('now()'); if (t !== null && t !== undefined) lastAt = Math.max(lastAt, before + t); return lastAt; };
  /** The page as it is now, on the recording and for the tester. */
  const shoot = async (): Promise<{ at: number; jpeg: Buffer } | null> => {
    const at = await time(), shot = await within(page.capturePage(), 3000);
    if (!shot || shot.isEmpty()) return null;
    const jpeg = small(shot).toJPEG(QUALITY);
    tape.add(at, jpeg);
    return { at, jpeg };
  };
  const start = async () => {
    before = lastAt;
    const nth = loads;
    // what is stuck in a loop doesn't hear that it should load something else
    if (frozen) { page.forcefullyCrashRenderer(); await wait(300); frozen = false; }
    down = new Map(); pointer = null;
    void page.loadURL(first).catch(() => undefined);
    // going to another # of the same page loads nothing
    for (let i = 0; i < 60 && loads === nth && !signal.aborted; i++) { if (i === 10) page.reload(); await wait(50); }
    await loaded();
    if (loads === nth) throw Error('The game would not start over.');
    // both waits together: a game that answers but keeps showing its bar is played as it is after that
    const from = Date.now();
    await started(from);
    // what a game shows first can wait for its own pictures and a countdown
    await wait(900);
    // the first picture of a large game can take it long too
    await started(from);
    if (await stuck()) throw Error(FROZEN);
    await hold();
  };

  /** The page can load again while the tester thinks: the agent changed the code, or the person pressed Reload. Then its clock is a new one. */
  const caught = async (): Promise<string> => {
    stopped();
    // the time it was thinking itself is no time the game didn't answer
    if (!frozen) heardAt = Date.now();
    if (stands === loads) {
      if (!frozen) return '';
      if (await stuck()) throw Error('The game still doesn’t answer. Start it over to go on.');
      await hold(); await release();
      return 'The game answers again: it was busy, not frozen.';
    }
    // what was held down belonged to the page before this one
    down = new Map(); pointer = null; frozen = false; before = lastAt;
    await loaded(); await wait(300);
    if (await stuck()) throw Error('The game still doesn’t answer. Start it over to go on.');
    await hold();
    return 'The game loaded again by itself since your last move, because its code changed or somebody pressed reload. So it started over.';
  };

  const key = (k: NonNullable<ReturnType<typeof keyOf>>, isDown: boolean) => {
    tape.key(lastAt, k.name, isDown);
    const { name: _n, text, ...what } = k;
    return send('Input.dispatchKeyEvent', { type: isDown ? (text ? 'keyDown' : 'rawKeyDown') : 'keyUp', ...what, ...(isDown && text ? { text } : {}) });
  };
  /** What a key like Enter would press now. */
  const pressable = async (k: { name: string }) => {
    if (k.name !== 'Enter' && k.name !== 'Space') return;
    const names = await within(page.executeJavaScriptInIsolatedWorld(1207, [{ code: `(${underneath.toString()})(-1, -1)` }]) as Promise<string[]>, 1500) ?? [];
    if (theirs({ do: 'press' }, names)) throw Error(`“${names[0]}” is the person’s own to press. Go on without it.`);
  };
  const mouse = async (to: { x: number; y: number; down: boolean }) => {
    const { width, height } = await sizeOf();
    const at = { x: Math.round(to.x * (width - 1)), y: Math.round(to.y * (height - 1)) };
    const was = pointer?.down ?? false;
    if (to.down && !was) {
      const names = await within(page.executeJavaScriptInIsolatedWorld(1207, [{ code: `(${underneath.toString()})(${at.x}, ${at.y})` }]) as Promise<string[]>, 1500) ?? [];
      if (theirs({ do: 'press' }, names)) throw Error(`“${names[0]}” is the person’s own to press. Go on without it.`);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, button: was ? 'left' : 'none', buttons: was ? 1 : 0 });
    if (to.down !== was) { tape.key(lastAt, `Mouse at ${Math.round(to.x * 100)}%, ${Math.round(to.y * 100)}%`, to.down); if (!to.down) tape.letGo(lastAt); await send('Input.dispatchMouseEvent', { type: to.down ? 'mousePressed' : 'mouseReleased', ...at, button: 'left', buttons: to.down ? 1 : 0, clickCount: 1 }); }
    pointer = to;
  };
  const sizeOf = async () => (await within(page.executeJavaScriptInIsolatedWorld(1207, [{ code: '({ width: innerWidth, height: innerHeight })' }]) as Promise<{ width: number; height: number }>, 1500)) ?? { width: 1280, height: 800 };
  const release = async () => {
    // a game that is only busy still has to hear later that they were let go
    if (frozen) { tape.letGo(lastAt); return; }
    for (const k of down.values()) await key(k, false).catch(() => undefined);
    down = new Map();
    if (pointer?.down) await mouse({ ...pointer, down: false }).catch(() => undefined);
  };
  /** Lets the game run this long. Meanwhile pictures are taken for the recording. A game that loads its own page again is caught at its start. */
  const run = async (ms: number) => {
    stopped();
    const nth = loads, from = lastAt;
    await still(false);
    let over = false;
    const film = (async () => { for (;;) { await wait(TESTER_EVERY); if (over || signal.aborted || loads !== nth) return; await shoot().catch(() => null); } })();
    const went = ask<number>(`run(${ms})`, ms * 4 + 4000).then((t) => t);
    const answer = await Promise.race([went, (async () => { while (!over && loads === nth && !signal.aborted) await wait(40); })()]);
    over = true;
    if (answer === null && loads === nth && !signal.aborted) { if (await stuck()) { lastAt = from + ms; return; } await hold(); }
    if (loads !== nth) { lastAt = from + ms; before = lastAt; await loaded(); await wait(300); await hold(); } else { await still(true); await time(); }
    await film;
    stopped();
  };

  const tell = async (from: number, pictures: { at: number; jpeg: Buffer }[], note = ''): Promise<Saw> => {
    const now = frozen ? null : await inside(page).catch(() => null);
    const about = insideNote(now) as { whatTheAppSaysAboutItself?: Record<string, unknown>; switchedOn?: string[] };
    if (now) tape.state(lastAt, about);
    const jumps = now?.actions.map((a) => a.name) ?? [];
    const wrong = errors.splice(0);
    return {
      at: lastAt,
      pictures: pictures.map((p) => ({ data: p.jpeg.toString('base64'), mimeType: 'image/jpeg' })),
      said: [
        note,
        frozen ? `The game has not answered for ${Math.round((Date.now() - heardAt) / 1000)} seconds. It may be frozen, and then what you did just before this is worth reporting. Look once more, and start it over when it still doesn’t answer.` : pictures.length ? '' : 'The game gave no picture this time.',
        pictures.length > 1 ? `Played from ${said(from)}. The pictures are at ${pictures.map((p) => said(p.at)).join(', ')}.${frozen ? '' : ' The last one is now.'}` : `It is ${said(lastAt)} in the game now.`,
        about.whatTheAppSaysAboutItself ? `The game says about itself: ${JSON.stringify(about.whatTheAppSaysAboutItself)}` : '',
        jumps.length ? `Its own jumps and switches: ${jumps.join(', ')}` : '',
        wrong.length ? `New errors on the page:\n${wrong.join('\n')}` : '',
        played > MOST_PLAY - 60_000 ? `You have ${Math.max(0, Math.round((MOST_PLAY - played) / 1000))} seconds of play left. Finish what you are at.` : '',
      ].filter(Boolean).join('\n'),
    };
  };
  const now = async () => {
    // letting go of a key or the mouse can be what freezes it
    if (frozen || (await ask('drawn()') === null && await stuck())) return [];
    const p = await shoot();
    return p ? [p] : [];
  };
  await start();
  await shoot();

  return {
    async play(moves: Move[], many: number) {
      stopped();
      const total = moves.reduce((n, m) => n + m.ms, 0);
      if (total > MOST_CALL) throw Error(`This is ${total} ms together. Play at most ${MOST_CALL} ms in one call, and look in between.`);
      if (total && played + total > MOST_PLAY) throw Error('The time for this playtest is used up. Say what you found, and finish.');
      const all = moves.map((m) => ({ ...m, keys: (m.keys ?? []).map((k) => { const found = keyOf(k); if (!found) throw Error(`There is no key called “${k}”. Use names like ArrowRight, Space, Enter, or a letter.`); return found; }) }));
      const news = await caught(), from = lastAt, kept = tape.frames.length;
      try {
        for (const m of all) {
          const want = new Map(m.keys.map((k) => [k.name, k]));
          for (const [n, k] of down) if (!want.has(n)) { await key(k, false); down.delete(n); }
          for (const [n, k] of want) if (!down.has(n)) { await pressable(k); await key(k, true); down.set(n, k); }
          if (m.mouse) await mouse({ x: m.mouse.x, y: m.mouse.y, down: m.mouse.down === true });
          await run(m.ms);
          if (frozen) break;
        }
      } finally { await release(); }
      played += total;
      const last = await now();
      // the pictures from this call only, and the one of now at the end
      const during = tape.frames.slice(kept).filter((f) => f.at > from && f.at < (last[0]?.at ?? Infinity));
      return tell(from, total ? [...spread(during, Math.max(0, many - last.length)), ...last] : last, news);
    },
    async again() { stopped(); heardAt = Date.now(); await release(); await start(); const p = await now(); return tell(lastAt, p, 'The game started over.'); },
    async jump(name: string) {
      await caught();
      const a = (await inside(page))?.actions.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
      if (!a) throw Error('The game has no jump or switch with that name.');
      if (theirs({ do: 'press' }, [a.name])) throw Error(`“${a.name}” is the person’s own to press. Go on without it.`);
      // it can wait for a level to load, and that takes time in the game
      const pressed = page.executeJavaScript(pressInside(a.nth, a.id)).catch(() => 'It gave no answer.') as Promise<string | null>;
      await run(700);
      const why = await within(pressed, 500);
      return tell(lastAt, await now(), typeof why === 'string' ? `“${name}” gave: ${why}` : `“${name}” is pressed.`);
    },
  };
}

/** Runs in the page: what the button or link at this place is called, or with -1 the one that has the keyboard. */
function underneath(x: number, y: number): string[] {
  const el = (x < 0 ? document.activeElement : document.elementFromPoint(x, y))?.closest('button, a, input, [role="button"]');
  return el ? [el.getAttribute('aria-label'), (el as HTMLElement).innerText, el.getAttribute('title'), (el as HTMLInputElement).value].map((s) => (s ?? '').trim()).filter(Boolean) : [];
}
