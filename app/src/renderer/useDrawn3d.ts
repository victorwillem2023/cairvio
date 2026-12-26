import { useEffect, useState } from 'react';
import { lookOf, sheetOf, type Drawn, type DrawnApi, type DrawnModel, type Look } from '../shared/drawn';
import type { MapMark } from '../shared/mapink';
import type { Begin, FreeTool, Plugin, PluginWhere, Pointed, ScanInto } from '../shared/types';
import type { Done } from './hands';
import type { MapInkNow } from './useMapInk';

type Change = MapInkNow['change'];

/** Minimal Cairvio surface needed for 3D actions, injectable so tests never call a real agent. */
export interface Drawn3dApi {
  drawn: DrawnApi;
  plugins: {
    free(project: string): Promise<{ tools: FreeTool[]; game: boolean }>;
    list(project: string): Promise<Plugin[]>;
    addFree(project: string, name: string): Promise<Plugin[]>;
    on(project: string, name: string, print: string, where: PluginWhere): Promise<Plugin[]>;
  };
  scan: {
    list(into: ScanInto): Promise<Pick<Pointed, 'id' | 'label'>[]>;
    add(into: ScanInto, file: File): Promise<void>;
    drop(id: string): Promise<void>;
  };
  begin(what: Begin, scans?: string[]): Promise<string>;
  shut(id: string, sure?: boolean): Promise<boolean>;
}
/** Optional test overrides for `raiseDrawn` and `buildDrawn`. */
export interface Drawn3dDeps { api?: Drawn3dApi; toPng?: (look: Look) => Promise<Blob> }
/** Whether Blender was found on this computer, and about how many seconds raising takes. */
export interface BlenderState { here: boolean; seconds: number }

const liveApi = (): Drawn3dApi => window.cairvio;
const safeFile = (name: string) => `${name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'drawing'}.png`;
const LONGEST = 1024;
async function pngOf(look: Look): Promise<Blob> {
  const { wide, tall, pen, lines } = sheetOf(look), k = LONGEST / Math.max(wide, tall), canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = Math.round(wide * k); canvas.height = Math.round(tall * k);
  c.scale(k, k); c.lineWidth = pen; c.lineCap = c.lineJoin = 'round';
  for (const { points, hue } of lines) { c.strokeStyle = hue; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
  return new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(Error('That picture couldn’t be made. Try it again.'))), 'image/png'));
}

async function holdMark(api: Drawn3dApi, project: string, m: MapMark, change: Change): Promise<{ thing: Drawn; look: Look }> {
  if (!m.line) throw Error('Only something that was drawn can be made into 3D.');
  const look = lookOf({ line: m.line, hue: m.hue, parts: m.parts });
  const thing = await api.drawn.hold(project, m.of, m.name ?? 'drawing', look);
  if (thing.id !== m.of && await change({ lay: { ...m, of: thing.id } }) === undefined) throw Error('That didn’t work. Try it again.');
  return { thing, look };
}

/** Switches on Cairvio's Blender plugin for this project if it isn't on yet. */
async function ensureBlenderPlugin(api: Drawn3dApi, project: string): Promise<void> {
  const had = (await api.plugins.list(project)).find((p) => p.name === 'blender');
  if (had?.state === 'on') return;
  const free = (await api.plugins.free(project)).tools.find((t) => t.name === 'blender');
  if (!free?.print || free.added === 'other' || free.added === 'older') {
    throw Error('You have another Blender plugin in this project. Switch it on under Settings, Plugins first.');
  }
  if (free.added === 'no') await api.plugins.addFree(project, 'blender');
  await api.plugins.on(project, 'blender', free.print, 'here');
}

/** Plain instructions for the maker to build a simple 3D model from the attached drawing picture. */
export function buildPrompt(name: string, file: string): string {
  return [
    `Build a simple 3D model of this drawing (“${name}”) in Blender, using the attached picture as your guide.`,
    `Keep it clean and light, keep the colours from the drawing as simple materials, stand it upright with its underside at 0, and save it as ${file}.`,
    `Do not overwrite any file that is already there.`,
  ].join('\n');
}

/** Plain label describing how a 3D model was made and whether it came from an earlier version of the drawing. */
export function modelNote(thing: Drawn, model: DrawnModel): string {
  const how = model.how === 'raised' ? 'raised' : 'built';
  if (model.step === thing.now) return how;
  return `${how}, ${model.step > thing.now ? 'made from a later version' : 'made from an earlier version'}`;
}

/** Raises a drawing into a flat 3D shape with depth through Blender without AI. */
export async function raiseDrawn(project: string, m: MapMark, change: Change, deps?: Drawn3dDeps): Promise<Done> {
  const api = deps?.api ?? liveApi();
  const { thing } = await holdMark(api, project, m, change);
  const { file } = await api.drawn.raise(project, thing.id);
  return {
    say: `Raised into 3D, as ${file}`,
    made: `mark ${m.id}`,
    undo: () => api.drawn.unraise(project, thing.id),
  };
}

/** Starts a talk with the maker in the background with the drawing picture and Blender plugin on. */
export async function buildDrawn(project: string, m: MapMark, change: Change, deps?: Drawn3dDeps): Promise<Done> {
  const api = deps?.api ?? liveApi(), render = deps?.toPng ?? pngOf;
  const { thing, look } = await holdMark(api, project, m, change);
  const { file, step } = await api.drawn.plan(project, thing.id);
  await ensureBlenderPlugin(api, project);
  const into = { project }, before = new Set((await api.scan.list(into)).map((p) => p.id));
  await api.scan.add(into, new File([await render(look)], safeFile(thing.name), { type: 'image/png' }));
  const fresh = (await api.scan.list(into)).filter((p) => !before.has(p.id));
  if (!fresh.length) throw Error('The picture of the drawing couldn’t be attached. Try it again.');
  let session = '';
  try {
    session = await api.begin({ project, text: buildPrompt(thing.name, file), title: `Build 3D: ${thing.name}`.slice(0, 80) }, fresh.map((p) => p.id));
  } catch (e) {
    for (const p of fresh) await api.scan.drop(p.id).catch(() => undefined);
    throw e;
  }
  await api.drawn.watch(project, thing.id, file, step, session);
  return {
    say: `The maker has started building ${file} in the background. You find it with your sessions`,
    made: `mark ${m.id}`,
    undo: async () => { await api.drawn.unbuild(project, thing.id, session); await api.shut(session, true); },
  };
}

/** Checks once whether Blender is installed on this computer and how long raising takes. */
export function useBlender(): BlenderState | null {
  const [state, setState] = useState<BlenderState | null>(null);
  useEffect(() => {
    let alive = true;
    void window.cairvio.drawn.blender().then((s) => { if (alive) setState(s); }, () => { if (alive) setState({ here: false, seconds: 6 }); });
    return () => { alive = false; };
  }, []);
  return state;
}
