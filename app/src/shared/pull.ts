import { atPlace } from './pull-place';
import type { Pull } from './pull-types';
import type { SessionView } from './types';

/** The person's words behind the buttons of this step. The stop points take the first as a yes to a commit and a push, and the other two as a yes to a merge. */
export const PULL_IT = 'Done, save it. Push it: open a pull request.';
export const MERGE_IT = 'Merge it: put this pull request on main.';
export const MERGED_THERE = 'Merge it: GitHub has it on main already, so bring it to this computer too.';

/** Where it stands, as the flow says it (FlowStop in flow.ts). */
interface PullStop { tone: 'look' | 'good' | 'busy' | 'open'; say: string; more?: string; button?: { label: string; act: { do: 'fix-pull' } | { do: 'say'; text: string } } }

type Of = Pick<SessionView, 'pull' | 'throughPull' | 'stages' | 'landed' | 'changes'>;
/** Whether this work goes through a pull request. Work that is on main already doesn't. */
export const viaPull = (v: Of): boolean => Boolean(v.pull) || Boolean(v.throughPull && v.landed !== 'main' && !v.stages.includes('push') && (!v.stages.includes('commit') || v.changes?.length));

const and = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const cut = (text: string, most: number) => { const line = text.replace(/\s+/g, ' ').trim(); return line.length > most ? `${line.slice(0, most - 1)}…` : line; };
const checksSay = ({ checks, unchecked }: Pull) => (checks?.of ? (checks.skipped ? 'GitHub skipped the checks' : 'The checks on GitHub passed') : unchecked ? 'No check ran on GitHub yet' : 'GitHub has no checks for this');
const passed = (p: Pull) => `${checksSay(p)}${p.approved?.length ? `, and ${and(p.approved)} approved it` : ''}.`;

export const NOT_SEEN = 'Cairvio can’t see how the pull request stands';
export type PullLine = { tone: 'good' | 'look' | 'busy' | 'open'; say: string; more?: string };
/** What GitHub says about it, a line for each thing. */
export const pullLines = (p: Pull): PullLine[] => linesOf(p).map((l) => ({ ...l, say: atPlace(p.url, l.say) }));
function linesOf(p: Pull): PullLine[] {
  if (p.state === 'new') return [p.lost ? { tone: 'open', say: NOT_SEEN } : { tone: 'busy', say: 'Asking GitHub how it stands' }];
  if (p.state === 'merged') return [{ tone: 'good', say: 'It is on main on GitHub' }];
  if (p.state === 'closed') return [{ tone: 'look', say: 'It was closed on GitHub, and is not on main' }];
  const { checks: c, asks = [], approved = [] } = p, failed = c?.failed ?? [];
  return [
    failed.length ? { tone: 'look', say: failed.length === 1 ? `A check failed on GitHub: ${failed[0]}` : `${failed.length} checks failed on GitHub: ${and(failed.slice(0, 3))}${failed.length > 3 ? ' and more' : ''}` }
      : p.state === 'busy' || (c && c.done < c.of) ? { tone: 'busy', say: c?.of ? `The checks on GitHub run: ${c.done} of ${c.of} done` : 'GitHub is still looking at it' }
      : { tone: c?.of && !c.skipped ? 'good' : 'open', say: checksSay(p) },
    ...(asks.length ? [{ tone: 'look' as const, say: `${and(asks)} ${asks.length === 1 ? 'asks' : 'ask'} for a change` }] : []),
    ...(approved.length ? [{ tone: 'good' as const, say: `${and(approved)} approved it` }] : []),
    ...(p.state === 'waits' ? [{ tone: 'open' as const, say: 'Waits until someone else approves it' }] : []),
    ...(p.state === 'draft' ? [{ tone: 'open' as const, say: 'It is still a draft on GitHub' }] : []),
    ...(p.state === 'behind' ? [{ tone: 'look' as const, say: 'Newer work on main has to come in first' }] : []),
    ...(p.state === 'held' ? [{ tone: 'open' as const, say: p.unchecked ? 'The checks of this project didn’t start there' : c?.skipped ? 'It can go on main after a check passes' : 'GitHub doesn’t let it on main yet' }] : []),
  ];
}

