import { statSync } from 'node:fs';
import { dirname } from 'node:path';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { fetchNeeded, keepOnPath, keepVersion, missing, npmKit, putStopPoints, takenOff } from '../engine/computer';
import { nameGodot } from '../engine/getting';
import { onComputer, type Store } from '../engine/store';
import { askNeeded } from './mac';

interface SettleNeeds {
  win: BrowserWindow | null;
  bin: string | null;
  mac: boolean;
  program: string;
  store: Store;
  ownCairvio: (cwd: string, args: string[]) => Promise<string>;
  underWay: () => unknown;
}

/** The exe is all a person installs: it asks for Git and Node.js when they are missing, and keeps the stop points on the computer. */
export async function settleIn({ win, bin, mac, program, store, ownCairvio, underWay }: SettleNeeds) {
  if (process.platform === 'win32') try { nameGodot(); } catch { /* then it is offered again */ }
  if (bin) void keepOnPath(bin, true);
  const kit = dirname(dirname(program)), npm = npmKit();
  void keepVersion(kit, String(statSync(process.execPath).mtimeMs)).then(() => (npm ? keepVersion(npm) : undefined)).catch(() => undefined);
  if (mac && win) await askNeeded(win, store.without, (names) => store.goWithout(names));
  const without = missing().filter((n) => !store.without.includes(n.name));
  if (without.length && process.platform === 'win32' && win) {
    const names = without.map((n) => n.name).join(' and ');
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: 'Cairvio', message: `Shall I install ${names} too?`, buttons: [`Install ${names}`, 'Not now'], defaultId: 0, cancelId: 1, noLink: true,
      detail: `${without.map((n) => `${n.name} ${n.why}.`).join(' ')} ${without.length > 1 ? 'Both are' : 'It is'} free. Windows can ask for your permission.`,
    });
    if (response) store.goWithout(without.filter((n) => n.program !== 'git').map((n) => n.name));
    else {
      win?.setProgressBar(2);
      const failed: typeof without = [];
      for (const n of without) if (!await fetchNeeded(n)) failed.push(n);
      win?.setProgressBar(-1);
      for (const n of failed) {
        const { response: no } = await dialog.showMessageBox({ type: 'warning', title: 'Cairvio', message: `${n.name} didn’t install.`, detail: 'You can get it from its own page. Start Cairvio again after that.', buttons: ['Open the page', 'Close'], defaultId: 0, cancelId: 1, noLink: true });
        if (!no) void shell.openExternal(n.page);
      }
      // what is running already doesn't see the new ones
      if (failed.length < without.length && !underWay()) { app.relaunch(); app.quit(); return; }
    }
  }
  const off = takenOff(), counting = [...new Set(store.projects.flatMap((p) => onComputer(p.path)))].filter((a) => !off.includes(a));
  if (counting.length) { await putStopPoints(ownCairvio, counting); store.invalidateProject(); }
}
