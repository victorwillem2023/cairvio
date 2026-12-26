import { treeOf } from '../engine/changes';
import { planParts, readPlan, savePlan } from '../engine/journey';
import type { JourneyNow, Plan, Play } from '../shared/journey';
import type { When } from '../shared/rounds';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** What players left for this project. `print`: the state of the game they played. */
export type PlaysOf = (project: string) => readonly (Omit<Play, 'older'> & { print?: string })[];
const isObject = (v: unknown): v is Record<string, never> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The line through a game: what somebody plans, and when players really got somewhere. */
export function handleJourney(handle: Handle, { known, mayChange, plays }: { known: (project: string) => string; mayChange: (project: string) => string; plays: PlaysOf }) {
  handle('map-journey', async (project: string): Promise<JourneyNow> => {
    const all = plays(known(project)), is = all.some((v) => v.print) ? await treeOf(project).then((t) => t.trim(), () => '') : '';
    return { plan: readPlan(project), plays: all.filter((v) => v.places.length).map(({ ms, places, print }) => ({ ms, places, older: Boolean(is && print && print !== is) })) };
  });
  handle('map-plan', (project: string, to: Plan, was: Plan | null) => savePlan(mayChange(project), to, was));
  handle('map-when', (project: string, to: Record<string, When | null>, was: Record<string, When | null>) => planParts(mayChange(project), isObject(to) ? to : {}, isObject(was) ? was : {}));
}
