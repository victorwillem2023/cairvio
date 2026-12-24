import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, desktopCapturer, ipcMain, screen, type IpcMainEvent } from 'electron';
import { carryOut, firstLevel, heldBy, Line, nameOf, putIn, runsAtOnce, smallOf, stillOpen, sweepLines, takeOut, type Before, type Level, type Planner } from '../engine/atop';
import { godotIn } from '../engine/engine';
import type { AtopNow, AtopOpened } from '../shared/types';
import type { PointedAt } from './live';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  /** Where the add-on for Godot comes from, and the folder for what this keeps. */
  from: string; keeps: string;
  /** The folder the app of this session runs from. */
  folder: (session: string) => Promise<string>;
  mayChange: (session: string) => void;
  /** The program Godot on this computer. */
  godot: () => Promise<string>;
  env: () => NodeJS.ProcessEnv;
  plan: Planner;
  notes: (session: string) => string;
  /** What was said and done there belongs in the talk too. */
  heard: (session: string, words: string, say: string, note: PointedAt | null) => void;
  /** Cairvio's window goes out of the way. */
  aside: () => void;
  /** Brings the person back to the talk, with these words waiting in its box when there are any. */
  back: (session: string, words?: string, note?: PointedAt | null) => void;
  tell: (now: AtopNow) => void;
}
interface Drawn { mark: Level['mark']; bytes: Buffer; thumb: string }
/** How often it looks where the window of the program is. */
const EVERY = 30, WIDE = 860;

/** One program with the bar on top of it. */
interface Open { root: string; session: string; line: Line; settled: () => void; bar: BrowserWindow | null; layer: BrowserWindow | null; tall: number; drawing: boolean; moving: boolean; drawn: Drawn | null; before: Before[]; busy: AbortController | null; timer: ReturnType<typeof setInterval>; shut: boolean; away: number }

