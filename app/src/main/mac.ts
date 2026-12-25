import { app, dialog, shell, type BrowserWindow } from 'electron';
import { missing, onPath, type Needed } from '../engine/computer';
import { askForGit, hasGit } from '../engine/mac';

/**
 * Only in the folder with programs does the app have a place that stays: a Mac runs a downloaded one from a hidden folder that is gone
 * later, and the `cairvio` command points to where the app is. Says whether this start goes on.
 */
export async function inItsPlace(): Promise<boolean> {
  if (app.isInApplicationsFolder()) return true;
  await app.whenReady();
  const { response } = await dialog.showMessageBox({
    type: 'question', title: 'Cairvio', message: 'Move Cairvio to your Applications folder?', buttons: ['Move it', 'Quit'], defaultId: 0, cancelId: 1,
    detail: 'It can only work from there. An older Cairvio in that folder goes to the Trash. Your projects and settings stay.',
  });
  if (response) return false;
  // it starts again from there by itself
  try { if (app.moveToApplicationsFolder({ conflictHandler: (kind) => kind === 'exists' })) return false; } catch { /* said below */ }
  await dialog.showMessageBox({ type: 'warning', title: 'Cairvio', message: 'Cairvio couldn’t be moved.', detail: 'Close Cairvio everywhere, drag it to Applications in the Finder yourself, and open it from there.', buttons: ['OK'] });
  return false;
}

/** Git and Node.js come from their own makers here: the person gets them, and starts Cairvio again. `without`: what they do without. */
export async function askNeeded(win: BrowserWindow, without: string[], goWithout: (names: string[]) => void): Promise<void> {
  const git = missing().some((n) => n.program === 'git') || !hasGit(onPath('git'));
  const lacks: Pick<Needed, 'name' | 'why' | 'page' | 'program'>[] = [...(git ? [{ name: 'Git', why: 'keeps the history of your projects', page: 'https://git-scm.com/downloads', program: 'git' } as const] : []), ...missing().filter((n) => n.program !== 'git')].filter((n) => !without.includes(n.name));
  if (!lacks.length) return;
  const names = lacks.map((n) => n.name).join(' and ');
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', title: 'Cairvio', message: `Get ${names} too?`, buttons: [`Get ${names}`, 'Not now'], defaultId: 0, cancelId: 1,
    detail: `${lacks.map((n) => `${n.name} ${n.why}.`).join(' ')} ${lacks.length > 1 ? 'Both are' : 'It is'} free. ${git ? 'Your Mac asks about Git itself. ' : ''}${lacks.length > 1 || !git ? 'The page of Node.js opens in your browser. ' : ''}Start Cairvio again after that.`,
  });
  if (response) return goWithout(lacks.filter((n) => n.program !== 'git').map((n) => n.name));
  for (const n of lacks) if (n.program === 'git') askForGit(); else void shell.openExternal(n.page);
}
