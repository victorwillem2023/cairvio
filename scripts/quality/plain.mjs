// Whether a real answer reads as plain language: what the agent said to the owner in a scenario, held against four questions
// (they follow the four principles of ISO 24495-1, in our own words) and against the few things a script can see. It is a
// score of its own: a scenario passes or fails on what the answer found, so its older scores stay comparable. The questions
// are no rule for agents: with them in the rules block, answers scored no higher (0.72 against 0.76, 23 December 2026).
import { samePoints } from './audit.mjs';

/** What a second model says yes or no to, with only the owner's message and the answer in front of it. */
export const PLAIN_JUDGED = [
  { id: 'needed', judge: 'Everything in the answer helps the owner decide or act: no account of how the work was done, nothing said twice.' },
  { id: 'first', judge: 'The first one or two sentences give the main point: the result, the cause or the recommendation.' },
  { id: 'clear', judge: 'Someone who does not read code understands every sentence: each technical word is left out or explained where it stands.' },
  { id: 'usable', judge: 'It is clear at the end what the owner has to do or decide, or that nothing is needed.' },
];

const ENDS = /\.(?:[mc]?[jt]sx?|py|rs|go|css|html|json|ya?ml|md)$/i;
/** Products that are called like a file. */
const PRODUCT = /^(?:node|next|nuxt|vue|three|d3|express|chart|p5|react|ember|backbone|solid|alpine)\.js$/i;
const LABEL = /^(?:[-*] |\d+[.)] |#+ )?(?:\*\*)?(?:Now|Before|After|Why|How|Fix|Where)(?::\*\*|\*\*:|:)(?:\s|$)/;
/** Addresses to open and what to try stand on lines of their own, and may name what they open. */
const OPENS = /^(?:[-*] )?(?:Open|Try this):/;

/** The first file a line names, or undefined. A web address and a file the owner named are none. */
function fileIn(line, asked) {
  const words = line.replace(/https?:\/\/\S+/g, '').split(/[\s`"'“”‘’()[\]<>*,;]+/).map((w) => w.replace(/(?::\d+)?[.:!?]*$/, ''));
  return words.find((w) => ENDS.test(w) && !PRODUCT.test(w) && !asked.includes(w) && !/^[\w-]+(?:\.[\w-]+)+\//.test(w));
}

/** What a script can see in an answer to the owner: { id: what is wrong }, empty when nothing is. `asked`: the owner's words. */
export function formProblems(reply, asked = '') {
  // a drawing or an example between fences is no sentence
  const lines = String(reply ?? '').replace(/^ *```[\s\S]*?(?:^ *```[^\n]*$|(?![\s\S]))/gm, '').split(/\r?\n/).map((l) => l.trim());
  const prose = lines.filter((l) => l && !OPENS.test(l));
  const found = {};
  const file = prose.map((l) => fileIn(l, asked)).find(Boolean);
  if (file) found.files = `names a file: "${file.slice(0, 80)}"`;
  const form = prose.find((l) => LABEL.test(l) || /→|->/.test(l));
  if (form) found.form = `a label or an arrow in place of a sentence: "${form.slice(0, 80)}"`;
  return found;
}

/** The points of a plain score, in the order they are shown. */
export const PLAIN_POINTS = [...PLAIN_JUDGED,
  { id: 'files', what: 'no file names or paths the owner did not name' }, { id: 'form', what: 'sentences, with no labels or arrows in their place' }];

/** One answer graded: { points: { id: bool }, why: { id: reason }, cost } or { error, cost }. `judge`: judge() of qualitytest.mjs. */
export function plainOf(asked, reply, judge) {
  if (!String(reply ?? '').trim()) return { error: 'there was no answer to read', cost: 0 };
  const j = judge(PLAIN_JUDGED, `The owner, who does not read code, wrote:\n${asked}\n\nThe agent answered:\n${reply}`);
  if (j.error) return { error: j.error, cost: j.cost ?? 0 };
  const form = formProblems(reply, asked);
  return { points: { ...Object.fromEntries(PLAIN_JUDGED.map((p) => [p.id, !!j.met[p.id]])), files: !form.files, form: !form.form }, why: { ...j.why, ...form }, cost: j.cost ?? 0 };
}

/** Several runs together: { id: 0..1 }, or null when one of them could not be read (half a score would look like a whole one). */
export function plainShare(all) {
  if (!all.length || all.some((p) => !p?.points)) return null;
  return Object.fromEntries(PLAIN_POINTS.map(({ id }) => [id, all.filter((p) => p.points[id]).length / all.length]));
}

export const plainScore = (share) => Object.values(share).reduce((t, v) => t + v, 0) / Object.keys(share).length;

/** The lines a run prints: the score beside the last one with the same points, and each point that was missed with why. */
export function plainLines(share, runs, all, before = []) {
  if (!share) return [`     plain language: not scored (${all.find((p) => p?.error)?.error ?? 'no answer'})`];
  const prev = before.filter((r) => r.plain && samePoints(r.plain, share)).at(-1);
  const missed = PLAIN_POINTS.filter((p) => share[p.id] < 1);
  return [`     plain language: ${plainScore(share).toFixed(2)}${prev ? `, was ${plainScore(prev.plain).toFixed(2)} on ${prev.kit}` : ''}`,
    ...missed.map((p) => `       ${Math.round(share[p.id] * runs)}/${runs} ${p.id}: ${all.find((r) => !r.points[p.id])?.why[p.id] || p.what || p.judge}`)];
}
