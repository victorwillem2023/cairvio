import { randomUUID } from 'node:crypto';
import { nativeImage, type WebContents } from 'electron';
import { CLOCK, clockSource } from '../engine/clock';
import { feelOf, keepFeel, lookFeel, turnFeel } from '../engine/feel';
import { insideNote, lookInside, pressInside, readInside } from '../engine/inside';
import { keyOf, MOST_CALL, MOST_PLAY, said, spread, type Hands, type Move, type Playtester, type Saw } from '../engine/playtest';
import { ring, Tape } from '../engine/tape';
import { theirs } from '../engine/trying';
import { clock, KINDS, type Feel, type Found, type GameNow, type Whose } from '../shared/game';
import type { Inside } from '../shared/types';
import type { LiveApp, PointedAt } from './live';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  /** The app of this session, when that is what the window shows. */
  live: (session: string) => LiveApp | null;
  /** The folder the app of this session runs from. */
  folder: (session: string) => Promise<string | null>;
  mayChange: (session: string) => void;
  isGame: (folder: string) => Promise<boolean>;
  /** Opens the app of the session again, as the person had it. */
  reopen: (session: string) => Promise<unknown>;
  /** The folder for what the person points at in this session. */
  notes: (session: string) => string;
  project: (session: string) => string;
  tester: Playtester;
  /** Something else tries the app out now. */
  busy: () => boolean;
  tell: (now: GameNow) => void;
  forWindow: (p: PointedAt) => { id: string; label: string; picture?: string };
}

/** How often a picture is kept while the person plays, and while the tester does. Its width in pixels, and how well it is kept. */
const EVERY = 150, TESTER_EVERY = 250, WIDE = 720, QUALITY = 72;
/** How often the game is asked what it knows of itself. */
const ASK = 500;
/** Without a key or a click for this long nobody plays, and then nothing is kept. */
const IDLE = 45_000;
/** Runs in the page: somebody types words there, and those are nobody's business. */
const TYPING = `(() => { const e = document.activeElement; return Boolean(e && (e.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(e.tagName))); })()`;

const small = (shot: Electron.NativeImage, width = WIDE) => (shot.getSize().width > width ? shot.resize({ width }) : shot);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A page that hangs never answers. */
const within = <T>(what: Promise<T>, ms: number): Promise<T | null> => new Promise((done) => {
  const late = setTimeout(() => done(null), ms);
  what.then((v) => { clearTimeout(late); done(v); }, () => { clearTimeout(late); done(null); });
});

