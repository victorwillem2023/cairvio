import { git } from '../engine/changes';
import { addFree, listPlugins, switchPlugin, type Ask } from '../engine/plugins';
import { keepCopy } from '../engine/toolbox';
import type { AddFirst, FreeTool, MadeHow, MadeWith, Plugin } from '../shared/types';
import { handleBoth, type Handle, type Runs } from './both';

/** What the window says the person picked. Only what Cairvio brings itself can be in it. */
export function madeOf(from: unknown): MadeHow | undefined {
  const m = from as { with?: unknown; add?: unknown } | null | undefined;
  if (m?.with !== 'code' && m?.with !== 'godot') return undefined;
  const add = (Array.isArray(m.add) ? m.add : []).flatMap((a: { name?: unknown; print?: unknown }) => ((a?.name === 'godot' || a?.name === 'blender') && typeof a.print === 'string' ? [{ name: a.name, print: a.print }] : []));
  return { with: m.with, add };
}

/** Adds the plugins they said yes to. What is switched on is exactly what they were shown: one that differs stays off. Gives the names of those that didn't work. */
export async function addFirst(ask: Ask, project: string, all: AddFirst[]): Promise<string[]> {
  const lost: string[] = [];
  for (const { name, print } of all) try {
    keepCopy(name);
    await addFree(ask, project, name);
    if ((await listPlugins(ask, project)).find((p) => p.name === name)?.print !== print) throw Error('It is another one.');
    await switchPlugin(ask, project, name, print, 'here');
  } catch { lost.push(name === 'godot' ? 'Godot' : 'Blender'); }
  return lost;
}

interface With extends Runs {
  other: (id: string, session: string, made: MadeHow) => Promise<string>;
  known: (project: string) => string;
  temp: string;
  /** The free tools, looked up without a project. */
  here: () => Promise<FreeTool[]>;
  get: (at: string, tool: string, need: string) => Promise<boolean>;
  /** What they went on with when it began, for a game that has no file of its engine yet. */
  picked: (project: string) => MadeWith | undefined;
  isForGame: (project: string) => Promise<boolean>;
  plugins: (project: string) => Promise<Plugin[]>;
}
const ENGINES: [string, RegExp][] = [['Godot', /(?:^|\/)project\.godot$/], ['Unity', /(?:^|\/)ProjectSettings\/ProjectVersion\.txt$/], ['Unreal', /\.uproject$/]];

/** What a game is made with: which programs there are, the same once more in the other way, and both beside each other. */
export function handleWays(handle: Handle, w: With) {
  handle('starting-other', (id: string, session: string, made: unknown) => w.other(id, session, madeOf(made) ?? { with: 'code', add: [] }));
  handle('starting-made-with', async (project: string) => {
    const files = (await git(w.known(project), ['ls-files', '--cached', '--others', '--exclude-standard']).catch(() => '')).split('\n');
    const by = ENGINES.find(([, file]) => files.some((f) => file.test(f)))?.[0] ?? (w.picked(project) === 'godot' ? 'Godot' : null) ?? (await w.isForGame(project).catch(() => false) ? 'code' : null);
    return by && { with: by, along: (await w.plugins(project).catch(() => [])).some((p) => p.name === 'blender' && p.state === 'on') ? ['Blender'] : [] };
  });
  handle('starting-tools', async () => (await w.here()).filter((t) => t.name === 'godot' || t.name === 'blender'));
  handle('starting-get', (tool: string, need: string) => w.get(w.temp, String(tool), String(need)));
  return handleBoth(handle, w);
}
