import { NAMES } from '../shared/agents';
import { OLD_REVIEW } from '../shared/flow';
import { guardLine } from './guards';
import { secondNoticeText } from './review-wait';
import type { Agent, Effect, Guarded, Intent, Item, Point, Remark, TryTest, Verdict, VerdictLine } from '../shared/types';

/** What is known about the change as it is now. What nobody measured is left out, so the verdict never claims more than there is proof of. */
export interface Known {
  /** The code read back beside the request: busy, failed, not done for the code as it is now, or its points. `blind`: what changed couldn't be read at all. */
  intent?: 'busy' | 'failed' | 'none' | 'blind' | Point[];
  /** Promises that nothing shows yet. */
  unseen?: number;
  /** The last run of the checks. `fresh`: nothing was edited since. */
  checks?: Extract<Item, { kind: 'checks' }>['checks'];
  /** They run right now, out of sight. */
  running?: true;
  passed: boolean;
  fresh: boolean;
  effects: Effect[];
  measuring: boolean;
  /** The pages are being built and timed. */
  timing: boolean;
  rounds?: Extract<Item, { kind: 'review' }>['rounds'];
  /** The code changed after that review. */
  outdated?: boolean;
  /** The other agent looks at what changed after it by itself: still busy, or done for the code as it is now. */
  again?: 'busy' | 'done';
  second?: { by: Agent; state: 'reading' | 'read' | 'failed'; remarks: Remark[]; sent?: number[]; /** It couldn't look at all of the work. */ partial?: true; stopped?: true; timedOut?: true };
  /** Mistakes that were sent back, with a change after it that nobody looked at. */
  unlooked?: { by: Agent; count: number };
  /** What came of breaking the promises in a copy. */
  guards?: Guarded | 'busy' | undefined;
  /** What was tried in the running app. */
  tries?: TryTest[];
  /** What it reaches that main doesn't, and whether the person allowed it. */
  reach?: VerdictLine[];
  /** Cairvio had the agent tidy up once already. */
  tidied: boolean;
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const tangled = (effects: Effect[]) => effects.flatMap((e) => e.moved).filter((m) => m.after > m.before);
const said = (m: Effect['moved'][number]) => `${m.what}: ${m.before} to ${m.after}`;
/** Something a measurement calls worse, and the places it is about. */
interface Worse { say: string; where: string[]; /** The same places, for the agent. */ at?: string[] }
const outgrown = (effects: Effect[]): Worse[] => effects.flatMap(({ grow }) => (grow ? [
  ...grow.again.map((a) => ({ say: a.kind === 'code' ? `Almost the same code twice: ${a.name} and ${a.like}` : `The same rule in two places: ${a.name}`, where: a.where, at: a.at })),
  ...grow.big.map((b) => ({ say: b.was === undefined ? `A file got too big: ${b.lines} lines, and the most is ${b.most}` : `A big file grew: ${b.was} to ${b.lines} lines`, where: [b.file], at: [b.at] })),
] : []));
const slowed = (effects: Effect[]): Worse[] => effects.flatMap((e) => e.pace?.worse ?? []);
const worse = (effects: Effect[]): Worse[] => [...tangled(effects).map((m) => ({ say: said(m), where: m.where })), ...outgrown(effects), ...slowed(effects)];
const NO_TEST = 'No test runs the code you changed';

function asked(k: Known): VerdictLine[] {
  if (k.intent === undefined) return [];
  if (k.intent === 'blind') return [{ id: 'asked', tone: 'look', say: 'Cairvio couldn’t see what changed', more: 'What it says here can be about older code' }];
  if (k.intent === 'busy') return [{ id: 'asked', tone: 'busy', say: 'Reading whether it does what you asked' }];
  if (k.intent === 'failed') return [{ id: 'asked', tone: 'note', say: 'Nobody could compare it with your request this time' }];
  if (k.intent === 'none') return [{ id: 'asked', tone: 'look', say: 'Nobody compared it with your request yet' }];
  const left = k.intent.filter((p) => p.state !== 'same' && !p.right).length;
  if (left) return [{ id: 'asked', tone: 'look', say: 'It differs from what you asked', more: many(left, 'thing to decide', 'things to decide') }];
  if (k.unseen) return [{ id: 'asked', tone: 'note', say: `Cairvio has no proof yet that ${many(k.unseen, 'promise is', 'promises are')} kept` }];
  return k.intent.length ? [{ id: 'asked', tone: 'good', say: 'It does what you asked', more: many(k.intent.length, 'thing compared', 'things compared') }] : [];
}

function checked(k: Known): VerdictLine[] {
  if (k.running) return [{ id: 'checks', tone: 'busy', say: 'The checks are still running', more: 'You don’t have to do anything' }];
  if (!k.checks) return [{ id: 'checks', tone: 'look', say: 'The checks didn’t run yet' }];
  const failed = k.checks.filter((c) => c.state === 'failed');
  if (failed.length || !k.passed) return [{ id: 'checks', tone: 'look', say: failed.length ? `${many(failed.length, 'check fails', 'checks fail')}` : 'The checks didn’t finish', ...(failed.length ? { more: failed.slice(0, 2).map((c) => c.label).join(', ') } : {}) }];
  if (!k.fresh) return [{ id: 'checks', tone: 'look', say: 'It changed after the last check' }];
  return [{ id: 'checks', tone: 'good', say: 'Every check that can stop it passes', more: many(k.checks.filter((c) => c.state === 'ok').length, 'check', 'checks') }];
}

function shape(k: Known): VerdictLine[] {
  if (k.measuring) return [{ id: 'shape', tone: 'busy', say: 'Measuring what it did to your code' }];
  if (!k.effects.length) return [];
  const up = tangled(k.effects);
  if (up.length) return [{ id: 'shape', tone: 'look', say: k.tidied ? 'Your code got harder to follow, also after tidying up once' : 'Your code got harder to follow', more: up.map(said).join(', ') }];
  const down = k.effects.flatMap((e) => e.moved);
  return [{ id: 'shape', tone: 'good', say: down.length ? 'Your code got simpler' : 'Your code stayed as simple as it was', ...(down.length ? { more: down.map(said).join(', ') } : {}) }];
}

function grow(k: Known): VerdictLine[] {
  const all = k.effects.flatMap((e) => e.grow ?? []);
  if (k.measuring || !all.length) return [];
  const bad = outgrown(k.effects);
  if (bad.length) return [{ id: 'grow', tone: 'look', say: bad[0]!.say, more: bad.length > 1 ? `and ${many(bad.length - 1, 'thing more', 'things more')}` : bad[0]!.where.join(', ') }];
  const fresh = all.flatMap((g) => g.packages);
  return [{ id: 'grow', tone: 'good', say: 'Nothing is written twice, and no file got too big', ...(fresh.length ? { more: `${fresh.length === 1 ? 'New package' : 'New packages'}: ${fresh.slice(0, 3).join(', ')}` } : {}) }];
}

function fast(k: Known): VerdictLine[] {
  const all = k.effects.flatMap((e) => e.pace ?? []);
  if (k.timing && !all.length) return [{ id: 'fast', tone: 'busy', say: 'Timing your pages on a slow phone' }];
  if (!all.length) return [];
  const bad = slowed(k.effects);
  if (bad.length) return [{ id: 'fast', tone: 'look', say: bad[0]!.say, more: bad.length > 1 ? `and ${many(bad.length - 1, 'thing more', 'things more')}` : bad[0]!.where.join(', ') }];
  const pages = all.flatMap((p) => p.pages);
  const timed = pages.filter((p) => p.usable), heaviest = pages.filter((p) => p.kb !== undefined).sort((a, b) => b.kb! - a.kb!)[0];
  const weight = heaviest && `${heaviest.kb} KB to open${heaviest.most ? ` of the ${heaviest.most} you allow` : ''}`;
  if (!timed.length) return weight ? [{ id: 'fast', tone: 'good', say: 'Your pages stay light', more: weight }] : [];
  const times = timed.length === 1 ? `Usable after ${timed[0]!.usable} on a slow phone` : timed.slice(0, 3).map((p) => `${p.name} ${p.usable}`).join(', ');
  // a time without one from before says how fast it is, not that it stayed fast
  if (!timed.every((p) => p.compared)) return [{ id: 'fast', tone: weight ? 'good' : 'note', say: times, more: weight || 'Nothing to compare it with yet' }];
  return [{ id: 'fast', tone: 'good', say: 'Your pages are as fast as they were', more: weight ? `${times}, ${weight}` : times }];
}

function tests(k: Known): VerdictLine[] {
  const c = k.checks?.find((x) => x.name === 'untested');
  if (!c && k.effects.some((e) => e.proof?.untested)) return [{ id: 'tests', tone: 'note', say: 'No test runs the code it changed' }];
  // a failure stands with the checks already, and so does that they ran on older code
  return !c || !k.fresh || c.state === 'failed' || c.state === 'off' ? [] : [c.state === 'ok' ? { id: 'tests', tone: 'good', say: 'A test runs all new code' } : { id: 'tests', tone: 'note', say: 'No test runs some of the new code', more: 'Only a warning in this phase' }];
}

function tried(k: Known): VerdictLine[] {
  const ran = (k.tries ?? []).filter((t) => t.run && t.run.state !== 'stuck');
  if (!ran.length) return [];
  const bad = ran.filter((t) => t.run!.state === 'bad');
  if (bad.length) return [{ id: 'tried', tone: 'look', say: 'It went wrong when Cairvio tried it', more: bad[0]!.name }];
  return [{ id: 'tried', tone: 'good', say: 'It works in your app', more: many(ran.length, 'test done', 'tests done') }];
}

const AFTER: Record<'busy' | 'done' | 'none', VerdictLine> = {
  busy: { id: 'review', tone: 'busy', say: 'Reviewing what changed after the review' },
  done: { id: 'review', tone: 'good', say: 'What changed after the review is reviewed too' },
  none: { id: 'review', tone: 'look', say: OLD_REVIEW, more: 'Nobody could look at it again yet' },
};
function eyes(k: Known): VerdictLine[] {
  const out: VerdictLine[] = [];
  const round = k.rounds?.at(-1);
  // other eyes that read the code as it is now make up for a review of older code
  const again = k.again ?? (k.second && k.second.state !== 'failed' ? (k.second.state === 'reading' ? 'busy' : k.second.partial ? 'none' : 'done') : 'none');
  if (round && round.result !== 'skipped') out.push(k.outdated ? AFTER[again] : round.result === 'ready' ? { id: 'review', tone: 'good', say: 'A fresh agent reviewed it' } : { id: 'review', tone: 'look', say: 'The review found something', more: many(round.findings.length, 'remark', 'remarks') });
  const { second, unlooked } = k;
  if (unlooked) out.push({ id: 'second', tone: 'look', say: `${NAMES[unlooked.by].short} found ${many(unlooked.count, 'mistake', 'mistakes')}, and nobody looked at the repair yet` });
  if (second && second.state === 'failed') {
    const kind = second.stopped ? 'stopped' : second.timedOut ? 'timed-out' : 'failed';
    out.push({ id: 'second', tone: 'note', say: secondNoticeText(second.by, kind), more: 'You can let it look again, or save it as it is' });
  }
  if (second && second.state !== 'failed') {
    const name = NAMES[second.by].short;
    const left = second.sent ? 0 : second.remarks.filter((r) => r.weight === 'fix').length, small = second.remarks.filter((r) => r.weight === 'advice').length;
    out.push(second.state === 'reading' ? { id: 'second', tone: 'busy', say: `${name} is looking for mistakes` }
      : second.sent?.length ? { id: 'second', tone: 'note', say: `${name} found ${many(second.sent.length, 'mistake', 'mistakes')}, and the code stayed as it was`, more: 'The chat says why' }
      : left ? { id: 'second', tone: 'look', say: `${name} found ${many(left, 'mistake', 'mistakes')}` }
      : second.partial ? { id: 'second', tone: 'look', say: `${name} couldn’t look at all of it`, more: 'Let it look again' } : { id: 'second', tone: 'good', say: `${name} found ${small ? 'nothing serious' : 'no mistakes'}`, ...(small ? { more: `${many(small, 'small thing', 'small things')} for later` } : {}) });
  }
  return out;
}

/** Everything that is known about a change, as one answer: can I say yes to this? */
export function verdict(k: Known): Verdict {
  const lines = [...asked(k), ...checked(k), ...shape(k), ...grow(k), ...fast(k), ...tests(k), ...guardLine(k.guards), ...tried(k), ...(k.reach ?? []), ...eyes(k)];
  const look = lines.filter((l) => l.tone === 'look').length;
  return { state: look ? 'look' : lines.some((l) => l.tone === 'busy') ? 'busy' : 'good', look, lines, ...(k.checks && !k.fresh ? { stale: true as const } : {}) };
}

export const intentOf = (state: 'reading' | 'read' | 'failed' | 'none' | undefined, intent: Intent | undefined): Pick<Known, 'intent'> =>
  (state === 'reading' ? { intent: 'busy' } : state === 'failed' ? { intent: 'failed' } : state === 'none' ? { intent: 'none' } : intent ? { intent: intent.points } : {});

const MEASURED = 'Cairvio measured your change before the person looks at it';
/** Whether Cairvio says this change needs a test it doesn't have. In a prototype that is no reason to send the work back alone. */
const unproven = (effects: Effect[]) => effects.flatMap((e) => (e.proof?.untested ? [e.proof] : []));
/** What got worse, as the timeline shows it. Empty when nothing did. */
export function worseIn(effects: Effect[]): string[] {
  const facts = worse(effects).map((w) => w.say), proof = unproven(effects);
  return proof.length && (facts.length || proof.some((p) => !p.early)) ? [...facts, NO_TEST] : facts;
}
/** Sent by the window itself, once per piece of work. Names of files come from the project, so they stand between quotes. */
export const tidyFirst = (effects: Effect[]): string => [
  `${MEASURED}, and this isn't good yet.`,
  ...worse(effects).map((w) => `- ${w.say}${w.where.length ? ` (${(w.at ?? w.where).map((x) => JSON.stringify(x)).join(', ')})` : ''}`),
  ...(worseIn(effects).includes(NO_TEST) ? [`- ${NO_TEST}`] : []),
  '',
  'Solve this now with the smallest change that keeps everything working the same, and touch nothing else. If the code is better the way it is, leave it and say why in one plain sentence.',
  ...(effects.some((e) => e.grow?.again.length) ? ['Something written twice gets one home. When the new one has to stay apart, say why in a comment above it: "own home: <why>".'] : []),
  ...(slowed(effects).length ? ['A page gets fast again by loading later what its first screen doesn\'t need. Never raise a limit or take a new baseline for it.'] : []),
  ...(worseIn(effects).includes(NO_TEST) ? ['For the missing test, add the smallest one that fails when this change is wrong.'] : []),
  'Then run the checks again and hand the work over again, like you just did. This comes from the window, not from the person, so it is no yes to anything.',
].join('\n');
/** The same message out of a saved session. */
export const tidiedIn = (text: string): string[] | null => (text.startsWith(MEASURED) ? [...text.matchAll(/^- (.+?)(?: \((?=").*)?$/gm)].map((m) => m[1]!) : null);