/** What a game gets beside it: its last minutes to go back to, its own numbers as sliders, and an agent that plays it. */
export function handleGame(handle: Handle, w: With) {
  /** The session whose game is open, once it is known to be one. */
  let on: string | null = null;
  let tapes: Record<Whose, Tape> = { you: new Tape('you'), tester: new Tape('tester', MOST_PLAY + 60_000) };
  /** What the person looks back at. It stays as it was while the game goes on. */
  let held: Tape | null = null;
  let test: { session: string; stop: AbortController; now: NonNullable<GameNow['tester']> } | null = null;
  /** The sliders the person moved and hasn't kept. A page that loads again would forget them. */
  let moved = new Map<string, number>();
  const now = (session: string): GameNow => ({ session, rolling: on === session && tapes.you.frames.length > 1, tester: test?.session === session ? { ...test.now, found: [...test.now.found] } : null });
  const news = () => { const s = test?.session ?? on; if (s) w.tell(now(s)); };

  const inside = async (page: WebContents): Promise<Inside | null> => readInside(await within(page.executeJavaScript(lookInside()), 1500));
  const feelIn = (page: WebContents) => within(page.executeJavaScript(lookFeel()), 1500);
  const again = async (page: WebContents) => { for (const [k, v] of moved) await within(page.executeJavaScript(turnFeel(k, v)), 1500); };

  /** Keeps what the person plays, for as long as this page is open. */
  function roll(page: WebContents, session: string) {
    const tape = tapes.you, live = w.live(session)!;
    let busy = false, asked = 0, typing = false, told = false, played = Date.now();
    const quiet = () => test?.now.busy || held || !live.shown || page.isLoadingMainFrame();
    const at = () => Date.now();
    const timer = setInterval(async () => {
      if (busy || quiet() || Date.now() - played > IDLE) return;
      busy = true;
      try {
        const when = at(), shot = await within(page.capturePage(), 1500);
        if (shot && !shot.isEmpty() && !quiet()) tape.add(when, small(shot).toJPEG(QUALITY));
        if (when - asked >= ASK) { asked = when; const [i, t] = await Promise.all([inside(page), within(page.executeJavaScript(TYPING), 1000)]); typing = t === true; if (i) tape.state(when, insideNote(i)); }
        if (!told && tape.frames.length > 1) { told = true; news(); }
      } catch { /* the page went away */ } finally { busy = false; }
    }, EVERY);
    timer.unref();
    page.on('input-event', (_e, input) => {
      if (quiet()) return;
      if (!/^(?:mouseMove|mouseEnter|mouseLeave)$/.test(input.type)) played = at();
      const e = input as { type: string; key?: string; code?: string; button?: string };
      const key = e.code?.replace(/^(?:Key|Digit)/, '') || e.key;
      if (/^(?:rawKeyDown|keyDown)$/.test(e.type) && key && !typing) tape.key(at(), key, true);
      else if (e.type === 'keyUp' && key) tape.key(at(), key, false);
      else if (e.type === 'mouseDown' || e.type === 'mouseUp') tape.key(at(), `Mouse ${e.button ?? 'left'}`, e.type === 'mouseDown');
    });
    page.on('blur', () => tape.letGo(at()));
    page.on('console-message', (e) => { if (e.level === 'error' && !test?.now.busy) tape.fault(at(), e.message); });
    page.on('did-stop-loading', () => { if (moved.size) setTimeout(() => { if (!page.isDestroyed()) void again(page); }, 150).unref(); });
    return () => clearInterval(timer);
  }
  let stopRolling = () => undefined as void;
  const rolled = new WeakSet<WebContents>();

  const isIt = async (session: string): Promise<boolean> => {
    const live = w.live(session), page = live?.web, folder = await w.folder(session).catch(() => null);
    if (!live || !page) return false;
    const game = (folder ? await w.isGame(folder).catch(() => false) : false) || Array.isArray(await feelIn(page));
    if (!game || w.live(session)?.web !== page) return game;
    if (on !== session) { on = session; tapes = { ...tapes, you: new Tape('you') }; held = null; moved = new Map(); }
    if (!rolled.has(page)) {
      rolled.add(page);
      stopRolling();
      stopRolling = roll(page, session);
      page.once('destroyed', stopRolling);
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
    return feelOf(await w.folder(session).catch(() => null), await feelIn(page));
  });
  handle('game-turn', async (key: string, value: number, done: boolean) => {
    const page = on ? w.live(on)?.web : null;
    if (!page || !Number.isFinite(value)) return;
    if (await within(page.executeJavaScript(turnFeel(String(key), value)), 1500)) moved.set(String(key), value);
    // the keys belong to the game again, not to the slider
    if (done === true) page.focus();
  });
  handle('game-keep', async (session: string): Promise<Feel> => {
    w.mayChange(session);
    const page = w.live(session)?.web, folder = await w.folder(session);
    if (!page) throw Error('Your game isn’t running.');
    if (!folder) throw Error('This work has no folder of its own anymore, so there is no place to keep it.');
    const feel = await keepFeel(folder, await feelIn(page));
    moved = new Map();
    return feel;
  });

  handle('game-play', async (session: string): Promise<string | null> => {
    if (test?.now.busy) return 'It is playing already.';
    if (w.busy()) return 'Cairvio is trying something in your app. Wait until that is done.';
    const live = w.live(session), url = live?.opened;
    if (!live || !url || !live.shown) return 'Open your game first.';
    const stop = new AbortController(), tape = new Tape('tester', MOST_PLAY + 60_000);
    test = { session, stop, now: { busy: true, doing: 'Opening your game', found: [] } };
    tapes = { ...tapes, tester: tape };
    held = null;
    const mine = test;
    news();
    live.drives(true);
    let page: WebContents | null = null;
    try {
      // a player of its own: nothing the person saved in the game is seen or changed
      await live.open(url, w.project(session), w.notes(session), true);
      page = live.web;
      if (!page) throw Error('Your game was closed.');
      page.once('destroyed', () => stop.abort('Your game was closed.'));
      const hands = await handsOf(page, tape, stop.signal, inside);
      const end = await w.tester({
        folder: await w.folder(session).catch(() => null) ?? w.project(session), stop, hands,
        doing: (what) => { if (mine.now.busy) { mine.now.doing = what; news(); } },
        found: (f) => {
          const at = Math.min(f.at, tape.frames.at(-1)?.at ?? 0);
          mine.now.found.push({ ...f, at, id: randomUUID() });
          tape.marks.push({ at, kind: f.kind, say: f.say });
          news();
        },
      });
      if (stop.signal.aborted) throw Error(String(stop.signal.reason));
      if (end) mine.now.end = end;
    } catch (e) {
      mine.now.why = stop.signal.aborted ? String(stop.signal.reason) : e instanceof Error ? e.message : 'It stopped halfway.';
    } finally {
      mine.now.busy = false;
      live.drives(false);
      if (page && !page.isDestroyed() && page.debugger.isAttached()) page.debugger.detach();
      // only when the window still shows this game: the person can have gone somewhere else
      if (w.live(session) === live && live.web === page && page) { await w.reopen(session).catch(() => undefined); for (let i = 0; i < 60 && live.web?.isLoadingMainFrame(); i++) await wait(50); await isIt(session).catch(() => false); }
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
    closed: () => { stopTest('Your game was closed halfway.'); stopRolling(); on = null; held = null; moved = new Map(); },
    playing: () => Boolean(test?.now.busy),
  };
}

/** Keys and a mouse for a page whose time is ours. They reach the page also while the window itself isn't in front. */
export async function handsOf(page: WebContents, tape: Tape, signal: AbortSignal, inside: (page: WebContents) => Promise<Inside | null>): Promise<Hands> {
  const { debugger: way } = page;
  way.attach('1.3');
  await way.sendCommand('Page.enable');
  await way.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: clockSource() });
  await way.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
  await way.sendCommand('Animation.enable').catch(() => undefined);
  page.setBackgroundThrottling(false);

  /** How long the game ran before it was started over, so the recording is one line. */
  let before = 0, loads = 0, played = 0;
  let down = new Map<string, NonNullable<ReturnType<typeof keyOf>>>(), pointer: { x: number; y: number; down: boolean } | null = null;
  const errors: string[] = [], heard = new Set<string>();
  let lastAt = 0;
  page.on('console-message', (e) => { if (e.level === 'error' && !signal.aborted) { tape.fault(lastAt, e.message); if (!heard.has(e.message) && errors.length < 12) { heard.add(e.message); errors.push(e.message.slice(0, 300)); } } });
  page.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) loads++; });

  const stopped = () => { if (signal.aborted) throw Error(String(signal.reason)); };
  const ask = <T>(code: string, ms = 3000) => within(page.executeJavaScript(`window.${CLOCK}?.${code}`) as Promise<T>, ms);
  const still = (on: boolean) => way.sendCommand('Animation.setPlaybackRate', { playbackRate: on ? 0 : 1 }).catch(() => undefined);
  const hold = async () => { await ask('hold()'); await still(true); };
  const time = async () => { const t = await ask<number>('now()'); if (t !== null && t !== undefined) lastAt = Math.max(lastAt, before + t); return lastAt; };
  /** The page as it is now, on the recording and for the tester. */
  const shoot = async (): Promise<{ at: number; jpeg: Buffer } | null> => {
    const at = await time(), shot = await within(page.capturePage(), 3000);
    if (!shot || shot.isEmpty()) return null;
    const jpeg = small(shot).toJPEG(QUALITY);
    tape.add(at, jpeg);
    return { at, jpeg };
  };
  const loaded = async () => { for (let i = 0; i < 200 && page.isLoadingMainFrame() && !signal.aborted; i++) await wait(50); stopped(); };
  const start = async () => {
    before = lastAt;
    page.reload();
    await wait(80);
    await loaded();
    // what a game shows first can wait for its own pictures and a countdown
    await wait(900);
    await hold();
  };

  const key = (k: NonNullable<ReturnType<typeof keyOf>>, isDown: boolean) => {
    tape.key(lastAt, k.name, isDown);
    const { name: _n, text, ...what } = k;
    return way.sendCommand('Input.dispatchKeyEvent', { type: isDown ? (text ? 'keyDown' : 'rawKeyDown') : 'keyUp', ...what, ...(isDown && text ? { text } : {}) });
  };
  const mouse = async (to: { x: number; y: number; down: boolean }) => {
    const { width, height } = await sizeOf();
    const at = { x: Math.round(to.x * (width - 1)), y: Math.round(to.y * (height - 1)) };
    const was = pointer?.down ?? false;
    if (to.down && !was) {
      const names = await within(page.executeJavaScriptInIsolatedWorld(1207, [{ code: `(${underneath.toString()})(${at.x}, ${at.y})` }]) as Promise<string[]>, 1500) ?? [];
      if (theirs({ do: 'press' }, names)) throw Error(`“${names[0]}” is the person’s own to press. Go on without it.`);
    }
    await way.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, button: was ? 'left' : 'none', buttons: was ? 1 : 0 });
    if (to.down !== was) { tape.key(lastAt, `Mouse at ${Math.round(to.x * 100)}%, ${Math.round(to.y * 100)}%`, to.down); if (!to.down) tape.letGo(lastAt); await way.sendCommand('Input.dispatchMouseEvent', { type: to.down ? 'mousePressed' : 'mouseReleased', ...at, button: 'left', buttons: to.down ? 1 : 0, clickCount: 1 }); }
    pointer = to;
  };
  const sizeOf = async () => (await within(page.executeJavaScriptInIsolatedWorld(1207, [{ code: '({ width: innerWidth, height: innerHeight })' }]) as Promise<{ width: number; height: number }>, 1500)) ?? { width: 1280, height: 800 };
  const release = async () => {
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
    await Promise.race([went, (async () => { while (!over && loads === nth && !signal.aborted) await wait(40); })()]);
    over = true;
    if (loads !== nth) { lastAt = from + ms; before = lastAt; await loaded(); await wait(300); await hold(); } else { await still(true); await time(); }
    await film;
    stopped();
  };

  const tell = async (from: number, pictures: { at: number; jpeg: Buffer }[], note = ''): Promise<Saw> => {
    const now = await inside(page).catch(() => null);
    const about = insideNote(now) as { whatTheAppSaysAboutItself?: Record<string, unknown>; switchedOn?: string[] };
    if (now) tape.state(lastAt, about);
    const jumps = now?.actions.map((a) => a.name) ?? [];
    const wrong = errors.splice(0);
    return {
      at: lastAt,
      pictures: pictures.map((p) => ({ data: p.jpeg.toString('base64'), mimeType: 'image/jpeg' })),
      said: [
        note,
        pictures.length > 1 ? `Played from ${said(from)}. The pictures are at ${pictures.map((p) => said(p.at)).join(', ')}. The last one is now.` : `It is ${said(lastAt)} in the game now.`,
        about.whatTheAppSaysAboutItself ? `The game says about itself: ${JSON.stringify(about.whatTheAppSaysAboutItself)}` : '',
        jumps.length ? `Its own jumps and switches: ${jumps.join(', ')}` : '',
        wrong.length ? `New errors on the page:\n${wrong.join('\n')}` : '',
        played > MOST_PLAY - 60_000 ? `You have ${Math.max(0, Math.round((MOST_PLAY - played) / 1000))} seconds of play left. Finish what you are at.` : '',
      ].filter(Boolean).join('\n'),
    };
  };
  const now = async () => { await ask('drawn()'); const p = await shoot(); return p ? [p] : []; };
  await start();
  await shoot();

  return {
    async play(moves: Move[], many: number) {
      stopped();
      const total = moves.reduce((n, m) => n + m.ms, 0);
      if (total > MOST_CALL) throw Error(`This is ${total} ms together. Play at most ${MOST_CALL} ms in one call, and look in between.`);
      if (total && played + total > MOST_PLAY) throw Error('The time for this playtest is used up. Say what you found, and finish.');
      const all = moves.map((m) => ({ ...m, keys: (m.keys ?? []).map((k) => { const found = keyOf(k); if (!found) throw Error(`There is no key called “${k}”. Use names like ArrowRight, Space, Enter, or a letter.`); return found; }) }));
      const from = lastAt, kept = tape.frames.length;
      try {
        for (const m of all) {
          const want = new Map(m.keys.map((k) => [k.name, k]));
          for (const [n, k] of down) if (!want.has(n)) { await key(k, false); down.delete(n); }
          for (const [n, k] of want) if (!down.has(n)) { await key(k, true); down.set(n, k); }
          if (m.mouse) await mouse({ x: m.mouse.x, y: m.mouse.y, down: m.mouse.down === true });
          await run(m.ms);
        }
      } finally { await release(); }
      played += total;
      const last = await now();
      // the pictures from this call only, and the one of now at the end
      const during = tape.frames.slice(kept).filter((f) => f.at > from && f.at < (last[0]?.at ?? Infinity));
      return tell(from, total ? [...spread(during, Math.max(0, many - last.length)), ...last] : last);
    },
    async again() { stopped(); await release(); await start(); const p = await now(); return tell(lastAt, p, 'The game started over.'); },
    async jump(name: string) {
      stopped();
      const a = (await inside(page))?.actions.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
      if (!a) throw Error('The game has no jump or switch with that name.');
      // it can wait for a level to load, and that takes time in the game
      const pressed = page.executeJavaScript(pressInside(a.nth, a.id)).catch(() => 'It gave no answer.') as Promise<string | null>;
      await run(700);
      const why = await within(pressed, 500);
      return tell(lastAt, await now(), typeof why === 'string' ? `“${name}” gave: ${why}` : `“${name}” is pressed.`);
    },
  };
}

/** Runs in the page: what the button or link at this place is called. */
function underneath(x: number, y: number): string[] {
  const el = document.elementFromPoint(x, y)?.closest('button, a, input, [role="button"]');
  return el ? [el.getAttribute('aria-label'), (el as HTMLElement).innerText, el.getAttribute('title'), (el as HTMLInputElement).value].map((s) => (s ?? '').trim()).filter(Boolean) : [];
}
