import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { app, BrowserWindow, desktopCapturer, ipcMain, nativeImage, type IpcMainEvent } from 'electron';
import { carryOut, firstLevel, heldBy, howFor, isOf, levelsIn, Line, markOpen, nameOf, picturesIn, putIn, putReady, READY_FILE, runsAtOnce, smallOf, stillOpen, sweepLines, takeOut, readyIn, undidIt, type Before, type Level, type Planner, type Ready } from '../engine/atop';
import { godotIn } from '../engine/engine';
import { bigIn } from '../engine/barcards';
import { barCards } from './barcards';
import { callIn, talkIs, WhoFile } from '../engine/atop-who';
import type { Team } from '../shared/roles';
import { swapping } from './swap';
import type { AtopNow, AtopOpened, BarCard, ChatCard } from '../shared/types';
import { inDips } from './aside';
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
  /** A line in the talk from Cairvio itself. */
  told: (session: string, text: string) => void;
  /** What was said and done there belongs in the talk too. */
  /** They typed something in the bar. It can wait there for long before the talk has it. */
  typed: (session: string) => void;
  heard: (session: string, words: string, say: string, note: PointedAt | null) => void;
  /** Gives it to the agent of that talk. False: not now, because it works or waits for the person. */
  pass: (session: string, how: string, words?: string, note?: PointedAt) => Promise<boolean>;
  /** How that agent stands. `asks`: only the person can get it further; `wonders`: its last words are a question; `halted`: they stopped it. */
  work: (session: string) => { busy: boolean; asks: boolean; wonders: boolean; halted: boolean; stuck: boolean; what?: string };
  halt: (session: string) => void;
  /** What the agent made is in the open level now. */
  arrived: (session: string, say: string, pictures: { name: string; src: string }[]) => void;
  /** Cairvio's window goes out of the way of this one, given in real pixels. */
  /** The line about what they asked for here that is made in a copy. */
  cardIn: (session: string, away: (key: string) => boolean) => BarCard | null;
  /** They said yes to a card for it. */
  ask: (session: string, card: ChatCard) => void;
  title: (session: string) => string;
  /** The agents of the project of this talk. */
  team: (session: string) => Team;
  aside: (where?: Electron.Rectangle) => void;
  /** Brings the person back to the talk. */
  back: (session: string) => void;
  tell: (now: AtopNow) => void;
}
interface Drawn { mark: Level['mark']; bytes: Buffer; thumb: string }
/** How often it looks where the window of the program is. */
const EVERY = 30, WIDE = 860;

type Runs = ReturnType<typeof runsAtOnce>;
/** `runs`: what in it would run by itself in Godot, for the person to say yes to first. What the agent in the chat makes for this level. `send`: what it still has to hear; `ready`: it is there, and waits for the person; `still`: since when the agent does nothing; `again`: it had to repair it once; `after`: asked while the agent was stopped already; `away`: the person put its line away. */
interface Job { session: string; words: string; say: string; level: string; send: { how: string; words?: string; note?: PointedAt } | null; ready: Ready | null; runs?: Runs; still: number; again: boolean; after: boolean; away: boolean; told: string; /** The agent stopped with this. */ ended?: true; busy: boolean }
/** A change that went in. `gone`: they took it back, `heard` from the bar only or `seen` in Godot too. */
interface Done extends Before { id: string; session: string; gone?: 'heard' | 'seen'; /** The agent knows that it is gone. */ knows?: boolean }
/** One program with the bar on top of it. */
interface Open { root: string; name: string; session: string; line: Line; settled: () => void; bar: BrowserWindow | null; layer: BrowserWindow | null; tall: number; drawing: boolean; moving: boolean; drawn: Drawn | null; before: Done[]; busy: AbortController | null; /** The list of who works along there. */ who: WhoFile; jobs: Job[]; timer: ReturnType<typeof setInterval>; shut: boolean; away: number; /** This one stepped aside for the other version of the game, and comes back when that closes. */ instead?: Open; behind?: boolean; /** The levels that were there, and when each was last changed. */ levels: Map<string, number>; /** What ran by itself in it when it opened, or was said yes to since. */ ran: Runs['each']; /** The bar itself takes something back now. */ taking?: boolean; looking?: ReturnType<typeof setTimeout>; /** Cairvio went out of the way once it was there. */ stepped: boolean; /** Why the level couldn't be saved by itself. */ stays: AtopNow['stays'] | null }