/** Open in Godot: the real editor, with Cairvio's bar on top of it. */
export function handleAtop(handle: Handle, w: With) {
  /** Cairvio itself closes, and then the bar doesn't hold it. */
  let quits = false;
  app.on('before-quit', () => { quits = true; });
  const all = new Map<string, Open>(), here = import.meta.dirname;
  /** What was done there since the agent in the chat last heard from the person. */
  const fresh = new Map<string, object[]>();
  const trusted = join(w.keeps, 'trusted.json');
  const trusts = (): string[] => { try { return JSON.parse(readFileSync(trusted, 'utf8')) as string[]; } catch { return []; } };

  const state = (o: Open): AtopNow => ({ session: o.session, open: !o.shut, ready: o.line.now !== null, unsaved: o.line.now ? o.line.now.unsaved : false });
  const windowsOf = (o: Open) => [o.bar, o.layer].filter((x): x is BrowserWindow => Boolean(x && !x.isDestroyed()));
  const say = (o: Open, name: string, v: unknown) => { if (o.bar && !o.bar.isDestroyed()) o.bar.webContents.send(name, v); };

  function over(o: Open) {
    if (o.shut) return;
    o.shut = true;
    clearInterval(o.timer);
    o.busy?.abort();
    for (const x of windowsOf(o)) x.destroy();
    all.delete(o.root);
    o.settled();
    takeOut(o.root);
    try { rmSync(o.line.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* the next start of Cairvio takes it away */ }
    w.tell(state(o));
  }

  async function page(o: Open, draws: boolean): Promise<BrowserWindow> {
    const win = new BrowserWindow({
      width: WIDE, height: 72, show: false, frame: false, transparent: true, hasShadow: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, title: 'Cairvio',
      webPreferences: { preload: join(here, '../preload/bar.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
    });
    win.setAlwaysOnTop(true, 'floating');
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    // Alt+F4 there means the way back, and never the end of a window that is still needed
    win.on('close', (e) => { if (!o.shut && !quits) { e.preventDefault(); if (draws) undraw(o); else goBack(o); } });
    const hash = draws ? 'draw' : 'bar';
    if (process.env.ELECTRON_RENDERER_URL) await win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/bar.html#${hash}`);
    else await win.loadFile(join(here, '../renderer/bar.html'), { hash });
    return win;
  }

  /** The window of the program in the pixels that windows of this program count in. */
  const inDips = ({ x, y, width, height }: Electron.Rectangle): Electron.Rectangle => {
    if (process.platform === 'win32') return screen.screenToDipRect(null, { x, y, width, height });
    const by = screen.getPrimaryDisplay().scaleFactor;
    return { x: Math.round(x / by), y: Math.round(y / by), width: Math.round(width / by), height: Math.round(height / by) };
  };
  /** Puts the bar where the window of the program is now, and takes it away while something else is in front. */
  function lay(o: Open) {
    const { now } = o.line, { bar, layer } = o;
    if (!now || !bar || !layer || bar.isDestroyed() || layer.isDestroyed()) return;
    const front = now.front || bar.isFocused() || layer.isFocused();
    if (front) o.away = 0; else o.away ||= Date.now();
    // from one to the other there is a moment when neither is in front
    if (now.min || (!front && Date.now() - o.away > 300)) { bar.hide(); layer.hide(); return; }
    // a bar that runs after its window looks loose, so it is away until the window stands still
    if (now.moving) {
      if (!o.moving) { o.moving = true; bar.setIgnoreMouseEvents(true); layer.hide(); say(o, 'moving', true); }
      return;
    }
    const at = inDips(now), wide = Math.min(WIDE, at.width - 24);
    layer.setBounds(at);
    bar.setBounds({ x: Math.round(at.x + (at.width - wide) / 2), y: Math.round(at.y + at.height - o.tall - 40), width: wide, height: o.tall });
    if (!bar.isVisible()) bar.showInactive();
    if (o.moving) { o.moving = false; bar.setIgnoreMouseEvents(false); say(o, 'moving', false); }
    if (o.drawing && !layer.isVisible()) { layer.show(); layer.focus(); }
  }

  function undraw(o: Open) { o.drawing = false; o.layer?.hide(); say(o, 'drawing', false); }
  function goBack(o: Open, words?: string, note?: PointedAt | null) {
    undraw(o);
    o.bar?.hide();
    w.back(o.session, words, note);
  }

  /** What they drew, as files the agent in the chat can read. */
  function noteOf(o: Open, words: string): PointedAt | null {
    const { drawn } = o, id = randomUUID();
    const at = join(w.notes(o.session), `godot-${id.slice(0, 8)}`);
    mkdirSync(w.notes(o.session), { recursive: true });
    writeFileSync(`${at}.json`, JSON.stringify({ what: 'This is about the game as it is open in Godot.', level: o.line.now?.level, unsavedInGodot: o.line.now?.unsaved, selected: o.line.now?.selected, ...(drawn ? { mark: drawn.mark ?? 'not on the level', picture: 'the yellow line is theirs' } : {}), words }, null, 2));
    if (drawn) writeFileSync(`${at}.jpg`, drawn.bytes);
    if (drawn?.thumb) writeFileSync(join(w.notes(o.session), smallOf(id)), Buffer.from(drawn.thumb.split(',')[1] ?? '', 'base64'));
    return { id, label: drawn ? 'What you drew in Godot' : 'Your level in Godot', ...(drawn ? { picture: drawn.thumb } : {}), files: [`${at}.json`, ...(drawn ? [`${at}.jpg`] : [])] };
  }

  async function begin(o: Open) {
    [o.bar, o.layer] = await Promise.all([page(o, false), page(o, true)]);
    if (o.shut) { for (const x of windowsOf(o)) x.destroy(); return; }
    say(o, 'now', o.line.now);
    lay(o);
  }
  /** Brings the program to the front. On Windows it comes on top but can't take the keyboard itself, so the bar on it does. Only when that fails too does Cairvio go out of the way. */
  async function front(o: Open) {
    const { line } = o, there = () => Boolean(line.now?.front || o.bar?.isFocused());
    const until = async (is: () => boolean) => { for (let i = 0; i < 8 && !o.shut && !is(); i++) await new Promise((r) => setTimeout(r, 40)); return is(); };
    const came = await line.ask('front', {}, 3000).then((did) => !did.wrong, () => false);
    // what it says about itself comes a moment after its answer
    if (came && !await until(() => line.now?.front === true) && process.platform === 'win32' && line.now?.min === false && !o.shut && o.bar && !o.bar.isDestroyed()) {
      o.away = 0; o.bar.show(); o.bar.focus();
      await until(there);
    }
    if (!o.shut && !there()) w.aside();
  }
  function watch(o: Open, child: { exitCode: number | null; signalCode: unknown } | null) {
    let began = false, looked = 0, ended = 0;
    o.timer = setInterval(() => {
      const news = o.line.read();
      // Godot can hand itself over to another process while it starts, so the one it names itself counts
      if (!ended && child && (child.exitCode !== null || child.signalCode !== null)) ended = Date.now();
      if (o.line.now ? Date.now() - looked > 1000 && !o.line.open : ended && Date.now() - ended > 10_000) { over(o); return; }
      if (o.line.now && Date.now() - looked > 1000) looked = Date.now();
      if (news && !began) { began = true; o.settled(); void begin(o).catch(() => undefined); }
      if (news) { say(o, 'now', o.line.now); w.tell(state(o)); }
      lay(o);
    }, EVERY);
  }

  /** Opens the game of this session in Godot. `sure`: they said yes to what runs by itself in it. */
  async function open(session: string, sure = false): Promise<AtopOpened> {
    w.mayChange(session);
    const root = godotIn(await w.folder(session));
    if (!root) throw Error('This project has no Godot game yet.');
    const known = all.get(root);
    if (known) { known.session = session; if (known.line.now) await front(known); return { ok: true }; }
    const { files, print } = runsAtOnce(root);
    if (print && !trusts().includes(print)) {
      if (!sure) return { ok: false, runs: files };
      mkdirSync(w.keeps, { recursive: true });
      writeFileSync(trusted, JSON.stringify([...trusts(), print].slice(-200)));
    }
    const line = new Line(join(w.keeps, createHash('sha256').update(root).digest('hex').slice(0, 16)));
    const o: Open = { root, session, line, settled: () => undefined, bar: null, layer: null, tall: 72, drawing: false, moving: false, drawn: null, before: [], busy: null, timer: undefined as never, shut: false, away: 0 };
    // Cairvio closed and Godot stayed: the bar comes back on the one that is open
    line.read();
    if (line.open && await line.ask('front', {}, 3000).then(() => true, () => false)) { line.now = null; line.again(); all.set(root, o); watch(o, null); return { ok: true }; }
    const name = nameOf(root);
    const theirs = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
    if (![...all.values()].some((x) => nameOf(x.root) === name) && theirs.some((s) => s.name === `${name} - Godot Engine` || s.name.endsWith(`- ${name} - Godot Engine`))) throw Error('This game is open in Godot already, without Cairvio’s bar. Save and close it there, and try again.');
    const program = await w.godot();
    if (all.has(root)) return { ok: true }; // pressed twice
    all.set(root, o);
    try {
      rmSync(line.folder, { recursive: true, force: true });
      mkdirSync(line.folder, { recursive: true });
      line.now = null;
      line.root = root;
      o.settled = putIn(root, w.from).settled;
      const level = firstLevel(root);
      const child = spawn(program, ['--editor', '--path', root, ...(level ? [level] : [])], { cwd: root, detached: true, stdio: 'ignore', env: { ...w.env(), CAIRVIO_BAR: line.folder } });
      await new Promise<void>((done, fail) => { child.once('spawn', done); child.once('error', () => fail(Error('Godot didn’t start.'))); });
      child.unref();
      watch(o, child);
    } catch (e) { over(o); throw e; }
    w.tell(state(o));
    return { ok: true };
  }

  handle('atop-open', (session: string, sure?: boolean) => open(session, sure === true));
  handle('atop-now', async (session: string): Promise<AtopNow | null> => {
    const root = godotIn(await w.folder(session)), o = root && all.get(root);
    return root ? (o ? { ...state(o), session } : { session, open: false, ready: false, unsaved: false }) : null;
  });
  handle('atop-save', async (session: string) => {
    const o = [...all.values()].find((x) => x.session === session);
    if (!o) return;
    const did = await o.line.ask('save');
    if (did.wrong) throw Error(did.wrong);
  });

  /** Only the two windows of the bar itself may say these. */
  const from = (e: IpcMainEvent) => [...all.values()].find((o) => windowsOf(o).some((x) => x.webContents === e.sender)) ?? null;
  const on = (name: string, run: (o: Open, ...a: unknown[]) => unknown) => ipcMain.on(name, (e, ...a) => { const o = from(e); if (o) void Promise.resolve(run(o, ...a)).catch((x: Error) => say(o, 'said', { text: x.message, wrong: true })); });
  on('bar-tall', (o, tall) => { o.tall = Math.max(56, Math.min(260, Math.round(Number(tall)) || 72)); lay(o); });
  on('bar-back', (o) => goBack(o));
  on('bar-draw', (o) => { if (o.drawing) { undraw(o); return; } if (!o.busy) { o.drawing = true; say(o, 'drawing', true); lay(o); } });
  on('bar-undraw', (o) => { undraw(o); o.bar?.focus(); });
  on('bar-unmark', (o) => { o.drawn = null; });
  on('bar-drawn', async (o, line_) => {
    const { now } = o.line, line = (Array.isArray(line_) ? line_ : []).filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n))).slice(0, 4000);
    undraw(o);
    if (!now || line.length < 2) return;
    // Godot makes the picture of its own window, so nothing else on the screen is ever looked at
    const marks = line.map(([x, y]) => [now.x + x * now.width, now.y + y * now.height]);
    const [level, shot] = await Promise.all([o.line.ask<Level>('look', { marks }), o.line.ask('picture')]);
    if (level.wrong || shot.wrong) throw Error(level.wrong ?? shot.wrong);
    const picture = `data:image/jpeg;base64,${readFileSync(join(o.line.folder, 'picture.jpg')).toString('base64')}`;
    o.drawn = { mark: level.mark, bytes: Buffer.alloc(0), thumb: '' };
    say(o, 'picture', { picture, line });
    o.bar?.focus();
  });
  // the page draws the line on the picture, because this side can't draw
  on('bar-picture', (o, full, thumb) => {
    const bytes = (v: unknown) => Buffer.from(/^data:image\/jpeg;base64,([\w+/=]+)$/.exec(String(v))?.[1] ?? '', 'base64');
    if (o.drawn && bytes(full).length && bytes(full).length < 8 << 20) o.drawn = { ...o.drawn, bytes: bytes(full), thumb: String(thumb).slice(0, 200_000) };
  });
  on('bar-stop', (o) => { o.busy?.abort(); });
  on('bar-undo', async (o) => {
    const did = await o.line.ask('undo');
    if (did.wrong) throw Error(did.wrong);
    const last = o.before.pop();
    say(o, 'said', { text: 'Taken back.' });
    if (last) { w.heard(o.session, 'Take that back.', 'Taken back in Godot.', null); fresh.set(o.session, [...(fresh.get(o.session) ?? []), { takenBack: last.words }]); }
  });
  on('bar-chat', (o, words) => { const text = String(words).trim().slice(0, 8000), note = noteOf(o, text); o.drawn = null; goBack(o, text, note); });
  on('bar-say', async (o, said) => {
    const words = String(said).trim().slice(0, 8000), { drawn } = o;
    if (!words || o.busy) return;
    const stop = o.busy = new AbortController();
    say(o, 'busy', true);
    try {
      const did = await carryOut(o.line, w.plan, { words, before: o.before.slice(-5), ...(drawn?.mark ? { mark: drawn.mark } : {}), ...(drawn?.bytes.length ? { picture: drawn.bytes } : {}) }, stop.signal);
      const note = drawn ? noteOf(o, words) : null, chat = did.chat === true && !did.changes.length;
      if (!chat) {
        w.heard(o.session, words, did.say, note);
        o.before.push({ words, say: did.say, changes: did.changes });
        o.drawn = null;
      }
      if (did.changes.length) fresh.set(o.session, [...(fresh.get(o.session) ?? []), { level: did.level, theyAsked: words, changes: did.changes }]);
      say(o, 'said', { text: did.say, undo: did.changes.length > 0, ...(chat ? { chat: words } : {}) });
    } catch (e) { say(o, 'said', { text: (e as Error).message, wrong: true, again: words }); } finally { o.busy = null; say(o, 'busy', false); }
  });

  sweepLines(w.keeps, []);
  app.on('will-quit', () => { for (const o of all.values()) o.settled(); });
  return {
    /** Why this session's agent may not write that file now. */
    held: (file: string) => heldBy(stillOpen(w.keeps), file),
    /** A file with what was done in Godot since the last message, for the agent in the chat. */
    filesFor: (session: string): string[] => {
      const did = fresh.get(session), o = [...all.values()].find((x) => x.session === session);
      if (!did?.length) return [];
      fresh.delete(session);
      const file = join(w.notes(session), `godot-${Date.now()}.json`);
      mkdirSync(w.notes(session), { recursive: true });
      writeFileSync(file, JSON.stringify({ what: 'What was changed in the open level since your last message, through Cairvio’s bar in Godot. It is in the files once they save there.', godot: o ? (o.line.now?.unsaved === false ? 'open, and saved' : 'open, and maybe not saved yet') : 'closed', did }, null, 2));
      return [file];
    },
    /** The window of Cairvio closes. Godot stays: there can be work in it that isn't saved. */
    close: () => { for (const o of all.values()) { o.shut = true; clearInterval(o.timer); o.busy?.abort(); o.settled(); for (const x of windowsOf(o)) x.destroy(); } all.clear(); },
  };
}
