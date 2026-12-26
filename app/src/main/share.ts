import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, session as sessions, shell } from 'electron';
import { saveFile } from '../engine/save';
import { askFor, MAY_WRITE, repairFor, SHARE_FILE, whileWaiting, type Sharing } from '../engine/share';
import type { Held, ShareLook } from '../shared/share';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  demo: boolean;
  sharing: Sharing;
  of: (id: string) => { project: string; held: Held };
  window: () => BrowserWindow | null;
  notes: (id: string) => string;
  mayChange: (project: string) => string;
  say: (id: string, words: string) => Promise<void>;
  terminal: (folder: string, command: string[]) => void;
  claude: () => string;
  /** Stops here when the studio keeps its projects off claude.ai. */
  rules: { mayShare: () => Promise<void> };
}

const PRACTICE_PAGE = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Loops in Bruges</title><body style="font:16px system-ui;margin:32px"><h1>Loops in Bruges</h1><p>This is a practice page. It never leaves this computer.</p></body></html>';

let shown: BrowserWindow | null = null;
/** The page as it would be on claude.ai: on its own, with nothing from the web and nothing from this computer but itself. */
async function show(file: string, parent: BrowserWindow | null) {
  shown?.destroy();
  const partition = 'share-look', own = sessions.fromPartition(partition), page = pathToFileURL(file).href;
  own.setPermissionRequestHandler((_w, _p, allow) => allow(false));
  own.setPermissionCheckHandler(() => false);
  own.removeAllListeners('will-download');
  own.on('will-download', (e) => e.preventDefault());
  own.webRequest.onBeforeRequest((r, go) => go({ cancel: !/^(?:data|blob):/.test(r.url) && r.url.split(/[?#]/)[0] !== page }));
  // calls between browsers don't pass the line above; with a proxy that isn't there they lead nowhere
  await own.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: '<-loopback>' });
  const win = new BrowserWindow({ ...(parent ? { parent } : {}), width: 1100, height: 760, autoHideMenuBar: true, title: 'Your page', webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true } });
  shown = win;
  win.on('closed', () => { if (shown === win) shown = null; });
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => { if (e.url.split(/[?#]/)[0] !== page) e.preventDefault(); });
  // a game that asks "leave without saving?" would keep the window open
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault());
  void win.loadURL(page).catch(() => undefined);
}

export function handleShare(handle: Handle, o: Needs) {
  const file = (id: string) => join(o.notes(id), SHARE_FILE);
  const look = (id: string): ShareLook => { const { project, held } = o.of(id); return { ...o.sharing.look(project, file(id)), held }; };
  const ask = async (id: string, words: string) => {
    const at = file(id);
    const { held } = o.of(id);
    if (held === 'asks' || held === 'works') throw Error(held === 'asks' ? 'Your agent waits for your answer. Give that first.' : 'Your agent is busy. Try again when it is done.');
    mkdirSync(dirname(at), { recursive: true });
    if (o.demo) saveFile(at, PRACTICE_PAGE);
    else { await o.say(id, whileWaiting(words, held)); o.sharing.asked(at); }
    return look(id);
  };
  handle('share-look', look);
  handle('share-make', async (id: string) => { o.mayChange(o.of(id).project); await o.rules.mayShare(); return ask(id, askFor(file(id))); });
  handle('share-repair', (id: string) => ask(id, repairFor(file(id), look(id).page?.stops ?? [])));
  handle('share-show', async (id: string) => { await show(o.sharing.show(file(id)), o.window()); return look(id); });
  // only a press on the button that says so gets here, and it is for the page that stood there
  handle('share-put', async (id: string, mark: string, fresh: unknown) => {
    if (o.demo) throw Error('This is practice, so nothing goes online.');
    await o.rules.mayShare();
    const { project } = o.of(id), { folder, words } = o.sharing.ready(o.mayChange(project), file(id), String(mark), fresh === true);
    try { o.terminal(folder, [o.claude(), words, '--allowedTools', MAY_WRITE]); } catch (e) { o.sharing.stop(project); throw e; }
    return look(id);
  });
  handle('share-stop', (id: string) => { o.sharing.stop(o.of(id).project); return look(id); });
  handle('share-open', (id: string) => { const { link } = look(id); if (!link) throw Error('There is no page on claude.ai yet.'); return shell.openExternal(link.url); });
}
