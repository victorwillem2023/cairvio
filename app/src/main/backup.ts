import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { app, dialog, type BrowserWindow } from 'electron';
import { backUp, newestIn, putBack, type Around } from '../engine/backup';
import type { Store } from '../engine/store';
import type { Backup } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs { store: () => Store; win: () => BrowserWindow | null; cairvio: Around['cairvio']; busy: () => boolean; demo: boolean }
const DAY = 20 * 3600_000;

/** The backup page in Settings, and the one it makes by itself each day the program is open. */
export function handleBackup(handle: Handle, { store, win, cairvio, busy, demo }: Needs): { daily: () => void } {
  let making: Promise<void> | null = null;
  const around = (): Around => ({ data: app.getPath('userData'), kept: { projects: store().projects.map((p) => p.path), sessions: store().sessions }, cairvio });
  const state = (): Backup => ({ ...store().backup, busy: Boolean(making) });
  const tell = () => win()?.webContents.send('backup', state());
  const make = () => making ??= (async () => {
    const { folder, at } = store().backup;
    if (!folder) return;
    tell();
    try {
      const { missed } = demo ? { missed: [] } : await backUp(folder, around());
      store().backup = { folder, at: Date.now(), ...(missed.length ? { why: `Not in it: ${missed.join(', ')}.` } : {}) };
    } catch (e) { store().backup = { folder, ...(at ? { at } : {}), why: e instanceof Error ? e.message : 'The backup didn’t work.' }; }
  })().finally(() => { making = null; tell(); });

  handle('backup', state);
  handle('backup-now', async () => { await make(); return state(); });
  handle('backup-off', () => { store().backup = {}; return state(); });
  handle('backup-choose', async () => {
    const w = win();
    const picked = w && await dialog.showOpenDialog(w, { properties: ['openDirectory', 'createDirectory'], title: 'Where does your backup go?', defaultPath: store().backup.folder ?? homedir() });
    if (picked?.filePaths[0]) { store().backup = { folder: picked.filePaths[0] }; void make(); }
    return state();
  });
  handle('backup-back', async () => {
    const w = win();
    const picked = w && await dialog.showOpenDialog(w, { properties: ['openDirectory'], title: 'Which backup do you want back?', defaultPath: store().backup.folder ?? homedir() });
    if (!w || !picked?.filePaths[0] || demo) return;
    const from = await newestIn(picked.filePaths[0]);
    if (!from) throw Error('There is no backup of Cairvio in this folder.');
    if (busy()) throw Error('An agent is still working. Let it finish first.');
    const [first, ...more] = await putBack(from, around(), (k) => store().takeBack(k));
    await dialog.showMessageBox(w, { type: 'info', title: 'Cairvio', message: first!, detail: [...more, 'Cairvio opens again now, so you see everything.'].join('\n\n'), buttons: ['OK'], noLink: true });
    app.relaunch();
    app.quit();
  });
  // a drive that isn't connected is no fault each hour: the page says so, and the next look tries again
  return { daily: () => { const { folder, at } = store().backup; if (!demo && folder && existsSync(folder) && Date.now() - (at ?? 0) > DAY) void make(); } };
}
