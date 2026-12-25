import type { Changes, Settled, SessionInfo } from './types';

/**
 * What the person decided about a project, out of the talks where they decided it. Nothing is written down a second time: this is read
 * anew each time, so it can't say something else than the talks do.
 */

/** A yes to a step, such as a commit, is about that moment and says nothing about the product. */
export const MOMENT = /^(?:yes|no|ok(?:ay)?|sure|go(?: ahead| on)?|not (?:now|yet)|later|ja|nee|stop|cancel)\b[^\p{L}]*$/iu;
const STEP = /\b(?:commit|push|merge|publish|deploy|install|approve|review|go ahead|(?:shall|should|can|may) i (?:start|begin|run|build|continue|go on|save))\b/i;
const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
const same = (t: string) => flat(t).toLowerCase().replace(/[?!.:]+$/, '');

type Talk = Pick<SessionInfo, 'id' | 'title' | 'updated' | 'picked' | 'swaps' | 'decided' | 'stages' | 'closed' | 'spike'>;
const wordsOf = (s: Talk): { about: string; chose: string; was?: string; at?: number }[] => [
  ...(s.picked ?? []).flatMap(({ asked, said, at }) => (MOMENT.test(flat(said)) && STEP.test(asked) ? [] : [{ about: asked, chose: said, ...(at ? { at } : {}) }])),
  ...(s.swaps ?? []).map(({ point, to, at }) => ({ about: point, chose: to, ...(at ? { at } : {}) })),
  ...(s.decided ?? []).flatMap((d) => (d.to ? [{ about: d.about, chose: d.to, was: d.chose, ...(d.toAt ? { at: d.toAt } : {}) }] : [])),
];

/** The newest first. Said about the same thing again, only the last one counts, and it tells what it was before. `ok`: leaves out what may not go to another talk. */
export function decisionsOf(sessions: Talk[], ok: (text: string) => boolean = () => true): Settled[] {
  const all = sessions.filter((s) => !s.spike).flatMap((s) => {
    const state: Settled['state'] = s.stages.includes('commit') ? 'made' : s.closed ? 'left' : 'busy';
    return wordsOf(s).map((w, i) => ({ about: flat(w.about), chose: flat(w.chose), ...(w.was ? { was: flat(w.was) } : {}), at: w.at ?? s.updated, session: s.id, talk: flat(s.title), state, i }));
  }).filter((d) => d.about && d.chose && ok(`${d.about}\n${d.chose}`)).sort((a, b) => b.at - a.at || b.i - a.i);
  const kept = new Map<string, Settled>();
  for (const { i: _, ...d } of all) {
    const key = same(d.about), newer = kept.get(key);
    if (!newer) { kept.set(key, d); continue; }
    // work that was closed before it was saved takes nothing back that is in the project
    if (newer.state === 'left' && d.state !== 'left') kept.set(key, d);
    else if (newer.state !== 'left' && d.state !== 'left' && !newer.was && same(d.chose) !== same(newer.chose)) kept.set(key, { ...newer, was: d.chose });
  }
  return [...kept.values()].sort((a, b) => b.at - a.at);
}

/** What a talk changed: the files, as they were when its work was looked at last. */
export const filesOf = (changes: Pick<Changes, 'areas'>[] = []): string[] => [...new Set(changes.flatMap((c) => c.areas.flatMap((a) => a.files.map((f) => f.path))))];
