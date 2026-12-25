import { app, dialog, type BrowserWindow } from 'electron';
import { appendFileSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { HowOpened } from '../shared/types';
import { saveFile } from '../engine/save';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** So often within a minute, opening it again by itself no longer helps. */
const MOST = 3, MINUTE = 60_000;

/** What the window should do after it stopped, by when it stopped before. The talk that was open can be the cause, so it only comes back the first time. */
export function afterStop(before: number[], now: number): { again: boolean; talk: boolean; stops: number[] } {
  const stops = [...before.filter((at) => now - at < MINUTE), now];
  return { again: stops.length <= MOST, talk: stops.length === 1, stops };
}

/** Keeps why the window stopped, for whoever looks for the cause. It holds nothing of the person's work. */
function report(line: string): string {
  const file = join(app.getPath('userData'), 'window-stopped.txt');
  try {
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 50_000) saveFile(file, readFileSync(file, 'utf8').slice(-20_000));
    appendFileSync(file, `${line}\n`);
  } catch { /* opening it again counts more */ }
  return file;
}

/** The page of the window can stop: then it opens again by itself, on the talk that was open, and says so. `lets`: what lay over the window or was served for it. */
export function handleOpened(handle: Handle, { left, damaged, version, lets }: { /** Gives the talk that was open, and forgets it: the page can't say anymore that it left. */ left: () => string | null; damaged: () => HowOpened['damaged']; /** Of Cairvio, not of the package the window is in. */ version: () => string; lets: () => void }) {
  let stops: number[] = [], stopped: HowOpened['stopped'];
  let told = false;
  // each is said once: a window that opens again later has nothing old to say
  handle('opened', (): HowOpened => {
    const list = told ? undefined : damaged(), how: HowOpened = { ...(stopped ? { stopped } : {}), ...(list ? { damaged: list } : {}) };
    told = true; stopped = undefined;
    return how;
  });
  return (win: BrowserWindow) => win.webContents.on('render-process-gone', (_e, { reason, exitCode }) => {
    lets();
    if (reason === 'clean-exit') return;
    const after = afterStop(stops, Date.now()), file = report(`${new Date().toISOString()} Cairvio ${version()}, ${process.platform}: ${reason} (${exitCode})`);
    stops = after.stops;
    const talk = left();
    stopped = { talk: after.talk ? talk : null };
    // not in the middle of this event: Electron is still putting the old page away
    const load = () => setImmediate(() => { if (!win.isDestroyed()) win.webContents.reload(); });
    if (after.again) { load(); return; }
    void dialog.showMessageBox(win, {
      type: 'warning', title: 'Cairvio', message: 'Cairvio’s window keeps stopping.', buttons: ['Open it again', 'Close Cairvio'], defaultId: 0, cancelId: 0, noLink: true,
      detail: `Your projects and sessions are saved. Why it stopped is in ${file}`,
    }).then(({ response }) => { if (response) app.quit(); else { stops = []; load(); } });
  });
}
