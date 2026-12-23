import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { app, dialog, type BrowserWindow } from 'electron';
import { backUp, backupsIn, putBack, type Around } from '../engine/backup';
import type { Store } from '../engine/store';
import type { Backup } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs { store: () => Store; win: () => BrowserWindow | null; cairvio: Around['cairvio']; /** What is still going on, as a sentence: starting again would cut it off. */ busy: () => string | null; demo: boolean }
const DAY = 20 * 3600_000;

/** The backup page in Settings, and the one it makes by itself each day the program is open. */
export function handleBackup(handle: Handle, { store, win, cairvio, busy, demo }: Needs): { daily: () => void } {
  let making: Promise<void> | null = null;
  const around = (): Around => ({ data: app.getPath('userData'), kept: { projects: store().everyProject, sessions: store().everySession }, cairvio });
  const state = (): Backup => ({ ...store().backup, busy: Boolean(making) });
  const tell = () => win()?.webContents.send('backup', state());
  const run = async () => {
    // a computer that is new or was made empty gets a folder of its own, so it never pushes out the backups of the one before
    const { folder, as = `${hostname()} ${randomBytes(2).toString('hex')}`, at } = store().backup;
    if (!folder) return;
    store().backup = { ...store().backup, as };
    let now: Backup;
    try {
      const { missed } = demo ? { missed: [] } : await backUp(folder, as, around());
      now = { folder, as, at: Date.now(), ...(missed.length ? { why: `Not in it: ${missed.join(', ')}.` } : {}) };
    } catch (e) { now = { folder, as, ...(at ? { at } : {}), why: e instanceof Error ? e.message : 'The backup didn’t work.' }; }
    // the person can have stopped it or picked another folder meanwhile
    if (store().backup.folder === folder) store().backup = now;
  };
  const make = () => {
    if (!making) { making = run().finally(() => { making = null; tell(); }); tell(); }
    return making;
  };

  handle('backup', state);
  handle('backup-now', async () => { await make(); return state(); });
  handle('backup-off', () => { store().backup = { as: store().backup.as }; return state(); });
  handle('backup-choose', async () => {
    const w = win();
    const picked = w && await dialog.showOpenDialog(w, { properties: ['openDirectory', 'createDirectory'], title: 'Where does your backup go?', defaultPath: store().backup.folder ?? homedir() });
    if (picked?.filePaths[0]) {
      store().backup = { folder: picked.filePaths[0], as: store().backup.as };
      // one that is on its way still goes to the folder before
      void (making ? making.then(make) : make());
    }
    return state();
  });
  handle('backup-back', async () => {
    const w = win();
    const picked = w && await dialog.showOpenDialog(w, { properties: ['openDirectory'], title: 'Which backup do you want back?', defaultPath: store().backup.folder ?? homedir() });
    if (!w || !picked?.filePaths[0] || demo) return;
    const found = (await backupsIn(picked.filePaths[0])).slice(0, 5);
    if (!found.length) throw Error('There is no backup of Cairvio in this folder.');
    const quiet = () => { const now = busy(); if (now) throw Error(`${now} Let it finish first.`); };
    quiet();
    const when = (at: number) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const { response } = await dialog.showMessageBox(w, {
      type: 'question', title: 'Cairvio', message: found.length > 1 ? 'Which backup do you want back?' : 'Put this backup back?', noLink: true, defaultId: 0, cancelId: found.length,
      detail: found.map((f) => `${f.computer}, ${when(f.at)}: ${f.projects} ${f.projects === 1 ? 'project' : 'projects'} and ${f.sessions} ${f.sessions === 1 ? 'session' : 'sessions'}${f.keys ? `, and the ${f.keys === 1 ? 'key of 1 Android app' : `keys of ${f.keys} Android apps`}` : ''}.`).join('\n'),
      buttons: [...found.map((f) => (found.length > 1 ? `${f.computer}, ${when(f.at)}` : 'Put it back')), 'Cancel'],
    });
    const from = found[response]?.from;
    if (!from) return;
    // a session can have woken up while the question stood there
    quiet();
    const [first, ...more] = await putBack(from, around(), (k) => store().takeBack(k));
    await dialog.showMessageBox(w, { type: 'info', title: 'Cairvio', message: first!, detail: [...more, 'Cairvio opens again now, so you see everything.'].join('\n\n'), buttons: ['OK'], noLink: true });
    app.relaunch();
    app.quit();
  });
  return {
    daily: () => {
      const b = store().backup;
      if (demo || !b.folder || Date.now() - (b.at ?? 0) < DAY) return;
      if (existsSync(b.folder)) { void make(); return; }
      // a drive that isn't connected: the page says so, and the next look tries again
      const why = 'The folder for your backup isn’t there now, so there is no new one. If it is on another drive, connect that.';
      if (b.why !== why) { store().backup = { ...b, why }; tell(); }
    },
  };
}
