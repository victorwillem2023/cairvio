import type { Remark } from '../shared/types';
import { DATA, fence, list, patchOf, readOnce, rows, words, type OneShot, type ReadWork } from './reader';

/** Another agent than the one that built it looks for mistakes. It only reads; what it finds goes back when the person wants that. */
export type SecondLook = (w: ReadWork, model?: string) => Promise<Remark[]>;

/** Said when the person sends remarks back. The remarks stand in a file, because another agent wrote them. */
export const FIX = 'Another agent checked this change. Fix the points I picked. If one of them is wrong, say why instead.';

const text = { type: 'string' } as const;
const REMARKS = list({ what: text, why: text, where: text, weight: { type: 'string', enum: ['fix', 'advice'] } }, ['what', 'why', 'where', 'weight']);

export const secondPrompt = (w: ReadWork) => `Another agent made this change to an app. Look for mistakes in it before the owner accepts it. The folder you are in holds the code with the change in it; open the files around it, and change nothing.
${DATA}
Look for: a result that is wrong, a case that isn't handled, something that worked and breaks now, a way in for someone who shouldn't have it, data that can get lost, a test that would pass with the mistake in it, and a second way of doing something the code already does.
Before you write a point down, follow the code and make sure it really happens. Leave out taste, names, formatting and anything you only suspect. An empty list is a good answer.
- "what": what goes wrong, for someone who doesn't read code. One sentence of plain words, at most 20 words, without file or function names.
- "why": how it happens in the code, and what would solve it. At most 4 sentences, for the agent that repairs it.
- "where": the file and line, like src/a.ts:12.
- "weight": "fix" when it should be solved before this is accepted, "advice" when it can wait.
At most 6 points, the most important first.

Changed files:
${w.files.map((f) => `- ${f}`).join('\n')}

${fence('asked', w.asked)}

${patchOf(w.patch)}`;

export const toRemarks = (out: unknown): Remark[] => rows(out).flatMap((r): Remark[] => {
  const [what, why, where] = [words(r.what), words(r.why, 1200), words(r.where)];
  return what ? [{ what, why, ...(where ? { where } : {}), weight: r.weight === 'fix' ? 'fix' : 'advice' }] : [];
}).slice(0, 6);

export const second = (query: OneShot, env?: Record<string, string | undefined>): SecondLook => async (w, model) =>
  toRemarks(await readOnce(query, w.folder, secondPrompt(w), REMARKS, { maxTurns: 60, ...(model ? { model } : {}), ...(env ? { env } : {}) }, 10));
