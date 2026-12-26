import { app, dialog, type BrowserWindow } from 'electron';
import { runNode } from '../engine/computer';
import { godotIn } from '../engine/engine';
import { getNeed } from '../engine/getting';
import { isForGame } from '../engine/menus';
import { addFree, addPlugin, listFree, listPlugins, removePlugin, switchPlugin, stopPlugin } from '../engine/plugins';
import { practiceDrop } from '../engine/practice-spike';
import type { Session } from '../engine/session';
import { buildIt, dropSpike, isSpike, spikesOf } from '../engine/spike';
import type { Store } from '../engine/store';
import { keepCopy } from '../engine/toolbox';
import type { Card, FreeTool, Plugin, PluginWhere } from '../shared/types';
import type { Fitting } from './fitting';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type AskPlugin = (project: string, args: string[]) => Promise<string>;

interface Needs {
  store: () => Store;
  open: Map<string, Session>;
  win: () => BrowserWindow | null;
  fitting: () => Fitting | undefined;
  askPlugin: AskPlugin;
  program: string;
  demo: boolean;
  known: (path: string) => string;
  mayChange: (path: string) => string;
  sessionOf: (id: string) => Session;
  folderOfApp: (s: Session) => Promise<string>;
  godotScript: (name: string) => string;
  beginSpike: (project: string, question: string, card?: number, title?: string) => string;
  dropWanted: (id: string) => Promise<void>;
  isGame?: (project: string) => Promise<boolean>;
  onRenew?: () => void;
  start: (project: string, text: string, card: Card | null, title?: string, send?: (id: string) => string) => string;
}

function registerSpikes(handle: Handle, n: Needs): void {
  const { store, program, demo, known, mayChange, sessionOf, beginSpike, dropWanted, start } = n;
  /** The session of a spike that is written down. */
  const learnedIn = async (id: string) => {
    const s = sessionOf(id);
    await s.load();
    const { spike } = s.info;
    if (!spike?.note || !isSpike(s.topic) || (spike.topic ?? s.topic) !== s.topic) throw Error('It isn’t written down yet what this taught.');
    return { s, spike, topic: s.topic };
  };
  handle('spikes', (project: string) => spikesOf(known(project), store().sessions.filter((s) => s.project === project)));
  handle('spike-begin', (project: string, question: string, card?: Card) => beginSpike(project, String(question), card?.number, card?.title));
  handle('spike-build', async (id: string) => {
    const { s, spike, topic } = await learnedIn(id);
    if (spike.into && store().sessions.some((x) => x.id === spike.into)) return spike.into;
    const words = buildIt(topic, spike.card);
    const session = start(s.info.project, words, null, `Build: ${spike.question.slice(0, 73)}`, (at) => { if (spike.card) sessionOf(at).info.card = spike.card; return words; });
    s.builds(session);
    return session;
  });
  handle('spike-drop', async (id: string) => {
    const { s, spike, topic } = await learnedIn(id);
    if (s.info.state === 'working') return 'It is still working. Wait until it stops.';
    await dropWanted(id);
    const why = await (demo ? practiceDrop : (project: string, x: string) => dropSpike(program, project, x, spike.place))(mayChange(s.info.project), topic);
    if (why === null) s.cleared();
    return why;
  });
}

/** Plugins, free tools, plugin pages, and spikes IPC endpoints. */
export function handlePlugins(handle: Handle, n: Needs): { renewed: (project: string, only?: boolean) => Promise<Plugin[]>; freeHere: (project: string) => Promise<FreeTool[]>; getProgram: (at: string, tool: string, need: string) => ReturnType<typeof getNeed> } {
  const { open, win, fitting, askPlugin, demo, known, mayChange, sessionOf, folderOfApp, godotScript } = n;
  /** What is on now also counts in talks that are open already. */
  const renewed = (project: string, only = false) => {
    for (const s of open.values()) if (!only || s.info.project === project) s.renew();
    win()?.webContents.send('pages');
    n.onRenew?.();
    return listPlugins(askPlugin, project);
  };
  /** Only Windows has the installer that gets them. */
  const freeHere = async (project: string) => (await listFree(askPlugin, project)).map((t): FreeTool => (process.platform === 'win32' ? t : { ...t, needs: t.needs.map(({ winget: _, ...rest }) => rest) }));

  handle('plugins', (project: string) => listPlugins(askPlugin, known(project)));
  handle('plugin-add', async (project: string) => {
    const w = win(), picked = w && await dialog.showOpenDialog(w, { properties: ['openDirectory'], title: 'Choose the folder of the plugin' });
    if (!picked || !picked.filePaths[0]) return null;
    await addPlugin(askPlugin, mayChange(project), picked.filePaths[0]);
    return listPlugins(askPlugin, project);
  });
  const getProgram = (at: string, tool: string, need: string) => getNeed(tool, need, {
    list: () => freeHere(at),
    parts: () => new Promise<void>((done) => { runNode([godotScript('windows.mjs'), 'parts', 'web'], { cwd: app.getPath('temp'), timeout: 10 * 60_000, maxBuffer: 1 << 20 }, () => done()); }),
  });
  handle('plugin-get', (project: string, tool: string, need: string) => getProgram(known(project), String(tool), String(need)));

  handle('plugin-engine', async (session: string) => {
    const s = sessionOf(session), { project } = s.info;
    if (demo || !godotIn(await folderOfApp(s))) return null;
    const need = (await freeHere(project)).find((t) => t.name === 'godot')?.needs.find((x) => x.name === 'Godot');
    return need?.winget && !need.here ? { project, tool: 'godot', need: need.name, web: need.web } : null;
  });
  handle('plugins-free', async (project: string) => ({ tools: await freeHere(known(project)), game: await (n.isGame ?? isForGame)(project).catch(() => false) }));
  handle('plugin-free', async (project: string, name: string) => { keepCopy(name); await addFree(askPlugin, mayChange(project), name); return listPlugins(askPlugin, project); });
  handle('plugin-on', async (project: string, name: string, print: string, where: PluginWhere) => { await switchPlugin(askPlugin, mayChange(project), name, String(print), where); fitting()?.gone(project, name); return renewed(project, where === 'here'); });
  handle('plugin-off', async (project: string, name: string) => { await stopPlugin(askPlugin, mayChange(project), name); return renewed(project); });
  handle('plugin-remove', async (project: string, name: string) => { await removePlugin(askPlugin, mayChange(project), name); return renewed(project); });
  registerSpikes(handle, n);
  return { renewed, freeHere, getProgram };
}