const FIX = { label: 'Let it fix this', act: { do: 'fix-pull' as const } };
/** Only Cairvio's own words change with the place, never what a person wrote. */
function stopOf(p: Pull): PullStop {
  const s = stopAt(p);
  return { ...s, say: atPlace(p.url, s.say), ...(s.more && !s.more.startsWith('“') ? { more: atPlace(p.url, s.more) } : {}) };
}
function stopAt(p: Pull): PullStop {
  const [first] = linesOf(p), quote = p.remarks?.find((r) => r.text && p.asks?.includes(r.by))?.text;
  switch (p.state) {
    case 'new': case 'busy': return { tone: 'busy', say: first!.say, more: 'You can go on with something else.' };
    case 'asks': return { tone: 'look', say: linesOf(p).find((l) => l.say.endsWith('for a change'))!.say, ...(quote ? { more: `“${cut(quote, 140)}”` } : {}), button: FIX };
    case 'failed': return { tone: 'look', say: first!.say, more: 'Your agent can look up why.', button: FIX };
    case 'behind': return { tone: 'look', say: 'Newer work on main has to come in first', more: 'Your agent can bring it in, and checks it again.', button: { label: 'Bring it in', act: { do: 'fix-pull' } } };
    case 'waits': return { tone: 'open', say: 'It waits until someone else approves it', more: `${checksSay(p)}. You can go on with something else.` };
    case 'draft': return { tone: 'open', say: 'It is still a draft on GitHub', more: 'Mark it there as ready for review.' };
    case 'held': if (p.checks?.skipped) return { tone: 'open', say: 'GitHub skipped every check', more: 'It can go on main after one passes. Open the pull request to see why they were skipped.' };
      if (p.unchecked) return { tone: 'open', say: 'The checks of this project didn’t start on GitHub', more: 'It can go on main after they pass. Open the pull request to see why they wait.' };
      return { tone: 'open', say: 'GitHub doesn’t let it on main yet', more: 'A rule of the project there holds it. Open the pull request to see which one.' };
    case 'ready': return { tone: 'good', say: 'Ready to go on main', more: passed(p), button: { label: 'Merge it', act: { do: 'say', text: MERGE_IT } } };
    case 'closed': return { tone: 'open', say: 'The pull request was closed on GitHub', more: 'The work is still on this computer.' };
    case 'merged': return { tone: 'look', say: 'It is merged on GitHub', more: 'This computer doesn’t have that yet.', button: { label: 'Bring it here', act: { do: 'say', text: MERGED_THERE } } };
  }
}

/** The last step: from the yes to main, by way of GitHub. */
export function pullStep(view: Of & Pick<SessionView, 'state' | 'loose' | 'question'>): { state: 'done' | 'busy' | 'stuck' | 'open'; stop: PullStop | null } {
  const { pull: p } = view, working = view.state === 'working';
  // the same command that says it is merged puts it on this computer too
  if (view.landed === 'main') return { state: 'done', stop: { tone: 'good', say: 'It is on main', more: atPlace(view.pull?.url, 'On GitHub and on this computer.') } };
  if (working) return { state: 'busy', stop: null };
  if (view.question && view.question.kind !== 'reply') return { state: 'stuck', stop: { tone: 'look', say: 'It needs an answer from you, below', ...(view.question.title ? { more: view.question.title } : {}) } };
  if (!p) return { state: 'stuck', stop: { tone: 'look', say: 'It has no pull request yet', more: 'It is only kept on this computer.', button: { label: 'Open one', act: { do: 'say', text: PULL_IT } } } };
  // merging now would leave this behind
  if (view.loose && p.state !== 'merged') return { state: 'stuck', stop: { tone: 'look', say: atPlace(p.url, 'What changed since isn’t in the pull request yet'), button: { label: 'Put it in', act: { do: 'say', text: PULL_IT } } } };
  if (p.lost && p.state !== 'merged') return { state: 'open', stop: { tone: 'open', say: atPlace(p.url, NOT_SEEN), more: p.lost } };
  const stop = stopOf(p);
  return { state: stop.tone === 'busy' ? 'busy' : stop.button ? 'stuck' : 'open', stop };
}

/** The few words for the list of sessions. */
export const PULL_NOTE: Record<Pull['state'], string> = { new: 'Pull request open', busy: 'Checks run on GitHub', failed: 'A check failed on GitHub', asks: 'A change is asked for', behind: 'Behind main', waits: 'Waits for a review', draft: 'A draft on GitHub', held: 'Held on GitHub', ready: 'Ready to merge', merged: 'Merged on GitHub', closed: 'Closed on GitHub' };
