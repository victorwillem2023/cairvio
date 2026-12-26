import { seenAs, type SeenAs } from './seen-as';
import { CHECKS } from './checks';
import { pullStep, viaPull } from './pull';
import { goesOn, keptState, roundState, unshownAfter } from './round';
import { solveTip } from './tips';
import type { Check, Effect, PromiseRow, Question, SessionView, TryTest, VerdictLine } from './types';

export type StepId = 'plan' | 'build' | 'checks' | 'proof' | 'review' | 'yes' | 'pull';
/** `stuck`: it waits for the person; `open`: nothing stands in the way, and it isn't all there either; `later`: not yet its turn. */
export type StepState = 'done' | 'busy' | 'stuck' | 'open' | 'later';
export interface FlowStep { id: StepId; name: string; state: StepState; /** How much of it is there, when that can be counted. */ part?: { done: number; of: number } }
/** What a press on the button does. `answer`: an answer to the question under the talk; `say`: words to the agent. */
export type FlowAct = { do: 'show'; step: StepId; /** What to open there: a promise, a test, or a part of that page by the name of its line. */ row?: string } | { do: 'try'; tests: number[] } | { do: 'stop' } | { do: 'gap'; promise: string } | { do: 'second' } | { do: 'fix-pull' } | { do: 'say'; text: string } | { do: 'answer'; question: string; key: string };
/** The one line under the steps: where it stands still, and what solves that. */
export interface FlowStop { tone: 'look' | 'good' | 'busy' | 'open'; say: string; more?: string; button?: { label: string; act: FlowAct }; /** A quieter one beside it. */ also?: { label: string; act: FlowAct } }
export interface Flow { steps: FlowStep[]; stop: FlowStop | null }

const NAMES: Record<StepId, string> = { plan: 'Plan', build: 'Build', checks: 'Checks', proof: 'Proof', review: 'Review', yes: 'Your yes', pull: 'Pull request' };
type Told = 'checks' | 'proof' | 'review';
/** Where each line of the verdict belongs. */
export const LINES: Record<Told, VerdictLine['id'][]> = {
  checks: ['checks', 'shape', 'grow', 'fast', 'tests', 'reach'],
  proof: ['asked', 'tried', 'guards', 'ran'],
  review: ['review', 'second'],
};
export const linesOf = (view: Pick<SessionView, 'verdict'>, step: Told): VerdictLine[] => view.verdict?.lines.filter((l) => LINES[step].includes(l.id)) ?? [];

/** Said when the code changed after a review, whatever that review said, and nobody could look at the change by itself. */
export const OLD_REVIEW = 'It changed after the review';

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const AGAIN = { checks: 'Run the checks again.', review: 'Have a fresh agent review the code as it is now.' };

/** One of the promises, and not a thing the reader found beside them: those only have a place in one reading. */
export const isPromise = (r: Pick<PromiseRow, 'id'>) => !/^x\d+$/.test(r.id);
export const isProven = (r: PromiseRow) => r.stage === 'proven' || r.stage === 'settled';
/** The tests that nobody did yet. One that couldn't be done isn't among them: it would never end. */
export const untried = (tests: TryTest[], rows: PromiseRow[] = []): number[] =>
  tests.flatMap((t, n) => (t.run || (t.proves?.length && t.proves.every((id) => rows.some((r) => r.id === id && isProven(r)))) ? [] : [n]));

/** The checks as the person needs them: what stops the work, what this change should tidy up, what was there before it, and the rest. */
export function gateOf(view: Pick<SessionView, 'items' | 'verdict'>): { stops: Check[]; warns: Check[]; before: Check[]; fine: Check[]; off: number; /** They ran, and can't read the code of this game. */ unread: Check[]; /** They found nothing wrong, and didn't look at everything. */ part: Check[]; /** They had nothing to do, or couldn't run here. */ skipped: Check[] } {
  const checks = view.items.findLast((it) => it.kind === 'checks')?.checks ?? [], of = (as: SeenAs) => checks.filter((c) => seenAs(c) === as);
  return { stops: of('failed'), warns: of('advice'), before: of('old'), fine: of('ok'), off: of('off').length, unread: of('unread'), part: of('part'), skipped: of('skipped') };
}
/** What a check looks for, in everyday words. */
export const catches = (c: Check): string | undefined => CHECKS[c.name]?.catches;

