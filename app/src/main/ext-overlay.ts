import { app, BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { join } from 'node:path';
import { externalAppsOf, externalRoster, loadPluginMetas, OVERLAY_WIDE } from '../engine/ext-apps';
import { createExternalOverlay, type OverlayWin } from '../engine/ext-controller';
import { isGame } from '../engine/menus';
import { listPlugins, type Ask } from '../engine/plugins';
import type { Store } from '../engine/store';
import { readTeam } from '../engine/team';
import { FIRST_TEAM } from '../shared/roles';
import type { SessionInfo } from '../shared/types';
import { inDips } from './aside';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

interface Needs {
  demo: boolean;
  store: () => Store;
  win: () => BrowserWindow | null;
  known: (path: string) => string;
  askPlugin: Ask;
  templatesDir: string;
  godotAtopOpen: (project: string) => boolean;
  sessions: () => SessionInfo[];
}

const SAFE_ID = /^[\w-]{1,80}$/;

/** Builds the real Electron floating BrowserWindow for bar.html#who. */
async function createWhoWindow(here: string, isShut: () => boolean): Promise<{ raw: BrowserWindow; wrap: OverlayWin }> {
  const raw = new BrowserWindow({
    width: OVERLAY_WIDE, height: 260, show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, title: 'Cairvio',
    webPreferences: { preload: join(here, '../preload/bar.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  raw.setAlwaysOnTop(true, 'floating');
  raw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  raw.webContents.on('will-navigate', (e) => e.preventDefault());
  // Alt+F4 / Cmd+W hides the card instead of tearing down its renderer unless Cairvio is closing
  raw.on('close', (e) => { if (!isShut()) { e.preventDefault(); raw.hide(); } });
  if (process.env.ELECTRON_RENDERER_URL) await raw.loadURL(`${process.env.ELECTRON_RENDERER_URL}/bar.html#who`);
  else await raw.loadFile(join(here, '../renderer/bar.html'), { hash: 'who' });
  const wrap: OverlayWin = {
    setBounds: (r) => raw.setBounds(r), showInactive: () => raw.showInactive(), hide: () => raw.hide(),
    isVisible: () => raw.isVisible(), isFocused: () => raw.isFocused(), isDestroyed: () => raw.isDestroyed(),
    send: (ch, data) => raw.webContents.send(ch, data), destroy: () => raw.destroy(),
  };
  return { raw, wrap };
}

/** Binds IPC listeners from the floating overlay window to the controller and returns their cleanup function. */
function bindOverlayIpc(ctrl: ReturnType<typeof createExternalOverlay>, rawWin: () => BrowserWindow | null): () => void {
  const isOurs = (e: IpcMainEvent) => { const w = rawWin(); return Boolean(w && !w.isDestroyed() && e.sender === w.webContents); };
  const onFold = (e: IpcMainEvent, folded: unknown) => { if (isOurs(e)) ctrl.fold(folded === true); };
  const onCall = (e: IpcMainEvent, role: unknown) => { if (isOurs(e) && typeof role === 'string' && SAFE_ID.test(role)) ctrl.clickCall(role); };
  const onSession = (e: IpcMainEvent, id: unknown) => { if (isOurs(e) && typeof id === 'string' && SAFE_ID.test(id)) ctrl.clickSession(id); };
  const onTall = (e: IpcMainEvent, px: unknown) => { if (isOurs(e)) ctrl.setTall(Number(px)); };
  ipcMain.on('who-fold', onFold);
  ipcMain.on('who-call', onCall);
  ipcMain.on('who-session', onSession);
  ipcMain.on('who-tall', onTall);
  return () => { ipcMain.off('who-fold', onFold); ipcMain.off('who-call', onCall); ipcMain.off('who-session', onSession); ipcMain.off('who-tall', onTall); };
}

/** Wires the floating Working together overlay for external programs into the Electron main process. */
export function handleExternalOverlay(handle: Handle, n: Needs) {
  const here = import.meta.dirname;
  let currentProject: string | null = null;
  let rawWin: BrowserWindow | null = null;
  let shutting = false;
  const onBeforeQuit = () => { shutting = true; };
  app.on('before-quit', onBeforeQuit);
  const gameCache = new Map<string, boolean>();
  const bringFront = () => { const w = n.win(); if (!w || w.isDestroyed()) return null; if (w.isMinimized()) w.restore(); w.show(); w.focus(); return w; };

  const ctrl = createExternalOverlay({
    demo: n.demo,
    enabled: () => n.store().overlay,
    project: () => currentProject ?? n.store().projectPaths[0] ?? null,
    godotAtopOpen: n.godotAtopOpen,
    toDips: process.platform === 'darwin' ? (r) => r : inDips,
    apps: async (project) => externalAppsOf(loadPluginMetas(await listPlugins(n.askPlugin, project), n.templatesDir)),
    roster: async (project, appTitle) => {
      let team = FIRST_TEAM;
      try { team = readTeam(project); } catch { /* fall back to default team */ }
      if (!gameCache.has(project)) gameCache.set(project, await isGame(project).catch(() => false));
      return externalRoster({ appTitle, team, game: gameCache.get(project) ?? false, sessions: n.sessions().filter((s) => s.project === project) });
    },
    createWindow: async () => { const created = await createWhoWindow(here, () => shutting); rawWin = created.raw; return created.wrap; },
    onCall: (project, role) => { bringFront()?.webContents.send('who-call', { project, role }); },
    onSession: (id) => { bringFront()?.webContents.send('show', id); },
  });

  const unbindIpc = bindOverlayIpc(ctrl, () => rawWin);
  handle('overlay-get', () => n.store().overlay);
  handle('overlay-set', (on: boolean) => { const next = on === true; n.store().overlay = next; ctrl.setEnabled(next); return next; });
  handle('overlay-project', (p: string | null) => {
    if (!p) { currentProject = null; ctrl.setProject(null); return; }
    try { currentProject = n.known(p); } catch { currentProject = null; }
    ctrl.setProject(currentProject);
  });

  return {
    start: () => ctrl.start(),
    refresh: () => { gameCache.clear(); ctrl.refreshApps(); },
    close: () => { shutting = true; app.off('before-quit', onBeforeQuit); unbindIpc(); rawWin = null; ctrl.close(); },
  };
}
