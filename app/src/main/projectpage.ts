import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PartFinder } from '../engine/partpages';
import { handleCodeMap } from './code-map';
import { handleCompass } from './compass';
import type { MapHelpers } from '../engine/mapink';
import type { MapInk } from '../shared/mapink';
import { handleDrawn } from './drawn';
import { handleDrawn3d } from './drawn-3d';
import { handleMapInk } from './mapink';
import { handlePaint } from './paint';
import { handlePaintModels } from './paint-models';
import { handlePaintOut } from './paint-out';
import { handlePartMap } from './partmap';
import { handleTeam } from './team';
import { handlePath, type About } from './path';

export { mapHelpers, practiceMapHelpers } from '../engine/mapink';
export { partFinder, practicePartFinder } from '../engine/partpages';

interface Needs {
  handle: Parameters<typeof handlePath>[0];
  /** The folder where Cairvio keeps its own data. */
  data: string; known: (project: string) => string; mayChange: (project: string) => string;
  show: (file: string) => void; /** Opens a file with the person's own program for it. */ open: (file: string) => Promise<string>; think: PartFinder; /** Who answers on the map, and where the window hears of it. */ helpers: MapHelpers; tellInk: (now: { project: string; ink: MapInk }) => void; game: (project: string) => Promise<boolean>;
  /** The project with the repos it is built on. */
  family: Parameters<typeof handleCodeMap>[1];
  /** Writes the three lines about the project when somebody asks. */
  guess: Parameters<typeof handleCompass>[1]['guess'];
  /** What real players left. */
  plays: Parameters<typeof handlePartMap>[1]['plays'];
  /** The idea a project began with. */
  start: (project: string) => About['start']; about: (project: string) => Omit<About, 'start' | 'pages'>;
  plugins: (project: string) => Promise<readonly { state: string; page?: About['pages'][number] | undefined }[]>;
}

/** All that the page of a project asks: its parts, the code they are made of, and what could help now. */
export function handleProjectPage(handle: Needs['handle'], { data, known, mayChange, show, open, think, game, start, about, family, guess, plugins, helpers, tellInk, plays }: Omit<Needs, 'handle'>) {
  const pages = async (project: string) => (await plugins(project)).flatMap((p) => (p.state === 'on' && p.page) || []);
  handle('pages', (project: string) => pages(known(project)));
  handleCodeMap(handle, family);
  handleCompass(handle, { guess, known, mayChange });
  const map = handlePartMap(handle, { family, file: join(data, 'map.json'), written: join(data, 'parts-written.json'), known, mayChange, think, game, plays, start });
  const team = handleTeam(handle, { known, mayChange, idea: helpers.idea, game });
  const drawn = handleDrawn(handle, { file: join(data, 'drawn.json'), known, mayChange, open });
  const drawn3d = handleDrawn3d(handle, { drawn, file: join(data, 'drawn-building.json'), known, mayChange });
  const paint = handlePaint(handle, { file: join(data, 'paint.json'), known });
  handlePaintModels(handle, known);
  const unwrapScript = join(dirname(fileURLToPath(import.meta.url)), '../../beside/unwrap.py').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
  const paintOut = handlePaintOut(handle, { file: join(data, 'paint-out.json'), known, mayChange, script: unwrapScript });
  const ink = handleMapInk(handle, { laid: drawn.laid, team: team.of, file: join(data, 'map-ink.json'), known, kinds: map.kinds, helpers, tell: tellInk });
  const path = handlePath(handle, { file: join(data, 'path.json'), known, show, about: async (project) => ({ ...about(project), pages: await pages(project).catch(() => []), start: start(project) }) });
  return { /** The project is gone from Cairvio. */ forget(project: string) { try { map.forget(project); } finally { try { ink.forget(project); drawn3d.forget(project); drawn.forget(project); paint.forget(project); paintOut.forget(project); team.forget(project); } finally { path.forget(project); } } } };
}