/** Whether the agent can be asked to solve something now: not while it works, waits for an answer, or after the yes. */
const canAsk = (view: SessionView) => view.state !== 'working' && !view.stages.includes('commit') && (!view.question || view.question.kind === 'reply');
/** Has the agent solve one thing a check only warned about. */
export const solveOf = (view: SessionView, check: Check): FlowAct | null => (canAsk(view) ? { do: 'say', text: solveTip(check) } : null);

/** Has the agent solve what stops it: the answer that stands under the talk already, or else the same in words. */
export function repairOf(view: SessionView): FlowAct | null {
  const q = view.question, { stops } = gateOf(view);
  if (!stops.length || !canAsk(view)) return null;
  const key = q?.choices.find((c) => c.key === 'repair')?.key;
  return key ? { do: 'answer', question: q!.id, key } : { do: 'say', text: `Repair what stops it: ${stops.map((c) => c.label).join(', ')}. Then run the checks again.` };
}

/** Has the agent make the code simpler before the person decides. Names come from the project, so they stand between quotes. */
export function simplerOf(view: SessionView, effects: Effect[]): FlowAct | null {
  const up = effects.flatMap((e) => e.moved).filter((m) => m.after > m.before);
  if (!up.length || !canAsk(view)) return null;
  return { do: 'say', text: ['Make the code of this change simpler first. This got worse:', ...up.map((m) => `- ${m.what}: ${m.before} to ${m.after}${m.where.length ? ` (${m.where.map((w) => JSON.stringify(w)).join(', ')})` : ''}`), 'Keep everything working the same and touch nothing else. Then run the checks again and hand it over again.'].join('\n') };
}

/** Code that got harder to follow stops nothing. So it says what that means, and the person chooses. */
function harderStop(view: SessionView, look: VerdictLine): FlowStop {
  const why = { do: 'show' as const, step: 'checks' as const, row: 'shape' };
  const simpler = simplerOf(view, view.items.flatMap((it) => (it.kind === 'effect' ? [it.effect] : [])));
  return { tone: 'look', say: look.say, more: 'The next change here can take longer and go wrong sooner. It doesn’t stop you.', ...(simpler ? { button: { label: 'Make it simpler', act: simpler }, also: { label: 'Why?', act: why } } : { button: { label: 'Why?', act: why } }) };
}

function checksStop(view: SessionView, look: VerdictLine): FlowStop {
  const said = { tone: 'look' as const, say: look.say, ...(look.more ? { more: look.more } : {}) };
  const { stops } = gateOf(view), repair = repairOf(view);
  if (look.id === 'shape') return harderStop(view, look);
  if (look.id !== 'checks') return { ...said, button: { label: 'Show me', act: { do: 'show', step: 'checks' } } };
  if (!stops.length) return { ...said, button: { label: 'Run the checks', act: { do: 'say', text: AGAIN.checks } } };
  const why = catches(stops[0]!);
  return { tone: 'look', say: stops.length === 1 ? `One check stops it: ${stops[0]!.label}` : `${stops.length} checks stop it: ${stops.slice(0, 2).map((c) => c.label).join(', ')}${stops.length > 2 ? ' and more' : ''}`, ...(stops.length === 1 && why ? { more: `It found this: ${why.charAt(0).toLowerCase()}${why.slice(1)}.` } : {}),
    button: repair ? { label: 'Repair it', act: repair } : { label: 'Show me', act: { do: 'show', step: 'checks' } } };
}

function reviewStop(view: SessionView, look: VerdictLine): FlowStop {
  const said = { tone: 'look' as const, say: look.say, ...(look.more ? { more: look.more } : {}) };
  // a remark is something to read; a review of older code is something to do again
  if (look.say !== OLD_REVIEW) return { ...said, button: { label: 'Show me', act: { do: 'show', step: 'review' } } };
  return { ...said, button: { label: 'Review again', act: view.other ? { do: 'second' } : { do: 'say', text: AGAIN.review } } };
}

function proofStop(view: SessionView, look: VerdictLine | undefined): FlowStop | null {
  const rows = view.promised?.rows ?? [], tests = view.trying?.tests ?? [];
  const row = rows.find((r) => r.stage === 'look');
  if (row) return { tone: 'look', say: row.say, ...(row.says ? { more: row.says } : {}), button: { label: 'Show me', act: { do: 'show', step: 'proof', row: row.id } } };
  return look ? { tone: 'look', say: look.say, ...(look.more ?? look.whys?.[0] ? { more: look.more ?? look.whys![0]! } : {}), button: { label: 'Show me', act: { do: 'show', step: 'proof', row: look.id === 'tried' ? `t${tests.findIndex((t) => t.run?.state === 'bad')}` : look.id } } } : null;
}

