import type { WorkWay } from '../shared/pull-types';
import type { CodePlace, PlaceNow, Service } from '../shared/types';
import { blocked } from './settings';
import { lastLine } from './starting';

/** This window's own Cairvio, started without a shell: an address is typed by the person. */
export type Ask = (cwd: string, args: string[]) => Promise<string>;

/** Where a project's code can go, as Cairvio knows it (templates/services). */
export const servicesOf = async (ask: Ask, cwd: string) => JSON.parse(await ask(cwd, ['code', '--services'])) as Service[];
export const placeOf = async (ask: Ask, project: string) => JSON.parse(await ask(project, ['code', '--json'])) as PlaceNow;

/** Says where the code goes and where the cards live, and commits what that changed. Nothing is sent: the first push does that. */
export async function setPlace(ask: Ask, project: string, { address, cards }: CodePlace): Promise<void> {
  const why = await blocked(project);
  if (why) throw Error('The project folder isn’t on its main branch now, so this can’t be saved.');
  const to = String(address ?? '').trim();
  // Cairvio commits it too: whatever fails on the way, it puts everything back itself
  try { await ask(project, ['code', ...(to ? ['--to', to] : ['--here']), '--cards', cards === 'github' ? 'github' : 'cairvio', '--commit']); } catch (e) { throw Error(lastLine(e)); }
}

/** Says how finished work gets on main, and commits that. */
export async function setWork(ask: Ask, project: string, { by, approval }: WorkWay): Promise<void> {
  if (await blocked(project)) throw Error('The project folder isn’t on its main branch now, so this can’t be saved.');
  try { await ask(project, ['code', '--work', ...(by === 'pr' ? ['pull-request', '--approval', approval ? 'yes' : 'no'] : ['main']), '--commit']); } catch (e) { throw Error(lastLine(e)); }
}
