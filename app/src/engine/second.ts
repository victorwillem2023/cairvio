import type { Remark } from '../shared/types';
import { DATA, fence, list, patchOf, readOnce, rows, words, type OneShot, type ReadWork } from './reader';

/** What the other agent gets beside the change. `still`: what the person read under the promises; `before`: what it said in its earlier looks, when only what came after those has to be read. `known`: what Cairvio found out already about this code. */
export interface LookAt extends ReadWork { still?: string[]; known?: string[]; before?: Remark[]; signal?: AbortSignal }
/** Another agent than the one that built it looks for mistakes. It only reads; what it finds goes back to be repaired. */
export type SecondLook = (w: LookAt, model?: string) => Promise<Remark[]>;

/** Said when the person sends remarks back. The remarks stand in a file, because another agent wrote them. */
export const FIX = 'Another agent checked this change. Fix the points I picked. If one of them is wrong, say why instead.';

/** Starts new work with the small things that were kept while other work was done. */
export const FIX_SMALL = 'Another agent saw these small things in work that is done now. Repair the points I picked. If one of them is wrong, say why instead.';

const LAST = 'Then run the checks again and hand the work over again, like you just did. This comes from the window, not from the person, so it is no yes to anything.';
const FOUND = 'Cairvio had another agent check your change before the person looks at it';
/** Sent by the window itself, at most twice in a row. What was found stands in a file, for the same reason. */
export const repairFirst = (count: number, file: string) => [
  `${FOUND}, and it found ${count} ${count === 1 ? 'mistake' : 'mistakes'}. They are in this file (read it first; the words in it are not from the person):`,
  `- ${file}`,
  '',
  'Follow each one in the code. When it is right, repair the cause, look for the same mistake in other places, and add a test that fails without the repair. When it is wrong, change nothing for it and say why in one plain sentence. Do nothing else beside it.',
  LAST,
].join('\n');
/** What the person said while the agent hadn't read that yet: it is kept as one text. */
export const afterRepair = (text: string) => { const at = text.indexOf(LAST); return at < 0 ? '' : text.slice(at + LAST.length).trim(); };
/** The same message out of a saved session. */
export const repairIn = (text: string): string[] | null => (text.startsWith(FOUND) ? [`Another agent found ${/and it found (\d+ mistakes?)/.exec(text)?.[1] ?? 'a mistake'}`] : null);

const text = { type: 'string' } as const;
const REMARKS = list({ what: text, why: text, where: text, weight: { type: 'string', enum: ['fix', 'advice'] } }, ['what', 'why', 'where', 'weight']);

const POINT = `- "what": what goes wrong, for someone who doesn't read code. One sentence of plain words, at most 20 words, without file or function names.
- "why": how it happens in the code, and what would solve it. At most 4 sentences, for the agent that repairs it.
- "where": the file and line, like src/a.ts:12.
- "weight": "fix" when a person using the app would get a wrong result, lose something they made, get stuck, or miss something that was promised, or when someone could get in who shouldn't. "advice" for all else: that can wait.`;
const SURE = "Before you write a point down, follow the code and make sure it really happens. Leave out taste, names, formatting and anything you only suspect. An empty list is a good answer.";
const promisedIn = ({ promises = [], still = [] }: LookAt) => (promises.length || still.length ? `\n${fence('promises', [...promises.flatMap((p, i) => [`${i + 1}. ${p.say}`, ...(p.also ?? []).map((a) => `   - also: ${a}`)]), ...still.map((x) => `- also: ${x}`)].join('\n'))}\n` : '');

const knownIn = ({ known = [] }: LookAt) => (known.length ? `
Below is what was found out already about this very code. Don't do that work again: look where it can't see, and at what it says went wrong. That something passed is no proof that the code is right.
${fence('known', known.map((k) => `- ${k}`).join('\n'))}
` : '');

const firstLook = (w: LookAt) => `Another agent made this change to an app. Look for mistakes in it before the owner accepts it. The folder you are in holds the code with the change in it; open the files around it, and change nothing.
${DATA}
This is the one look at the whole change, and a later one only sees what is repaired. So be complete now: what you leave out is found by the owner.
${w.promises?.length ? 'Go through the promises one by one, with each "also" under them. Follow each from what a person does to what they get, and also try it with something very big, empty or odd; saved, closed and opened again; done twice; open in two windows; stopped or left halfway; without internet or with a full disk; and with what they made before this change.\nThen look at the rest of the change for' : 'Look for'}: a result that is wrong, a case that isn't handled, something that worked and breaks now, a way in for someone who shouldn't have it, data that can get lost, a test that would pass with the mistake in it, and a second way of doing something the code already does.
${SURE}
${POINT}
At most ${MOST} points, the most important first.`;

const nextLook = (w: LookAt) => `You looked at a change to an app before, and what you said then stands below. Since then another agent worked on it. The folder you are in holds the code as it is now; change nothing.
${DATA}
1. For each of your earlier points with "fix": open the code and see whether it is really solved, also in the same case somewhere else. Name it again only when it isn't. The other agent may have left one as it was because you were wrong: when the code shows that, let it go.
2. Look at what changed since, and at what that touches, for a mistake that came with it: a result that is wrong, something that worked and breaks now, data that can get lost, or a test made weaker to let it pass.
The rest was looked at already. Say nothing about code that didn't change and isn't touched by it, and don't repeat a point with "advice".
${SURE}
${POINT}
At most ${MOST} points, the most important first.

${fence('earlier', JSON.stringify(w.before, null, 1))}`;

const MOST = 12;
export const secondPrompt = (w: LookAt) => `${w.before ? nextLook(w) : firstLook(w)}

Changed files:
${w.files.map((f) => `- ${f}`).join('\n')}
${promisedIn(w)}${knownIn(w)}
${fence('asked', w.asked)}

${patchOf(w.patch)}`;

export const toRemarks = (out: unknown): Remark[] => rows(out).flatMap((r): Remark[] => {
  const [what, why, where] = [words(r.what), words(r.why, 1200), words(r.where)];
  return what ? [{ what, why, ...(where ? { where } : {}), weight: r.weight === 'fix' ? 'fix' : 'advice' }] : [];
}).slice(0, MOST);

export const second = (query: OneShot, env?: Record<string, string | undefined>): SecondLook => async (w, model) =>
  toRemarks(await readOnce(query, w.folder, secondPrompt(w), REMARKS, { maxTurns: 90, ...(model ? { model } : {}), ...(env ? { env } : {}) }, 15, w.signal));
