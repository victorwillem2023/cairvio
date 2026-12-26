import { existsSync } from 'node:fs';
import { appendFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, utilityProcess, type BrowserWindow, type UtilityProcess } from 'electron';
import { fetchModel, hasModel, hints } from '../engine/hear';
import type { Ears } from '../engine/talkdesk';
import type { Draws } from '../engine/spoken-draw';
import type { Quick } from '../engine/warm';
import type { Hearing, Took } from '../shared/hear';
import type { FromHearing, ToHearing } from './hearing';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs { win: () => BrowserWindow | null; names: () => string[]; draws: Draws; /** Where it is kept how long every order took. */ times: string; /** Where it is kept what the person thinks of Cairvio, or misses in it. */ wishes: string; /** Who says what is meant. Missing in practice. */ reader: Quick | null }
/** It holds a lot of memory, so it leaves when nobody has spoken for a while. */
const IDLE = 5 * 60_000, MOST_READ = 60_000;

export function handleHear(handle: Handle, { win, names, draws, reader, times, wishes }: Needs): { stop: () => void; /** For a phone that is the microphone. `words`: what is heard while it talks. */ phone: (words: (text: string) => void, sentence: (text: string) => void) => Ears & { ready: () => boolean; names: (names: string[]) => void; /** A phone is here, or on its way: the first sentence shouldn’t wait for the model. */ near: (yes: boolean) => void } } {
  const folder = process.env.CAIRVIO_SPEECH || join(app.getPath('appData'), 'cairvio-speech');
  let ears: UtilityProcess | null = null, idle: NodeJS.Timeout | undefined, coming: number | null = null;
  let waits: { done: (text: string) => void; fail: (e: Error) => void } | null = null;
  /** It hears sentence by sentence until the person switches it off. */
  let open = false;
  /** Somebody talks into their phone, so the words go there. */
  let far: { words: (text: string) => void; sentence: (text: string) => void } | null = null;
  let near = false, last: { quiet: number; took: number } | null = null;
  const state = (): Hearing => (coming !== null ? { is: 'coming', part: coming } : { is: hasModel(folder) ? 'ready' : 'missing' });
  const tell = () => win()?.webContents.send('hearing', state());
  const stop = () => { clearTimeout(idle); ears?.kill(); ears = null; };
  const over = (why: string) => { waits?.fail(Error(why)); waits = null; };
  /** The window hears that nobody listens anymore, so its button never shows something that isn’t so. */
  const shut = (phone = false) => { if (open) { open = false; win()?.webContents.send('hearing-shut', phone); } };
  const wake = () => {
    clearTimeout(idle);
    idle = setTimeout(() => { if (near) wake(); else if (!waits && !open) stop(); }, IDLE); idle.unref();
    if (ears) return ears;
    if (!hasModel(folder)) throw Error('Cairvio needs its speech model first.');
    const own = ears = utilityProcess.fork(join(dirname(fileURLToPath(import.meta.url)), 'hearing.js'), [], { serviceName: 'Cairvio listening' });
    own.on('message', (m: FromHearing) => {
      if (ears !== own) return;
      if (m.is === 'words') { if (far) far.words(m.text); else win()?.webContents.send('heard', m.text); }
      else if (m.is === 'early') { if (far || open) win()?.webContents.send('heard-early', { text: m.text, n: m.n }); }
      else if (m.is === 'sentence') { last = m; if (far) far.sentence(m.text); else if (open) win()?.webContents.send('sentence', m.text); }
      else if (m.is === 'trouble') { over(`Listening went wrong: ${m.why}`); stop(); shut(); }
      else { waits?.done(m.text); waits = null; }
    });
    own.on('exit', () => { if (ears === own) { ears = null; over('Listening stopped. Try it once more.'); shut(); } });
    send({ do: 'load', folder, hints: hints(names()) });
    return own;
  };
  const send = (m: ToHearing) => wake().postMessage(m);
  const answer = (m: ToHearing) => new Promise<string>((done, fail) => {
    if (waits) { fail(Error('It is still listening to something else.')); return; }
    waits = { done, fail };
    try { send(m); } catch (e) { waits = null; fail(e as Error); }
  });

  handle('hear', state);
  handle('hear-fetch', async () => {
    if (coming !== null || hasModel(folder)) return;
    coming = 0; tell();
    let told = 0;
    try { await fetchModel(folder, (part) => { coming = part; if (part === 1 || part - told > 0.01) { told = part; tell(); } }); } finally { coming = null; tell(); }
  });
  handle('hear-more', (sound: Float32Array) => { if (ears && sound instanceof Float32Array) send({ do: 'more', sound }); });
  handle('hear-open', (names: string[]) => { if (far) throw Error('Your phone is the microphone now. Stop it there first.'); if (waits) throw Error('It is still listening to something else.'); send({ do: 'open', hints: hints(Array.isArray(names) ? names.map(String) : []) }); open = true; reader?.warm(); });
  handle('hear-names', (names: string[]) => { if (open) send({ do: 'names', hints: hints(Array.isArray(names) ? names.map(String) : []) }); });
  /** Gives back what was said last, when no silence came after it. */
  handle('hear-close', () => { const was = open; open = false; return was && ears && !far ? answer({ do: 'end' }) : ''; });
  handle('hear-draw', (what: string, n: number) => { const words = String(what).trim().slice(0, 300); if (!words) throw Error('Say what to draw.'); return draws(words, (now) => win()?.webContents.send('drawn', { ...now, n })); });
  handle('hear-take', (n: number) => { if (ears && (far || open)) send({ do: 'take', n: Number(n) }); });
  /** Only how long it took, never what was said. */
  handle('hear-took', async (t: Took) => {
    const heard = t.spoken ? last : null, row = [new Date().toISOString(), t.by, t.what, t.steps, heard?.quiet ?? '', heard?.took ?? '', t.read, t.first, t.all, heard ? heard.quiet + t.first : ''].map((x) => String(x).replace(/[^\w.:-]/g, '')).join(',');
    last = null;
    if (!existsSync(times)) await writeFile(times, 'when,read by,what,steps,quiet and hearing ms,of that hearing ms,understanding ms,until something changed ms,until all was done ms,from last word to change ms\n').catch(() => undefined);
    await appendFile(times, `${row}\n`).catch(() => undefined /* only for looking back, so talking goes on without it */);
  });
  handle('hear-keep', (text: string) => { const words = String(text).replace(/\s+/g, ' ').trim().slice(0, 2000); if (!words) throw Error('There is nothing to keep.'); return appendFile(wishes, `${new Date().toISOString()}  ${words}\n`); });
  handle('hear-reads', () => reader !== null);
  handle('hear-mean', (prompt: string) => { if (!reader) throw Error('Practice has no Claude.'); const words = String(prompt); if (words.length > MOST_READ) throw Error('There is too much on the screen to read.'); return reader.ask(words); });
  const phone = (words: (text: string) => void, sentence: (text: string) => void) => {
    let known: string[] = [];
    return ({
    ready: () => hasModel(folder),
    near: (yes: boolean) => { near = yes; if (yes) wake(); },
    names: (all: string[]) => { known = all; if (ears) send({ do: 'names', hints: hints(all) }); },
    begin: () => {
      if (waits) throw Error('One moment, the last sentence is still being read.');
      // one listens at a time, and the phone in the hand goes first
      shut(true);
      send({ do: 'open', hints: hints(known) }); far = { words, sentence }; reader?.warm();
    },
    more: (sound: Float32Array) => { if (ears) send({ do: 'more', sound }); },
    end: () => answer({ do: 'end' }).finally(() => { far = null; }),
    });
  };
  return { stop: () => { stop(); reader?.close(); draws.close?.(); }, phone };
}
