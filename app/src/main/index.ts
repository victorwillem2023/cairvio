import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSessionMessages, query } from '@anthropic-ai/claude-agent-sdk';
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type IpcMainInvokeEvent } from 'electron';
import { listCards } from '../engine/cards';
import { readChanges, readPatch } from '../engine/changes';
import { practice, PRACTICE_CARDS, practiceProject, practiceSignIn } from '../engine/practice';
import { Session, type Tools } from '../engine/session';
import { Store } from '../engine/store';
import type { Begin, SessionInfo } from '../shared/types';

const here = dirname(fileURLToPath(import.meta.url));
const demo = process.argv.includes('--demo');
if (demo) app.setPath('userData', join(app.getPath('temp'), `cairvio-practice-${process.pid}`));

let win: BrowserWindow | null = null;
let store: Store;
const open = new Map<string, Session>();

/** The agent's own program. It comes with the SDK, so the person installs nothing extra, and it shares their sign-in. */
function claudeProgram(): string {
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const find = createRequire(createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk'));
  return find.resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/${name}`);
}

/** The marks of a Claude Code session this program was started from would make the new one think it is a part of it. */
function cleanEnv() {
  const env = { ...process.env };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION']) delete env[k];
  return env;
}

const signIn = () => new Promise<boolean>((done) => {
  const p = spawn(claudeProgram(), ['auth', 'login'], { env: cleanEnv(), windowsHide: true, stdio: 'ignore' });
  p.on('error', () => done(false));
  p.on('exit', (code) => done(code === 0));
});

const tools: Tools = {
  query: demo ? practice() : query,
  history: demo ? async () => [] : async (id, dir) => (await getSessionMessages(id, { dir })).flatMap((m) => (m.type === 'system' ? [] : [{ ...m, type: m.type }])),
  signIn: demo ? practiceSignIn : signIn,
  env: cleanEnv(),
  look: readChanges,
  changed: (s) => { news.add(s); sendSoon ??= setTimeout(sendNews, 50); },
};

/** Text comes in a few letters at a time, so the window gets at most twenty updates a second. */
const news = new Set<Session>();
let sendSoon: ReturnType<typeof setTimeout> | null = null;
function sendNews() {
  sendSoon = null;
  for (const s of news) win?.webContents.send('view', s.view());
  news.clear();
  win?.webContents.send('sessions', store.sessions);
  store.save();
}

function sessionOf(id: string): Session {
  const known = open.get(id);
  if (known) return known;
  const info = store.sessions.find((s) => s.id === id);
  if (!info) throw Error('This session is not in the list anymore.');
  const s = new Session(info, tools);
  open.set(id, s);
  return s;
}

function begin(what: Begin): string {
  const card = 'card' in what ? what.card : null;
  const text = card ? `/work ${card.number}` : (what as { text: string }).text.trim();
  if (!text) throw Error('Say what you want to make first.');
  const info: SessionInfo = {
    id: randomUUID(), project: known(what.project), title: card?.title ?? text.split('\n')[0]!.slice(0, 80),
    ...(card ? { card: card.number } : {}), state: 'quiet', stages: [], updated: Date.now(),
  };
  store.addSession(info);
  sessionOf(info.id).say(text);
  return info.id;
}

/** Work starts only in a folder the person added themselves. */
function known(path: string): string {
  if (!store.projects.some((p) => p.path === path)) throw Error('Add this project first.');
  return path;
}

function openTerminal(id: string) {
  const s = sessionOf(id);
  const agent = s.info.agentId;
  if (!agent || !/^[\w-]+$/.test(agent)) return;
  s.close();
  const at = { cwd: s.info.project, env: cleanEnv(), detached: true, stdio: 'ignore' as const };
  // "start" reads its first word as the window's title only in quotes, and Node adds those only around a space.
  if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', 'Cairvio session', 'cmd', '/k', 'claude', '--resume', agent], at).unref();
  else if (process.platform === 'darwin') spawn('osascript', ['-e', `tell app "Terminal" to do script "cd " & quoted form of "${s.info.project.replace(/["\\]/g, '\\$&')}" & " && claude --resume ${agent}"`], at).unref();
  else spawn('x-terminal-emulator', ['-e', 'claude', '--resume', agent], at).on('error', () => undefined).unref();
}

/** Only our own window may ask for anything. The program opens no port an agent could press a button through. */
function handle<A extends unknown[], R>(name: string, run: (...args: A) => R) {
  ipcMain.handle(name, (e: IpcMainInvokeEvent, ...args) => {
    if (e.sender !== win?.webContents || e.senderFrame !== win.webContents.mainFrame) throw Error('Not allowed.');
    return run(...(args as A));
  });
}

handle('projects', () => store.projects);
handle('add-project', async () => {
  const picked = win && await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Open a project' });
  return picked && picked.filePaths[0] ? store.addProject(picked.filePaths[0]) : null;
});
handle('cards', (project: string) => (demo ? { ok: true, cards: PRACTICE_CARDS } : listCards(known(project))));
handle('sessions', () => store.sessions);
handle('open', async (id: string) => { const s = sessionOf(id); await s.load(); return s.view(); });
handle('begin', (what: Begin) => begin(what));
handle('say', (id: string, text: string) => sessionOf(id).say(text));
handle('answer', (id: string, q: string, keys: string[]) => sessionOf(id).answer(q, keys));
handle('stop', (id: string) => sessionOf(id).stop());
handle('picture', (id: string, picture: string) => sessionOf(id).picture(picture));
handle('patch', (id: string, tree: string, path: string) => {
  const s = sessionOf(id);
  const c = s.changesAt(tree);
  return c ? readPatch(s.info.project, c, path) : '';
});
handle('terminal', (id: string) => openTerminal(id));

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 820, minHeight: 560, backgroundColor: '#0e0e10', title: 'Cairvio', show: false,
    webPreferences: { preload: join(here, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, allow) => allow(false));
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(here, '../renderer/index.html'));
}

if (!demo && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
    store = new Store(join(app.getPath('userData'), 'cairvio.json'));
    if (demo) store.addProject(practiceProject(join(app.getPath('userData'), 'Practice')));
    // Sessions that wait for the plan to open again keep their alarm, and a session cut off by closing the program says so.
    for (const s of store.sessions) if (s.wakeAt || s.state === 'working') sessionOf(s.id);
    createWindow();
  });
  app.on('window-all-closed', () => { for (const s of open.values()) s.close(); if (sendSoon) { clearTimeout(sendSoon); sendNews(); } app.quit(); });
}