const ASKS = 'Answer it below.';
const asking = (q: Question): FlowStop => ({ tone: 'look', say: 'It needs an answer from you, below', ...(q.title ? { more: q.title } : {}) });

const step = (id: StepId, state: StepState, part?: FlowStep['part']): FlowStep => ({ id, name: NAMES[id], state, ...(part ? { part } : {}) });
type Own = Exclude<StepId, 'pull'>;
const OWN: Own[] = ['plan', 'build', 'checks', 'proof', 'review', 'yes'];
const orderOf = (view: SessionView): StepId[] => [...OWN, ...(viaPull(view) ? ['pull' as const] : [])];

/** After the yes. What never happened gets no tick, and what changes after it goes round again. */
function keptFlow(view: SessionView, mine: PromiseRow[]): Flow {
  const { stages, question: q } = view;
  const shown = mine.filter((r) => isProven(r) && !r.saved).length, checks = view.items.findLast((it) => it.kind === 'checks');
  const was: Record<Own, boolean> = { plan: true, build: true, yes: true, checks: checks?.kind === 'checks' && !checks.checks.some((c) => c.state === 'failed'), proof: mine.length ? shown === mine.length : Boolean(view.wasShown),
    review: view.items.some((it) => (it.kind === 'review' && it.rounds.at(-1)?.result !== 'skipped') || (it.kind === 'second' && it.state === 'read')) };
  const asks = q && q.kind !== 'reply' ? q : null, missing = unshownAfter(view, { shown, of: mine.length, was: was.proof });
  const steps = OWN.map((id) => step(id, keptState(view, id, was[id], Boolean(asks)), id === 'proof' && mine.length && !view.since ? { done: shown, of: mine.length } : undefined));
  const last = viaPull(view) ? pullStep(view) : null;
  // a new round goes through the other steps first
  if (last) return { steps: [...steps, step('pull', view.round?.at && (goesOn(view) || asks) ? 'later' : last.state)], stop: last.stop };
  const yes = q?.choices.find((c) => c.key === 'done' || c.key === 'commit-push'), where = stages.includes('push') ? 'It is on GitHub.' : 'It is kept on this computer.';
  const stop: FlowStop | null = asks ? asking(asks) : goesOn(view) ? null
    : view.loose ? { tone: 'look', say: 'It changed again after your yes', more: 'That part isn’t saved yet.', ...(yes ? { button: { label: yes.label, act: { do: 'answer', question: q!.id, key: yes.key } } } : {}) }
    : { tone: 'good', say: 'You said yes to this', more: missing ? `${where} ${missing}` : where, ...(missing ? { button: { label: 'Show me', act: { do: 'show', step: 'proof' } } } : {}) };
  return { steps, stop };
}

