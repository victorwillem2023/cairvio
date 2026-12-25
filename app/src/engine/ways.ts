import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import type { Way } from '../shared/types';

/** Other ways to do one point of a plan, so the person can change it while the work goes on. */
export type Ways = (folder: string, plan: string, point: string) => Promise<Way[]>;

/** Said when the person changes a point. Both sides stand in a file: an agent wrote the plan, and maybe the other way too. */
export const CHANGED = 'I want one thing of the plan in another way. Change it in what you build and in the plan, and leave the rest as it is. Tell me first if it undoes a lot of finished work.';

const text = { type: 'string' } as const;
const WAYS = list({ what: text, good: text, bad: text }, ['what', 'good', 'bad']);

export const waysPrompt = (plan: string, point: string) => `A person approved this plan for their app, and now doubts one point of it. Give two other ways to do that point which fit this app and the rest of the plan. The folder you are in holds the code; look there for what it already does.
${DATA}
Only ways that would really work here and that give a different result for the people who use the app. When there is only one, give one.
Write for someone who doesn't read code, without file names, function names or code:
- "what": the other way, in at most 12 words, as a thing to do.
- "good": what gets better with it, in at most 12 words.
- "bad": what it costs, in at most 12 words.

${fence('point', point)}

${fence('plan', plan)}`;

export const ways = (query: OneShot, env?: Record<string, string | undefined>): Ways => async (folder, plan, point) =>
  rows(await readOnce(query, folder, waysPrompt(plan.slice(0, 20_000), point), WAYS, { model: 'sonnet', maxTurns: 30, ...(env ? { env } : {}) }, 4))
    .map((r) => ({ what: words(r.what, 160), good: words(r.good, 160), bad: words(r.bad, 160) })).filter((w) => w.what).slice(0, 3);
