import { placeOf, servicesOf, setPlace, setWork, type Ask } from '../engine/places';
import { practiceProtect, protectApply, protectStatus } from '../engine/protect';
import { asksForPulls, gh } from '../engine/pulls';
import type { ProtectApplyOptions } from '../shared/protect';
import type { WorkWay } from '../shared/pull-types';
import type { CodePlace } from '../shared/types';

type Handle = (name: string, does: (...args: never[]) => unknown) => void;
interface Needs { ask: Ask; /** A folder that is no project. */ data: string; demo: boolean; known: (project: string) => string; mayChange: (project: string) => string; saved: () => void }

/** Where the code goes, where the cards live, how finished work gets on main, and branch protection. */
export function handlePlaces(handle: Handle, { ask, data, demo, known, mayChange, saved }: Needs) {
  const practice = practiceProtect();
  handle('places-services', async () => (await servicesOf(ask, data)).map(({ cards, ...s }) => ({ ...s, ...(cards && !demo ? { cards } : {}) })));
  handle('places', (project: string) => placeOf(ask, known(project)));
  handle('places-pulls', (project: string) => (demo ? false : asksForPulls(gh, known(project))));
  handle('places-save', async (project: string, place: CodePlace, work: WorkWay) => {
    await setPlace(ask, mayChange(project), demo ? { ...place, cards: 'cairvio' } : place);
    const now = await placeOf(ask, project), wants: WorkWay = { by: work.by === 'pr' ? 'pr' : 'main', approval: work.by === 'pr' && work.approval === true };
    // somewhere else than on GitHub or GitLab the place itself took it back already
    if (now.work.by !== wants.by || now.work.approval !== wants.approval) await setWork(ask, project, wants);
    saved();
    return placeOf(ask, project);
  });
  handle('protect-status', (project: string) => {
    known(project);
    return demo ? practice.status() : protectStatus(ask, project);
  });
  handle('protect-apply', (project: string, opts?: ProtectApplyOptions) => {
    const cleanOpts: ProtectApplyOptions | undefined = opts?.localOnly ? { localOnly: true } : undefined;
    return demo ? (known(project), practice.apply(cleanOpts)) : protectApply(ask, mayChange(project), cleanOpts);
  });
}
