import { join } from 'node:path';
import type { PartFinder } from '../engine/partpages';
import { handleCodeMap } from './code-map';
import { handleCompass } from './compass';
import { handlePartMap } from './partmap';
import { handlePath, type About } from './path';

export { partFinder, practicePartFinder } from '../engine/partpages';

interface Needs {
  handle: Parameters<typeof handlePath>[0];
  /** The folder where Cairvio keeps its own data. */
  data: string; known: (project: string) => string; mayChange: (project: string) => string;
  show: (file: string) => void; think: PartFinder; game: (project: string) => Promise<boolean>;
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
export function handleProjectPage(handle: Needs['handle'], { data, known, mayChange, show, think, game, start, about, family, guess, plugins, plays }: Omit<Needs, 'handle'>) {
  const pages = async (project: string) => (await plugins(project)).flatMap((p) => (p.state === 'on' && p.page) || []);
  handle('pages', (project: string) => pages(known(project)));
  handleCodeMap(handle, family);
  handleCompass(handle, { guess, known, mayChange });
  const map = handlePartMap(handle, { family, file: join(data, 'map.json'), written: join(data, 'parts-written.json'), known, mayChange, think, game, plays, words: (project) => start(project)?.words });
  const path = handlePath(handle, { file: join(data, 'path.json'), known, show, about: async (project) => ({ ...about(project), pages: await pages(project).catch(() => []), start: start(project) }) });
  return { /** The project is gone from Cairvio. */ forget(project: string) { try { map.forget(project); } finally { path.forget(project); } } };
}