/** Open in Godot: the real editor, with Cairvio's bar on top of it. */
export function handleAtop(handle: Handle, w: With) {
  /** Cairvio itself closes, and then the bar doesn't hold it. */
  let quits = false;
  app.on('before-quit', () => { quits = true; });
  const all = new Map<string, Open>(), here = import.meta.dirname;
  /** What was done there since the agent in the chat last heard from the person. */
  const fresh = new Map<string, object[]>();
  /** What they took back there, or did again, that the agent hasn't heard yet. */
  const undid = new Map<string, Set<Done>>();
  const hears = (d: Done) => { undid.set(d.session, (undid.get(d.session) ?? new Set<Done>()).add(d)); };
  function unheard(session: string): string[] {
    const news = [...undid.get(session) ?? []].filter((d) => Boolean(d.gone) !== Boolean(d.knows));
    undid.delete(session);
    for (const d of news) d.knows = Boolean(d.gone);
    if (news.length) for (const o of all.values()) keepDone(o);
    return news.map((d) => undidIt(d.words, !d.gone));
  }
  /** Stays as long as this Godot is open, also when Cairvio starts again beside it. */
  const doneFile = (o: Open) => join(o.line.folder, 'done.json');
  function keepDone(o: Open) { try { writeFileSync(doneFile(o), JSON.stringify(o.before)); } catch { /* then it only knows it until Cairvio closes */ } }
  function goOn(o: Open) {
    try { o.before = JSON.parse(readFileSync(doneFile(o), 'utf8')) as Done[]; } catch { return; }
    for (const d of o.before) hears(d);
  }
  /** Sees what they undid in Godot itself. */
  function undone(o: Open) {
    const { undone: gone = [] } = o.line.now ?? {};
    let news = false;
    for (const d of o.before) {
      if (gone.includes(d.id)) { if (!d.gone) { news = true; hears(d); w.told(d.session, `Taken back in Godot: “${d.words.slice(0, 200)}”`); } d.gone = 'seen'; }
      else if (d.gone === 'seen') { news = true; delete d.gone; hears(d); w.told(d.session, `Put back in Godot: “${d.words.slice(0, 200)}”`); }
    }
    if (news) { keepDone(o); void keep(o); }
  }
  /** Levels and resources that the agent made while this was open. It may still change those itself. */
  const mine = new Set<string>(), keyOf = (file: string) => file.replaceAll('\\', '/').toLowerCase();
  const trusted = join(w.keeps, 'trusted.json');
  const trusts = (): string[] => { try { return JSON.parse(readFileSync(trusted, 'utf8')) as string[]; } catch { return []; } };

  const trust = ({ print, outside }: Runs) => { if (outside) return; mkdirSync(w.keeps, { recursive: true }); writeFileSync(trusted, JSON.stringify([...trusts(), print].slice(-200))); };
  const mustAsk = (r: Runs) => Boolean(r.print) && (r.outside || !trusts().includes(r.print));
  /** What wasn't there yet, or is other code now. All of it when that can't be told. */
  const newIn = ({ files, each }: Runs, was: Runs['each']) => { const fresh = files.filter((f) => each[f] && each[f] !== was[f]); return fresh.length ? fresh : files; };
  const named = (files: string[]) => `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`;

  const state = (o: Open): AtopNow => ({ session: o.session, open: !o.shut, ready: o.line.now !== null, unsaved: o.line.now ? o.line.now.unsaved : false, ...(o.stays ? { stays: o.stays } : {}), ...(o.shut && laid(o.session, o.root) ? { waits: true as const } : {}) });
  const laid = (session: string, root: string) => existsSync(readyFile(session)) && waiting(session, root) !== null;
  const windowsOf = (o: Open) => [o.bar, o.layer].filter((x): x is BrowserWindow => Boolean(x && !x.isDestroyed()));
  const say = (o: Open, name: string, v: unknown) => { if (o.bar && !o.bar.isDestroyed()) o.bar.webContents.send(name, v); };

  function over(o: Open, why = '') {
    if (o.shut) return;
    o.shut = true;
    clearInterval(o.timer); clearTimeout(o.looking);
    markOpen(o.root, 0, null); o.who.gone();
    o.busy?.abort();
    unasked(o); cards.gone(o);
    for (const x of windowsOf(o)) x.destroy();
    all.delete(o.root);
    const back = swaps.after(o);
    if (back) void swaps.comes(back, o.line.now ?? undefined).catch(() => undefined);
    o.settled();
    takeOut(o.root);
    try { rmSync(o.line.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* the next start of Cairvio takes it away */ }
    w.tell({ ...state(o), ...(why ? { why } : {}) });
  }

  const beforeIn = (session: string) => join(w.notes(session), 'godot-before');
  /** Saves the level that is open, so nobody has to. How each file was before that stays in the notes, of the last twenty saves. `all`: also what they changed in other levels. `sure`: this one also over a change from outside. */
  async function keep(o: Open, how: { all?: true; sure?: string } = {}): Promise<{ saved?: true; note?: string }> {
    if (o.shut || !o.line.now) return {};
    const into = beforeIn(o.session);
    let did: { done?: number; wrong?: string; beside?: string };
    try {
      mkdirSync(into, { recursive: true });
      did = await o.line.ask<typeof did>('save', { ...how, into });
      const all = readdirSync(into), when = (f: string) => f.split('-', 1)[0]!, last = [...new Set(all.map(when))].sort().slice(-20);
      for (const f of all) if (!last.includes(when(f))) drop(join(into, f));
    } catch (e) { if (how.sure) throw e; return {}; } // it is busy: the next change, or the way back, saves it
    if (o.shut) return {};
    o.stays = did.wrong ? { why: did.wrong, ...(did.beside ? { beside: did.beside } : {}) } : null;
    w.tell({ ...state(o), ...(did.done ? { kept: true as const } : {}) });
    return did.wrong ? { note: did.wrong } : did.done ? { saved: true } : {};
  }
  /** What was done, with how it stands in the files. */
  const withNote = (text: string, { note, saved }: Awaited<ReturnType<typeof keep>>) => ({ text: note ? `${text} ${note}` : text, ...(saved ? { saved } : {}) });

  const readyFile = (session: string) => join(w.notes(session), READY_FILE), jobFile = (session: string) => join(w.notes(session), 'godot-job.json');
  const drop = (...files: string[]) => { for (const f of files) try { rmSync(f, { force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* the next one goes over it */ } };
  function tellJob(o: Open, now: { text: string; state: 'busy' | 'wait' | 'asks' | 'put' } | null) {
    const [job, ...later] = o.jobs;
    if (now && later.length) now = { ...now, text: `${now.text.replace(/[.\s]+$/, '')}. ${later.length === 1 ? 'What you asked after it comes next.' : `Then the ${later.length} things you asked after it.`}` };
    const as = JSON.stringify(now);
    if (job) { if (job.told === as) return; job.told = as; }
    say(o, 'job', now);
  }
  function done(o: Open, job: Job) {
    drop(readyFile(job.session), jobFile(job.session));
    o.jobs = o.jobs.filter((j) => j !== job);
    if (!o.jobs.length) say(o, 'job', null);
  }
  /** What the agent never started on isn't lost: it stands in the talk. */
  function unasked(o: Open, those = o.jobs) {
    for (const { session, words, send: waits } of those) if (waits?.words) w.heard(session, words, 'You asked this in Godot, but your agent hadn’t started on it yet. Ask it here if you still want it.', null);
  }
  /** It is there, and goes in when they want or when its level is open. */
  function offer(o: Open) {
    const [job] = o.jobs;
    if (!job?.ready) return;
    job.away = false; job.told = '';
    tellJob(o, { text: job.runs ? `It’s ready, but this would run by itself in Godot: ${named(newIn(job.runs, o.ran))}. Put it in only if you trust that.` : (o.line.now?.level ?? '') === job.level ? 'It’s ready to go in your level.' : `It’s ready. Open ${basename(job.level)} in Godot to put it in.`, state: 'put' });
  }
  /** What the agent made for a level of this game while it wasn't open. */
  function waiting(session: string, root: string): Job | null {
    try {
      const j = JSON.parse(readFileSync(jobFile(session), 'utf8')) as Pick<Job, 'words' | 'say' | 'level'> & { root: string };
      return j.root === root && typeof j.level === 'string' ? { session, words: String(j.words), say: String(j.say), level: j.level, send: null, ready: null, still: 0, again: false, after: false, away: false, told: '', busy: false } : null;
    } catch { return null; }
  }
  /** It needs more than the quick one can do: the agent in the chat makes it, while they stay here. One at a time, and never in between other work. */
  async function passOn(o: Open, words: string, now: string, drawn = o.drawn) {
    const level = await o.line.ask<Level>('look');
    if (level.wrong) throw Error(level.wrong);
    const note = noteOf(o, words, { parts: level.parts, ...(level.cut ? { more: 'There are more parts than these.' } : {}) }, drawn);
    o.jobs.push({ session: o.session, words, say: now, level: level.level, send: { how: howFor(note.files, readyFile(o.session)), words, note }, ready: null, still: 0, again: false, after: w.work(o.session).halted, away: false, told: '', busy: false });
    offer(o);
  }
  async function send(o: Open, job: Job, what: NonNullable<Job['send']>) {
    if (what.words) {
      drop(readyFile(job.session));
      // the level can hold other things by now, like what was made before this
      const [file] = what.note?.files ?? [], level = file && o.line.now?.level === job.level ? await o.line.ask<Level>('look').catch(() => null) : null;
      if (file && level && !level.wrong && level.level === job.level) writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as object, parts: level.parts }, null, 2));
    }
    // Stop, or the end of Godot, can come while it looked
    if (o.shut || !o.jobs.includes(job)) return;
    if (!await w.pass(job.session, what.how, what.words, what.note)) return;
    job.send = null; job.still = 0;
    if (o.jobs.includes(job)) writeFileSync(jobFile(job.session), JSON.stringify({ root: o.root, words: job.words, say: job.say, level: job.level }));
    else w.halt(job.session);
  }
  /** `yes`: what they said may run. */
  async function put(o: Open, job: Job, ready: Ready, yes = '') {
    // it goes in by itself, so what would run in Godot without a question has to be asked here
    let runs: Runs;
    // Godot takes files in and out while it imports, so one can be gone in the middle. The next look tries it again
    try { runs = runsAtOnce(o.root); } catch { return; }
    if (mustAsk(runs) && runs.print !== yes) { job.ready = ready; job.runs = runs; offer(o); return; }
    if (yes) { trust(runs); o.ran = runs.each; }
    delete job.runs;
    const still = () => !o.shut && o.jobs[0] === job;
    tellJob(o, { text: 'Putting it in your level', state: 'busy' });
    // what they did themselves is in the file first, apart from this
    if (o.line.now?.level === job.level) await keep(o);
    if (!still()) return;
    // Godot can close or be busy in between, and then what was made has to wait
    let later: Runs | null = null, sees = true;
    const may = () => { try { later = runsAtOnce(o.root); } catch { sees = false; return false; } return later.print === runs.print || !mustAsk(later); };
    const id = randomUUID();
    const did = await putReady(o.line, ready, { level: job.level, words: job.words, id }, still, may).catch(() => null);
    if (!still() || !sees) return;
    // the agent wrote something while Godot took the files in
    if (later && (later as Runs).print !== runs.print && mustAsk(later)) { job.ready = ready; job.runs = later; offer(o); return; }
    if (!did) { job.ready = ready; offer(o); return; }
    if (did.wrong && (o.line.now?.level ?? '') !== job.level) { job.ready = ready; offer(o); return; }
    if (did.wrong && !job.again) { mend(job, `That didn’t go in the open level: ${did.wrong} Nothing changed there.`); return; }
    done(o, job);
    if (did.wrong) { say(o, 'said', { text: 'What your agent made is in the game, but it didn’t fit in this level.', wrong: true, see: true }); return; }
    o.before.push({ id, session: job.session, words: job.words, say: ready.say, changes: ready.changes });
    keepDone(o);
    const pictures = picturesIn(o.root, ready.changes).flatMap((f) => { const p = nativeImage.createFromPath(f); if (p.isEmpty()) return []; const { width, height } = p.getSize(); return [{ name: basename(f), src: (Math.max(width, height) > 800 ? p.resize(width > height ? { width: 800 } : { height: 800 }) : p).toDataURL() }]; });
    w.arrived(job.session, ready.say || 'It is in your open level now.', pictures);
    say(o, 'said', { ...withNote(ready.say || 'It is in your level now.', ready.changes.length ? await keep(o) : {}), undo: ready.changes.length > 0 });
  }
  function mend(job: Job, why: string) {
    job.again = true;
    drop(readyFile(job.session));
    job.send = { how: `${why} Repair it, and write ${JSON.stringify(readyFile(job.session))} again as a whole.` };
  }
  /** Looks how the agent is getting on, and whether it has something ready. */
  async function follow(o: Open, job: Job) {
    const now = w.work(job.session), { busy, what } = now, asks = now.asks || (!job.send && now.wonders);
    // a Stop in the chat is for what they asked before it too
    if (now.halted && !busy) {
      const gone = o.jobs.filter((j) => j.session === job.session && j.send?.words && !j.after);
      unasked(o, gone);
      o.jobs = o.jobs.filter((j) => !gone.includes(j));
      if (!o.jobs.length) say(o, 'job', null);
      if (gone.includes(job)) return;
    }
    if (job.send && !busy && !now.asks) { await send(o, job, job.send); if (!job.send) return; }
    const ready = job.send ? null : readyIn(readyFile(job.session));
    if (ready && !('wrong' in ready)) return put(o, job, ready);
    if (ready && !job.again) { mend(job, ready.wrong); return; }
    if (busy || asks) job.still = 0; else job.still ||= Date.now();
    if (job.still && Date.now() - job.still > 2000) job.ended = true;
    if (asks) job.away = false;
    if (job.away) return;
    if (asks) tellJob(o, { text: now.stuck ? what! : job.send?.words ? `${job.say} But your agent needs an answer from you first.` : 'Your agent needs an answer from you.', state: 'asks' });
    else if (job.send?.words) tellJob(o, { text: `${job.say} It starts when your agent is done with something else.`, state: 'wait' });
    else if (busy) tellJob(o, { text: what || job.say || 'Your agent is working on it', state: 'busy' });
    else if (Date.now() - job.still > 2000) {
      // the next one can go on
      if (o.jobs.length > 1) { done(o, job); return; }
      tellJob(o, { text: 'Your agent stopped, and said why in the chat.', state: 'asks' });
    }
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

  /** Puts the bar where the window of the program is now, and takes it away while something else is in front. */
  function lay(o: Open) {
    const { now } = o.line, { bar, layer } = o;
    if (!now || !bar || !layer || bar.isDestroyed() || layer.isDestroyed()) return;
    const front = now.front || bar.isFocused() || layer.isFocused();
    if (front) o.away = 0; else o.away ||= Date.now();
    // from one to the other there is a moment when neither is in front
    // one that hangs says nothing, also not that something else is in front of it now
    if (now.min || (!front && Date.now() - o.away > 300) || (o.line.quiet && !bar.isFocused() && !layer.isFocused())) { bar.hide(); layer.hide(); return; }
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
  function goBack(o: Open) {
    undraw(o);
    o.bar?.hide();
    w.back(o.jobs[0]?.session ?? o.session);
  }

  /** What they drew, as files the agent in the chat can read. */
  function noteOf(o: Open, words: string, more: object = {}, drawn = o.drawn): PointedAt {
    const id = randomUUID();
    const at = join(w.notes(o.session), `godot-${id.slice(0, 8)}`);
    mkdirSync(w.notes(o.session), { recursive: true });
    writeFileSync(`${at}.json`, JSON.stringify({ what: 'This is about the game as it is open in Godot.', level: o.line.now?.level, unsavedInGodot: o.line.now?.unsaved, selected: o.line.now?.selected, ...(drawn ? { mark: drawn.mark ?? 'not on the level', picture: 'the yellow line is theirs' } : {}), words, ...more }, null, 2));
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
    if (!o.shut && (came || process.platform === 'win32')) stepAside(o);
  }
  function stepAside(o: Open) {
    const { now } = o.line;
    o.stepped = true;
    w.aside(now && !now.min ? { x: now.x, y: now.y, width: now.width, height: now.height } : undefined);
  }
  function watch(o: Open, child: { exitCode: number | null; signalCode: unknown } | null) {
    let began = false, looked = 0, ended = 0, peeked = 0, level = '', settled = false;
    const since = Date.now();
    o.timer = setInterval(() => {
      const news = o.line.read();
      // Godot can hand itself over to another process while it starts, so the one it names itself counts
      if (!ended && child && (child.exitCode !== null || child.signalCode !== null)) ended = Date.now();
      if (o.line.now ? Date.now() - looked > 1000 && !o.line.open : ended && Date.now() - ended > 10_000) { over(o); return; }
      // the add-on can stay silent, like one that this Godot can't run. The settings of the game go back long before that
      if (!o.line.now && !settled && Date.now() - since > 60_000) { settled = true; o.settled(); }
      if (!o.line.now && Date.now() - since > 10 * 60_000) { over(o, 'Godot is open, but the bar didn’t come in it. Close Godot, and press Open in Godot again.'); return; }
      if (o.line.now && Date.now() - looked > 1000) looked = Date.now();
      if (news && !began) { began = true; markOpen(o.root, o.line.now!.pid, join(o.line.folder, 'now.json')); o.settled(); void begin(o).catch(() => undefined); }
      if (news) { say(o, 'now', o.line.now); w.tell(state(o)); }
      // the first time it is in front, with the bar on it
      const typing = BrowserWindow.getFocusedWindow();
      if (!o.stepped && (!typing || windowsOf(o).includes(typing)) && o.bar?.isVisible() && o.line.now?.front && !o.line.now.moving) stepAside(o);
      if (!o.taking) undone(o);
      lay(o);
      o.who.look(o.line.now, () => w.team(o.session), () => talkOf(o));
      cards.show(o);
      // what they opened may hold changes of theirs from now on
      if (news && o.line.now && o.line.now.level !== level) { level = o.line.now.level; if (o.jobs[0]?.level === level) offer(o); }
      if (news && o.line.now?.level) mine.delete(keyOf(join(o.root, o.line.now.level.replace('res://', ''))));
      const [job] = o.jobs;
      if (!job || !o.bar || !o.line.now || job.busy || job.ready || Date.now() - peeked < 300) return;
      peeked = Date.now(); job.busy = true;
      void follow(o, job).catch((e: Error) => { if (o.shut) return; done(o, job); say(o, 'said', { text: e.message, wrong: true, see: true }); }).finally(() => { job.busy = false; });
    }, EVERY);
  }

  const talkOf = (o: Open) => { const [job] = o.jobs, its = job?.session ?? o.session, is = talkIs(job ? { ready: Boolean(job.ready), sent: !job.send?.words, ended: Boolean(job.ended) } : null, w.work(its)); return is && { title: w.title(its), is }; };
  const seen = (o: Open) => { for (const f of levelsIn(o.root)) try { o.levels.set(f, statSync(f).mtimeMs); } catch { /* gone meanwhile */ } };
  /** An agent did something: a level that is open in Godot and was changed in its file has to be told about, because the next save there wipes that out. */
  function changedBeside(o: Open) {
    const { saved = {} } = o.line.now ?? {}, saves = Object.values(saved), changed: string[] = [];
    for (const f of levelsIn(o.root)) try {
      const at = statSync(f).mtimeMs, was = o.levels.get(f);
      o.levels.set(f, at);
      // a new one is the agent's own, until the person opens it
      if (was === undefined) { if (!(`res://${relative(o.root, f).replaceAll('\\', '/')}` in saved)) mine.add(keyOf(f)); }
      else if (at !== was && !mine.has(keyOf(f)) && !saves.some((s) => Math.abs(s * 1000 - at) < 2500)) changed.push(basename(f));
    } catch { /* gone meanwhile */ }
    if (!changed.length) return;
    const text = `Your agent changed ${named(changed)} while your game is open in Godot. Open ${changed.length === 1 ? 'it' : 'them'} again there to see that (Scene, Reload Saved Scene). If you save first, that change is gone. Cairvio doesn’t save over it by itself.`;
    w.told(o.session, text);
    say(o, 'said', { text, wrong: true, see: true });
  }

  /** What the agent made, or still makes, goes on where it was. */
  function resume(o: Open) {
    const job = waiting(o.session, o.root), { busy, asks } = w.work(o.session);
    if (job && (existsSync(readyFile(o.session)) || busy || asks)) o.jobs.push(job); else drop(jobFile(o.session));
  }
  /** Opens the game of this session in Godot. `sure`: the print of what runs by itself in it, that they said yes to. */
  async function open(session: string, sure = ''): Promise<AtopOpened> {
    w.mayChange(session);
    const root = godotIn(await w.folder(session));
    if (!root) throw Error('This project has no Godot game yet.');
    const known = all.get(root);
    if (known) {
      const other = known.session !== session;
      known.session = session;
      if (other && !known.jobs.some((j) => j.session === session)) resume(known);
      if (known.line.now) await front(known);
      return { ok: true };
    }
    const runs = runsAtOnce(root);
    if (mustAsk(runs)) {
      // one that came in after the question wasn't in it
      if (sure !== runs.print) return { ok: false, runs: runs.files, print: runs.print };
      trust(runs);
    }
    const line = new Line(join(w.keeps, createHash('sha256').update(root).digest('hex').slice(0, 16)));
    const o: Open = { root, name: nameOf(root), session, line, settled: () => undefined, bar: null, layer: null, tall: 72, drawing: false, moving: false, drawn: null, before: [], busy: null, who: new WhoFile(line.folder), jobs: [], timer: undefined as never, shut: false, away: 0, levels: new Map(), ran: runs.each, stepped: false, stays: null };
    seen(o);
    // Cairvio closed and Godot stayed: the bar comes back on the one that is open
    line.read();
    if (line.open && await line.ask('front', {}, 3000).then(() => true, () => false)) { line.now = null; line.again(); all.set(root, o); goOn(o); resume(o); watch(o, null); return { ok: true }; }
    const { name } = o;
    const theirs = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
    if (![...all.values()].some((x) => x.name === name) && theirs.some((s) => s.name === `${name} - Godot Engine` || s.name.endsWith(`- ${name} - Godot Engine`))) throw Error('This game is open in Godot already, without Cairvio’s bar. Save and close it there, and try again.');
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
      // finishing the work can't take the folder away from the first moment on
      markOpen(root, 0, join(line.folder, 'now.json'));
      const child = spawn(program, ['--editor', '--path', root, ...(level ? [level] : [])], { cwd: root, detached: true, stdio: 'ignore', env: { ...w.env(), CAIRVIO_BAR: line.folder } });
      await new Promise<void>((done, fail) => { child.once('spawn', done); child.once('error', () => fail(Error('Godot didn’t start.'))); });
      child.unref();
      resume(o);
      watch(o, child);
    } catch (e) { over(o); throw e; }
    w.tell(state(o));
    return { ok: true };
  }

  const swaps = swapping<Open>({ all, open, front, say, keep, folder: w.folder });
  const cards = barCards<Open>({ all: () => all.values(), say, keep, ...w, passOn: (o, words, now, drawn) => passOn(o, words, now, drawn as Drawn | null), swap: swaps.swap });

  handle('atop-open', (session: string, sure?: string) => open(session, typeof sure === 'string' ? sure : ''));
  handle('atop-now', async (session: string): Promise<AtopNow | null> => {
    const root = godotIn(await w.folder(session)), o = root && all.get(root);
    return root ? (o ? { ...state(o), session } : { session, open: false, ready: false, unsaved: false, ...(laid(session, root) ? { waits: true as const } : {}) }) : null;
  });
  handle('atop-save', async (session: string) => {
    const o = [...all.values()].find((x) => x.session === session);
    if (!o) return;
    if (o.stays?.beside) await keep(o, { all: true, sure: o.stays.beside });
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
  on('bar-job', (o, what) => {
    const [job] = o.jobs;
    if (!job) return;
    if (what === 'put' && job.ready) { const { ready, runs } = job; job.ready = null; job.busy = true; return put(o, job, ready, runs?.print).finally(() => { job.busy = false; }); }
    if (what === 'away') { job.away = true; job.told = ''; say(o, 'job', null); }
    if (what === 'stop') {
      const began = !job.send?.words;
      if (began) w.halt(job.session);
      unasked(o);
      // the next one would start the agent again right after a Stop
      for (const j of o.jobs) done(o, j);
      say(o, 'said', { text: began ? 'Stopped. What was made so far is still in the game.' : 'Stopped.', see: began });
    }
  });
  on('bar-card', (o, what) => cards.press(o, what));
  on('bar-stop', (o) => { o.busy?.abort(); });
  on('bar-undo', async (o) => {
    if (o.taking) return;
    o.taking = true;
    const last = o.before.findLast((d) => !d.gone && d.changes.length);
    try {
      const did = await o.line.ask('undo');
      if (did.wrong) throw Error(did.wrong);
      if (last) { last.gone = 'heard'; hears(last); keepDone(o); }
    } finally { o.taking = false; }
    say(o, 'said', withNote('Taken back.', await keep(o)));
    if (last) w.heard(o.session, 'Take that back.', 'Taken back in Godot.', null);
  });
  on('bar-say', async (o, said) => {
    const words = String(said).trim().slice(0, 8000), { drawn } = o;
    if (!words || o.busy) return;
    w.typed(o.session);
    const stop = o.busy = new AbortController();
    o.who.by = 'maker';
    say(o, 'busy', true);
    try {
      // what they did themselves is in the file first, apart from this
      await keep(o);
      const { by, as } = callIn(words, w.team(o.session), (await o.line.ask<Level>('look')).parts?.map((p) => String(p.path)) ?? []);
      o.who.by = by;
      const id = randomUUID(), before = o.before.filter((d) => !d.gone).slice(-5).map(({ words, say, changes }) => ({ words, say, changes }));
      const did = await carryOut(o.line, w.plan, { id, words, ...(as ? { as } : {}), before, ...(drawn?.mark ? { mark: drawn.mark } : {}), ...(drawn?.bytes.length ? { picture: drawn.bytes } : {}) }, stop.signal);
      if (as && did.say) did.say = `${as.name}: ${did.say}`;
      const big = bigIn(did);
      if (big) { cards.offer(o, { ...big, words, say: did.say, drawn }); o.drawn = null; say(o, 'said', { text: '' }); return; }
      if (did.chat === true && !did.changes.length) { await passOn(o, words, did.say); o.drawn = null; say(o, 'said', { text: '' }); return; }
      const note = drawn ? noteOf(o, words) : null;
      w.heard(o.session, words, did.say, note);
      o.before.push({ id, session: o.session, words, say: did.say, changes: did.changes });
      keepDone(o);
      o.drawn = null;
      if (did.changes.length) fresh.set(o.session, [...(fresh.get(o.session) ?? []), { level: did.level, theyAsked: words, changes: did.changes }]);
      say(o, 'said', { ...withNote(did.say, did.changes.length ? await keep(o) : {}), undo: did.changes.length > 0 });
    } catch (e) { say(o, 'said', { text: (e as Error).message, wrong: true, again: words }); } finally { o.busy = null; o.who.by = null; say(o, 'busy', false); }
  });

  sweepLines(w.keeps, []);
  app.on('will-quit', () => { for (const o of all.values()) o.settled(); });
  return {
    /** They are in Cairvio again, and what they changed there has to be in the game here. */
    home: () => { for (const o of all.values()) if (!o.line.quiet) void keep(o, { all: true }); },
    /** Why this session's agent may not write that file now. */
    held: (file: string) => { const why = heldBy([...stillOpen(w.keeps), ...all.keys()], file, () => true); if (why && !existsSync(file)) mine.add(keyOf(file)); return mine.has(keyOf(file)) ? null : why; },
    /** An agent did a step that can have changed files. Godot tells what it saved itself a moment later. */
    worked: () => { for (const o of all.values()) { clearTimeout(o.looking); o.looking = setTimeout(() => { if (!o.shut) changedBeside(o); }, 1500); } },
    /** A game of this project, or of a piece of work in it, is open in Godot. */
    openIn: (project: string) => [...stillOpen(w.keeps), ...all.keys()].some((root) => isOf(project, root)),
    /** What they took back there, for an agent that is in the middle of its work. */
    tookBack: (session: string): string | null => unheard(session).join('\n') || null,
    /** A file with what was done in Godot since the last message, for the agent in the chat. */
    filesFor: (session: string): string[] => {
      const did = [...(fresh.get(session) ?? []), ...unheard(session).map((then) => ({ then }))], o = [...all.values()].find((x) => x.session === session);
      if (!did.length) return [];
      fresh.delete(session);
      const file = join(w.notes(session), `godot-${Date.now()}.json`);
      mkdirSync(w.notes(session), { recursive: true });
      writeFileSync(file, JSON.stringify({ what: 'What was changed in the open level since your last message, through Cairvio’s bar in Godot. Cairvio saves the level by itself after each. `before` holds how each level was before a save, the oldest first: put one of those back only when they ask, and only with Godot closed.', before: beforeIn(session), godot: o ? (o.line.now?.unsaved === false ? 'open, and saved' : 'open, and maybe not saved yet') : 'closed', did }, null, 2));
      return [file];
    },
    /** The window of Cairvio closes. Godot stays: there can be work in it that isn't saved. */
    close: () => { for (const o of all.values()) { o.shut = true; o.who.gone(); unasked(o); cards.gone(o); clearInterval(o.timer); clearTimeout(o.looking); o.busy?.abort(); o.settled(); for (const x of windowsOf(o)) x.destroy(); } all.clear(); },
  };
}
