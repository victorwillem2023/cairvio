import { Programs, type Server } from '../engine/offers-programs';
import { PRACTICE_SERVERS, practiceAbout, practiceLink } from '../engine/practice-offers';
import { listPlugins, toolsOn, type Ask } from '../engine/plugins';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs { ask: Ask; /** Only a project the person opened. */ known: (project: string) => boolean; /** A practice window starts nothing real. */ practice: boolean }

/** What the plugins and programs of a project offer, for the window. The window puts it in the register; here the lines to them are kept. */
export function handleOffers(handle: Handle, { ask, known, practice }: Needs): { stop: () => void } {
  const real = async (project: string) => {
    const [servers, plugins] = await Promise.all([toolsOn(ask, project) as Promise<Server[]>, listPlugins(ask, project)]);
    return { servers, about: (name: string) => plugins.find((p) => p.name === name)?.description ?? '' };
  };
  const programs = practice ? new Programs(async () => ({ servers: PRACTICE_SERVERS, about: practiceAbout }), async () => practiceLink()) : new Programs(real);
  const sure = (project: unknown): string => { if (typeof project !== 'string' || !known(project)) throw Error('That project isn’t open.'); return project; };
  handle('offers-list', (project: string) => programs.list(sure(project)));
  handle('offers-run', (project: string, owner: string, name: string, fields: Record<string, unknown>) => programs.run(sure(project), String(owner), String(name), fields && typeof fields === 'object' ? fields : {}));
  handle('offers-close', (project: string) => programs.close(sure(project)));
  return { stop: () => { void programs.close(); } };
}
