import { app, dialog } from 'electron';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const note = () => join(app.getPath('userData'), 'open.json');

/**
 * At the first notice on Windows, Electron points `Cairvio.lnk` in the Start menu at the program that gives it, whatever its app id. So a
 * packaged copy that is only tried out gives none: that shortcut belongs to the installed one.
 */
export const mayNotice = (exe: string, packaged: boolean, system: string = process.platform): boolean =>
  system !== 'win32' || !packaged || existsSync(join(dirname(exe), 'Uninstall Cairvio.exe'));

/** Whether the Cairvio that is open is this same program. Then it shows itself, and this start has nothing left to say. */
export function sameProgram(file: string, exe: string): boolean {
  try {
    const { exe: open, pid } = JSON.parse(readFileSync(file, 'utf8')) as { exe?: unknown; pid?: unknown };
    if (typeof open !== 'string' || typeof pid !== 'number' || open.toLowerCase() !== exe.toLowerCase()) return false;
    process.kill(pid, 0); // only asks whether it still runs: the note stays behind when a program is cut off
    return true;
  } catch { return false; /* an older version leaves no note */ }
}

/**
 * Two Cairvios would write over each other's list, so only one can be open. The one that is open can be an older version in another
 * folder, which an installer doesn't close: the person hears that, or it looks as if the new one doesn't start.
 */
export async function alone(): Promise<boolean> {
  let mine = app.requestSingleInstanceLock();
  if (!mine && !sameProgram(note(), process.execPath)) {
    await app.whenReady();
    while (!mine) {
      const { response } = await dialog.showMessageBox({
        type: 'info', title: 'Cairvio', message: 'Another Cairvio is still open.', detail: 'It’s probably the version you had before. Close its window, then press Open this one.',
        buttons: ['Open this one', 'Cancel'], defaultId: 0, cancelId: 1, noLink: true,
      });
      if (response) return false;
      mine = app.requestSingleInstanceLock();
    }
  }
  if (mine) app.on('will-quit', () => rmSync(note(), { force: true }));
  if (mine) try { writeFileSync(note(), JSON.stringify({ exe: process.execPath, pid: process.pid })); } catch { /* the next start only asks once more */ }
  return mine;
}

/** A program that can't start says why and ends. Without its window it would keep every next start shut too. */
export function cantStart(e: unknown): void {
  const why = e instanceof Error ? e.stack ?? e.message : String(e);
  let at = join(app.getPath('userData'), 'didnt-start.txt');
  try { writeFileSync(at, why); } catch { at = ''; }
  const busy = /^(?:EBUSY|EPERM|EACCES)$/.test((e as NodeJS.ErrnoException | null)?.code ?? '');
  dialog.showErrorBox('Cairvio can’t start', `${busy ? 'Another program, such as a virus scanner, holds a file that Cairvio needs. Wait a moment, then open Cairvio again.\n\n' : ''}${why.split('\n')[0]}${at ? `\n\nThe whole message is in ${at}` : ''}`);
  app.exit(1);
}
