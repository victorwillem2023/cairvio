import { execFile } from 'node:child_process';
import { mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { BrowserWindow, desktopCapturer, nativeImage, shell, systemPreferences } from 'electron';
import { fileIn, fileOf, frontWith, GONE, MANY, MODEL, namesFor, PICTURE, pictureIn, placeIn, PROGRAMS, textIn, useOf, windowOf, type Program, type Use, type Win } from '../engine/programs';
import type { ProgramNow } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With { keeps: string; /** Every folder the work of this session can be in. */ folders: (session: string) => Promise<string[]>; tell: (now: ProgramNow | { session: string; gone: true }) => void;
  /** The person goes to that program now, so Cairvio's window goes out of the way. `where`: the program's window in real pixels, when that is known. */
  aside: (where?: Electron.Rectangle) => void }
interface Step { use: Use; at: number }
interface Follow { now: ProgramNow | null; window: Win | null; file: string | null; /** What the project is called in that program. */ names: Partial<Record<Program, string[]>>; steps: Map<string, Step>; /** Programs the agent started without a window. */ unseen: Set<Program>; ended: boolean; /** The agent's file was seen in the title of the window. */ saved: boolean; timer?: NodeJS.Timeout | undefined; turn: number }

/** The program needs a moment to draw what the step did. */
const DRAWS = 300;
/** A long step gets a new picture this often. */
const AGAIN = 5000;
const WIDE = 1280;
/** A program that was just started has no window yet, so it is looked for again after each of these. */
const COMES = [3000, 7000, 20_000, 30_000];
/** Without a picture to take for so long, the window that takes them closes. */
const IDLE = 60_000;

/** Takes one frame of the window it is given, and nothing else on the screen. Null when that shows nothing: some programs draw where it can't be seen. */
const TAKE = `(async () => {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
  const [track] = stream.getVideoTracks();
  try {
    const frames = new MediaStreamTrackProcessor({ track }).readable.getReader();
    for (let i = 0; i < 3; i++) {
      const { value: frame } = await frames.read();
      if (!frame) return null;
      const by = Math.min(1, ${WIDE} / frame.displayWidth), width = Math.round(frame.displayWidth * by), height = Math.round(frame.displayHeight * by);
      const page = new OffscreenCanvas(width, height), on = page.getContext('2d', { willReadFrequently: true });
      on.drawImage(frame, 0, 0, width, height);
      frame.close();
      const all = on.getImageData(0, 0, width, height).data;
      let same = 0, black = 0, looked = 0;
      for (let n = 0; n < all.length; n += 4 * 97) { looked++; if (Math.abs(all[n] - all[0]) + Math.abs(all[n + 1] - all[1]) + Math.abs(all[n + 2] - all[2]) < 6) same++; if (!(all[n] | all[n + 1] | all[n + 2])) black++; }
      // some desktops of Linux don't draw what another window covers, and give black for it
      if (same === looked || (${process.platform === 'linux'} && black * 5 > looked)) continue;
      const file = await page.convertToBlob({ type: 'image/jpeg', quality: 0.84 });
      return await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file); });
    }
    return null;
  } finally { track.stop(); }
})()`;

class Eye {
  private page: BrowserWindow | null = null;
  private wants: Win | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private idle: NodeJS.Timeout | undefined;
  private shut = false;
  constructor(private readonly keeps: string) {}
  /** This computer doesn't let it look: a Mac without the person's yes, and Linux where each look would ask them again. */
  get blind() { return process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') !== 'granted' : process.platform === 'linux' && (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY)); }
  windows(): Promise<Win[]> { return desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }).then((all) => all.map(({ id, name }) => ({ id, name })), () => []); }
  private async open(): Promise<BrowserWindow> {
    if (this.page && !this.page.isDestroyed()) return this.page;
    const page = new BrowserWindow({ show: false, width: 200, height: 200, skipTaskbar: true, webPreferences: { partition: 'programs', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    this.page = page;
    page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // it may only see the window that was chosen here
    page.webContents.session.setDisplayMediaRequestHandler((_, give) => { if (this.wants) give({ video: this.wants }); else give({}); });
    mkdirSync(this.keeps, { recursive: true });
    const file = join(this.keeps, 'eye.html');
    writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Cairvio</title>');
    await page.loadFile(file);
    return page;
  }
  /** `still`: whether that window has the same thing open. It is asked right before and right after, because this can wait for other pictures. */
  take(win: Win, still: (all: Win[]) => boolean): Promise<string | null | 'else'> {
    const next = this.queue.then(async () => {
      if (this.shut) return null;
      clearTimeout(this.idle);
      let late: NodeJS.Timeout | undefined;
      try {
        const page = await this.open();
        if (!still(await this.windows())) return 'else';
        this.wants = win;
        const src = await Promise.race([page.webContents.executeJavaScript(TAKE, true) as Promise<string | null>, new Promise<null>((done) => { late = setTimeout(() => { this.close(); done(null); }, 4000); })]);
        if (!still(await this.windows())) return 'else';
        return typeof src === 'string' && src.startsWith('data:image/jpeg;base64,') ? src : null;
      } catch { return null; } finally { clearTimeout(late); this.wants = null; this.idle = setTimeout(() => this.close(), IDLE); }
    });
    this.queue = next;
    return next;
  }
  close() { clearTimeout(this.idle); if (this.page && !this.page.isDestroyed()) this.page.destroy(); this.page = null; }
  end() { this.shut = true; this.close(); }
}

/** Shows in the talk what the agent does in a real program: a picture of only that program's window, after each step there. Nothing of it is kept, and it stays on this computer. */
export function handlePrograms(handle: Handle, w: With) {
  const all = new Map<string, Follow>(), eye = new Eye(w.keeps);
  const show = (session: string, f: Follow, now: ProgramNow) => { f.now = now; w.tell(now); };
  function clear(session: string, f: Follow) {
    clearInterval(f.timer); f.timer = undefined; f.steps.clear();
    f.turn++; f.window = null; f.file = null; f.unseen.clear(); f.names = {}; f.saved = false;
    if (f.now) { f.now = null; w.tell({ session, gone: true }); }
  }
  const smaller = (file: string) => { const p = nativeImage.createFromPath(file); return p.isEmpty() ? null : `data:image/jpeg;base64,${(p.getSize().width > WIDE ? p.resize({ width: WIDE }) : p).toJPEG(84).toString('base64')}`; };

  /** `done`: what the step gave back, once it ended. */
  async function look(session: string, f: Follow, { use, at }: Step, done?: { content: unknown; failed: boolean }) {
    const { turn } = f, { program } = use, about = PROGRAMS[program], folders = await w.folders(session);
    if (f.turn !== turn) return;
    const was = f.now?.program === about.name ? f.now : null;
    // refused, or it never reached the program: nothing says yet that the agent works there
    if (!was && (!done || done.failed)) return;
    const base = { session, program: about.name, at: was?.at ?? 0, ...(was?.picture ? { picture: was.picture } : {}) };
    const own = done && !done.failed ? pictureIn(done.content) : null, words = done ? `${use.words}\n${textIn(done.content)}` : use.words;
    const model = done && program === 'blender' ? fileIn(words, MODEL, folders, at - 2000) : null;
    if (model) f.file = model;
    const blind = !use.unseen && eye.blind;
    if (!use.unseen && !blind) {
      if (!f.names[program]?.length) f.names[program] = namesFor(program, folders);
      const names = f.names[program]!, find = (list: Win[]) => windowOf(program, list, folders, names, f.saved), found = find(await eye.windows());
      if (f.turn !== turn) return;
      if (found === 'many' || (found === 'other' && about.open && !f.unseen.has(program) && !own)) { f.window = null; show(session, f, { session, program: about.name, at: 0, how: found }); return; }
      if (found && found !== 'other') {
        f.unseen.delete(program);
        if (program === 'blender' && fileOf(found)) f.saved = true;
        const picture = await eye.take(found, (list) => { const again = find(list); return typeof again === 'object' && again?.id === found.id; }), now = Date.now();
        if (f.turn !== turn) return;
        if (picture === 'else') { f.window = null; show(session, f, { session, program: about.name, at: 0, how: 'other' }); return; }
        f.window = found;
        show(session, f, picture ? { session, program: about.name, how: 'window', at: now, picture } : { ...base, how: 'window' });
        return;
      }
    }
    if (f.turn !== turn || !done) return;
    const file = own ? null : fileIn(words, PICTURE, folders, at - 2000), picture = own ?? (file && smaller(file));
    const unseen = use.unseen || f.unseen.has(program), saved = program === 'blender' ? f.file : null, fresh = picture ? { picture, at: file ? statSync(file).mtimeMs : Date.now() } : {};
    if (!picture && !was && ((!unseen && !about.open) || (unseen && !saved))) return;
    show(session, f, { ...base, ...fresh, how: unseen ? 'unseen' : blind ? 'window' : 'away', ...(picture ? { made: true as const } : was?.made ? { made: true as const } : {}), ...(unseen && saved ? { file: basename(saved) } : {}) });
  }

  /** A step that takes long gets a new picture now and then. */
  function often(session: string, f: Follow) {
    f.timer ??= setInterval(() => { const s = [...f.steps.values()].at(-1); if (s && !s.use.unseen && Date.now() - s.at > AGAIN - 500) void look(session, f, s).catch(() => undefined); }, AGAIN);
  }

  handle('program-now', (session: string) => all.get(String(session))?.now ?? null);
  /** Gives why it didn't work, or nothing. */
  handle('program-open', async (session: string): Promise<string> => {
    const f = all.get(String(session)), now = f?.now;
    if (!f || !now) return 'That program isn’t open anymore.';
    if (now.how === 'unseen') {
      if (!f.file) return '';
      let same = false;
      try { same = MODEL.test(f.file) && realpathSync(f.file) === f.file; } catch { /* it is gone */ }
      if (!same || await shell.openPath(f.file)) return `Your computer couldn’t open ${basename(f.file)}. Is ${now.program} the program for such files?`;
      w.aside();
      return '';
    }
    const program = (Object.keys(PROGRAMS) as Program[]).find((p) => PROGRAMS[p].name === now.program)!;
    const { file, args, env } = frontWith(program, f.window?.id ?? null, f.names[program]?.[0]);
    const { code, out } = await new Promise<{ code: number; out: string }>((done) => { execFile(file, args, { windowsHide: true, timeout: 15_000, env: { ...process.env, ...env } }, (e, out) => done({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out) })); });
    if (code === 0) w.aside(placeIn(out));
    return code === 0 ? '' : code === GONE ? `Cairvio can’t find your project in ${now.program}. Is it still open?` : code === MANY ? `More than one ${now.program} is open. Pick the right one in the taskbar.` : `${now.program} didn’t come to the front. Pick it in the taskbar.`;
  });

  return {
    /** Every message of an agent passes here. */
    heard(session: string, m: SDKMessage) {
      let f = all.get(session);
      if (m.type === 'result') { if (f) { f.ended = true; if (m.subtype !== 'success') f.turn++; f.steps.clear(); clearInterval(f.timer); f.timer = undefined; } return; }
      if ((m.type !== 'assistant' && m.type !== 'user') || !Array.isArray(m.message.content)) return;
      // new work began: what stood there was about the work before it
      if (m.type === 'assistant' && f?.ended) { f.ended = false; clear(session, f); }
      for (const b of m.message.content) {
        if (b.type === 'tool_use') {
          const use = useOf(b.name, (b.input ?? {}) as Record<string, unknown>);
          if (!use) continue;
          if (!f) all.set(session, f = { now: null, window: null, file: null, names: {}, steps: new Map(), unseen: new Set(), ended: false, saved: false, turn: 0 });
          if (use.unseen) f.unseen.add(use.program); else if (!b.name.startsWith('mcp__')) f.unseen.delete(use.program);
          f.steps.set(b.id, { use, at: Date.now() });
          often(session, f);
        } else if (b.type === 'tool_result') {
          const s = f?.steps.get(b.tool_use_id);
          if (!f || !s) continue;
          f.steps.delete(b.tool_use_id);
          if (!f.steps.size) { clearInterval(f.timer); f.timer = undefined; }
          const follow = f, done = { content: b.content, failed: b.is_error === true }, { turn } = f;
          const later = (ms: number, then: number) => setTimeout(() => {
            if (follow.turn !== turn || (then && (follow.now?.how !== 'away' || follow.steps.size))) return;
            void look(session, follow, s, done).then(() => { if (!done.failed && !s.use.unseen && follow.now?.how === 'away' && then < COMES.length) later(COMES[then]!, then + 1); }, () => undefined);
          }, ms).unref();
          later(DRAWS, 0);
        }
      }
    },
    /** Whether the agent works now. While it waits for the person nothing new happens there. `asks`: it wants a yes in the middle of its work; without that it stopped, its steps never end, and a window that comes later is the person's. */
    works(session: string, busy: boolean, asks = false) {
      const f = all.get(session);
      if (!f) return;
      if (busy) { if (f.steps.size) often(session, f); } else { clearInterval(f.timer); f.timer = undefined; if (!asks) { if (!f.ended) f.turn++; f.ended = true; f.steps.clear(); } }
    },
    letGo(session: string) { const f = all.get(session); if (f) { clear(session, f); all.delete(session); } },
    close() { for (const f of all.values()) { f.turn++; clearInterval(f.timer); } all.clear(); eye.end(); },
  };
}
