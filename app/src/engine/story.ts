import type { Move, Story } from '../shared/types';
import { DATA, fence, list, patchOf, readOnce, rows, words, type OneShot, type ReadWork } from './reader';

/** What a change does, told as things that go from one part to another, so the window can let it move. */
export type Teller = (w: ReadWork) => Promise<Story>;

const text = { type: 'string' } as const;
const MOVES = list({ side: { type: 'string', enum: ['before', 'now'] }, from: text, to: text, carries: text, many: { type: 'integer' }, say: text }, ['side', 'from', 'to', 'carries', 'many', 'say']);
const PARTS = 5;
const STEPS = 7;

export const storyPrompt = (w: ReadWork) => `Show someone who doesn't read code how this change to an app works. A small animation is made from your answer: a few boxes beside each other, and in each step something goes from one box to another. The folder you are in holds the code with the change in it; follow the code and tell only what really happens.
${DATA}
Pick the one thing a person using the app does that shows the change best, and follow it from start to end. First as it went before the change, then as it goes now. When there was nothing before, give only the steps of now.
- "side": "before" or "now". Steps that stayed the same get exactly the same words on both sides, so the new ones stand out.
- "from" and "to": the boxes. At most ${PARTS} different ones over both sides, 1 to 3 plain words each, like "You", "The route planner" or "The map". The same box always has the same name. When a part does something by itself, both are that part.
- "carries": what goes along, in 1 to 4 words, like "Bruges" or "5 routes".
- "many": how many of it, from 2 to 8, when the number matters; otherwise 0.
- "say": what happens, in at most 14 plain words.
At most 6 steps a side. No file names, function names or code.

Changed files:
${w.files.map((f) => `- ${f}`).join('\n')}

${fence('asked', w.asked)}

${patchOf(w.patch)}`;

/** Leaves out steps to a box too many, and a "before" that is no different from now. */
export function toStory(out: unknown): Story {
  const parts: string[] = [];
  const has = (name: string) => parts.includes(name) || (parts.length < PARTS && Boolean(parts.push(name)));
  const all = rows(out).flatMap((r): (Move & { side: unknown })[] => {
    const [from, to, say] = [words(r.from, 40), words(r.to, 40), words(r.say, 160)];
    if (!from || !to || !say || (r.side !== 'before' && r.side !== 'now') || !has(from) || !has(to)) return [];
    const many = typeof r.many === 'number' && r.many >= 2 ? Math.min(Math.round(r.many), 8) : 0;
    const carries = words(r.carries, 40);
    return [{ side: r.side, from, to, say, ...(carries ? { carries } : {}), ...(many ? { many } : {}) }];
  });
  const of = (side: string) => all.filter((m) => m.side === side).slice(0, STEPS).map(({ side: _side, ...m }) => m);
  const key = (m: Move) => JSON.stringify([m.from, m.to, m.say, m.carries, m.many]);
  const [before, now] = [of('before'), of('now')];
  if (!now.length) throw Error('There was nothing in it to show.');
  const was = new Set(before.map(key)), is = new Set(now.map(key));
  const mark = (l: Move[], other: Set<string>) => l.map((m): Move => (before.length && !other.has(key(m)) ? { ...m, fresh: true } : m));
  const used = new Set([...now, ...before].flatMap((m) => [m.from, m.to]));
  const story = { parts: parts.filter((p) => used.has(p)), before: mark(before, is), now: mark(now, was) };
  return story.now.some((m) => m.fresh) || story.before.some((m) => m.fresh) ? story : { ...story, before: [] };
}

export const teller = (query: OneShot, env?: Record<string, string | undefined>): Teller => async (w) =>
  toStory(await readOnce(query, w.folder, storyPrompt(w), MOVES, { model: 'sonnet', maxTurns: 40, ...(env ? { env } : {}) }));