/** The way of one piece of work, from the plan to the person's yes. Null when there is no such way: a talk, or an idea that is only tried. */
export function flowOf(view: SessionView): Flow | null {
  const { stages, verdict, promised, question: q, trying } = view;
  if (view.spike || view.first || !(view.card || promised || verdict)) return null;
  const working = view.state === 'working', kept = stages.includes('commit');
  const plan = view.items.findLast((it) => it.kind === 'plan' && it.state !== 'older');
  const waits = plan?.kind === 'plan' && plan.state === 'open', built = stages.includes('build') || stages.includes('check') || Boolean(view.changes?.length);
  const rows = promised?.rows ?? [], gap = rows.find((r) => r.gap);
  const mine = rows.filter((r) => !r.extra), done = mine.filter(isProven).length;
  const count = mine.length ? { done, of: mine.length } : undefined;
  if (kept) return keptFlow(view, mine);
  const order = orderOf(view);

  if (!verdict) {
    const at: StepId = waits || (!built && !stages.includes('plan')) ? 'plan' : 'build';
    // a question in between holds it up as much as a plan that waits
    const held = !working && (waits || Boolean(q));
    const now = held ? 'stuck' : working ? 'busy' : 'open', whole = mine.length > 0 && done === mine.length;
    const steps = order.map((id) => step(id, at === 'plan' ? (id === 'plan' ? now : 'later') : id === 'pull' ? 'later' : roundState(view, id, { now, whole }), id === 'proof' ? count : undefined));
    const stop: FlowStop | null = working ? null
      : gap ? { tone: 'look', say: `You also asked: ${gap.say}`, more: 'The plan doesn’t have it yet.', button: { label: 'Put it in', act: { do: 'gap', promise: gap.id } } }
      : waits ? { tone: 'look', say: 'The plan waits for your yes', more: ASKS }
      : q ? asking(q) : null;
    return { steps, stop };
  }

  const tests = trying?.tests ?? [], left = untried(tests, rows);
  const lines = { checks: linesOf(view, 'checks'), proof: linesOf(view, 'proof'), review: linesOf(view, 'review') };
  const looks = { checks: lines.checks.find((l) => l.tone === 'look'), proof: lines.proof.find((l) => l.tone === 'look'), review: lines.review.find((l) => l.tone === 'look') };
  const stops = { checks: looks.checks ? checksStop(view, looks.checks) : null, proof: proofStop(view, looks.proof), review: looks.review ? reviewStop(view, looks.review) : null };
  const busy = (id: Told) => lines[id].some((l) => l.tone === 'busy') || (id === 'proof' && Boolean(trying?.now || promised?.now));
  // without promises only what was laid beside the request, or tried, can stand for them
  const whole = !left.length && (mine.length ? done === mine.length : lines.proof.some((l) => l.tone === 'good' && (l.id === 'asked' || l.id === 'tried')));
  const state = (id: Told): StepState => (stops[id] ? 'stuck' : busy(id) ? 'busy' : id === 'proof' ? (whole ? 'done' : 'open') : lines[id].length ? 'done' : 'open');
  const told = (['checks', 'proof', 'review'] as const).map((id) => step(id, state(id), id === 'proof' ? count : undefined));
  const held = told.find((s) => s.state === 'stuck');
  const asks = q && q.kind !== 'reply' ? q : null;
  const yes = q?.kind === 'reply' ? q.choices.find((c) => c.key === 'done' || c.key === 'commit-push') : undefined;
  const unshown = mine.length - done;
  const stop = ((): FlowStop => {
    const going: FlowStop | null = trying?.now ? { tone: 'busy', say: `${trying.now.hidden ? 'Trying it out of sight' : 'Trying it in your app'}: ${tests[trying.now.test]?.name ?? ''}`, button: { label: 'Stop', act: { do: 'stop' } } } : null;
    // what the person watches goes first; a test out of sight never covers up what waits for them
    if (going && !trying?.now?.hidden) return going;
    if (asks) return asking(asks);
    if (held) return stops[held.id as Told]!;
    if (going) return going;
    if (told.some((s) => s.state === 'busy')) { const run = lines.checks.find((l) => l.tone === 'busy'); return { tone: 'busy', say: run?.say ?? 'Still looking at it', more: `${run?.more ? `${run.more}. ` : ''}The button to save it comes after this, so “done” can wait until then.` }; }
    // nothing holds it up, but there is more to see before a yes
    if (left.length) return { tone: 'open', say: `${many(left.length, 'thing has', 'things have')} not been tried in your app yet`, more: 'Cairvio can do that while you watch.', button: { label: tests.length === left.length ? 'Try everything' : 'Try the rest', act: { do: 'try', tests: left } } };
    const more = unshown ? `Cairvio has no proof yet for ${many(unshown, 'promise', 'promises')}, so look at ${unshown === 1 ? 'that one' : 'those'} yourself.` : mine.some((r) => r.stage === 'settled') ? 'Everything it promised was shown, or settled by you.' : 'Everything it promised was shown.';
    // what couldn't be tried and shows no promise holds nothing up, and is said
    const failed = tests.filter((t) => t.run?.state === 'stuck' && !t.proves?.length).length;
    return { tone: whole && !failed ? 'good' : 'open', say: 'Ready for your yes', ...(mine.length ? { more: failed ? `${more} ${many(failed, 'test', 'tests')} couldn’t be done in your app.` : more } : whole ? {} : { more: 'Cairvio has no proof yet that it does what you asked, so look at it yourself.' }), ...(yes ? { button: { label: yes.label, act: { do: 'answer', question: q!.id, key: yes.key } } } : {}) };
  })();
  const ready = !asks && !held && !told.some((s) => s.state === 'busy');
  return { steps: [step('plan', 'done'), step('build', 'done'), ...told, step('yes', ready || (asks && !held) ? 'stuck' : 'later'), ...(viaPull(view) ? [step('pull', 'later')] : [])], stop };
}
