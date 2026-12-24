import type { Again, Start } from '../shared/types';
import { buildsOn } from '../shared/again';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';

// On the first day of a project: what the person already has in others that this one could build on. Nothing is copied before they pick it.

/** Something that is kept on the shelf, or was found in another project. `key`: `shelf:` with its name, or `find:` with its id. */
export type Thing = Omit<Again, 'why' | 'use' | 'loose' | 'into' | 'making'>;
/** Which of them the idea plainly needs, the most useful first, with what each would do in it. */
export type Matcher = (idea: string, things: Thing[]) => Promise<{ key: string; why: string }[]>;

export const MOST_AGAIN = 4;
const MOST_THINGS = 80;
const text = { type: 'string' } as const;
const FITS = list({ nr: { type: 'integer' }, why: text }, ['nr', 'why']);

export const againPrompt = (idea: string, things: Thing[]) => `Someone starts a new app or game and doesn't read code. Below is what they made before in other projects. Say what of it this new one could be built on.
${DATA}
Pick one only when the new project plainly needs what it does, so that it would otherwise be built a second time. A word that happens to match is no reason, and neither is that it could be nice to have. When in doubt, leave it out. None is a good answer.
A game can need the inside of an app: a card game about routes can use a route planner. Then the look differs, and what it works out is the same.
At most ${MOST_AGAIN}, the one that saves the most work first. Of two that do the same, only the best.

- "nr": its number in the list.
- "why": what it would do in this new project, one sentence of at most 16 plain words, in the language of the idea. No technical words.

${fence('new project', idea)}
${fence('made before', things.map((t, i) => `${i + 1}. ${t.name} | ${t.kind} | from ${t.app} | ${t.does}`).join('\n'))}`;

/** Only what stands in the list, each once. */
export function toMatches(out: unknown, things: Thing[]): { key: string; why: string }[] {
  const seen = new Set<string>();
  return rows(out).flatMap((r) => {
    const t = typeof r.nr === 'number' ? things[r.nr - 1] : undefined, why = words(typeof r.why === 'string' ? r.why.replace(/\s+/g, ' ') : r.why, 160);
    if (!t || !why || seen.has(t.key)) return [];
    seen.add(t.key);
    return [{ key: t.key, why }];
  }).slice(0, MOST_AGAIN);
}
export const matcher = (query: OneShot, folder: string, env?: Record<string, string | undefined>): Matcher => async (idea, all) => {
  const things = all.slice(0, MOST_THINGS);
  return toMatches(await readOnce(query, folder, againPrompt(idea, things), FITS, { model: 'sonnet', maxTurns: 4, ...(env ? { env } : {}) }, 2), things);
};

const cell = (t: string) => t.replace(/\s+/g, ' ').replaceAll('|', '/').trim();
/** For the page about the product, which every plan starts from. What a part says about itself stays out: it can be a stranger's. */
export function againPart(s: Start): string {
  const all = buildsOn(s);
  return all.length ? `
## What it builds on
The owner made these before and picked them for this project. A plan that needs one brings it in, and doesn't build it again.
${all.map((a) => `- **${cell(a.name)}**, from ${cell(a.app)}. ${cell(a.why)}${a.key.startsWith('shelf:') ? ` Bring it in with \`cairvio parts take ${a.key.slice(6)}\`.` : a.loose ? ' A loose copy of it is made first: `cairvio parts` says when it is there. Until then, ask for it by this name.' : ' It still stands in that project; ask for it by this name.'}`).join('\n')}
` : '';
}

/**
 * What their other projects have for a first version. Nobody is asked, so only what is plainly theirs and can be used as it is comes along:
 * nothing with a licence of someone else, and nothing that hangs on much of its own project. When it takes long, the version starts without it.
 */
export async function ownFits(fits: ((idea: string) => Promise<Again[]>) | undefined, idea: string): Promise<Again[]> {
  if (!fits) return [];
  let late: ReturnType<typeof setTimeout> | undefined;
  const found = await Promise.race([fits(idea).catch(() => []), new Promise<Again[]>((r) => { late = setTimeout(() => r([]), 45_000); })]).finally(() => clearTimeout(late));
  return found.filter((a) => !a.licence && !a.loose).map((a) => ({ ...a, use: true }));
}
