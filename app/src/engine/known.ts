import type { SessionInfo } from '../shared/types';
import type { Timeline } from './timeline';
import type { Work } from './work';

const MOST = 40;

/**
 * What Cairvio found out already about the code as it is now, for the agent that looks at it: what was checked, what the reviewer of the work
 * itself said, and what was tried in the app. Anything about older code is left out: it would say something false.
 */
export function knownOf(info: SessionInfo, t: Timeline, work: Work): string[] {
  const last = (kind: 'checks' | 'review') => t.items.findLast((it) => it.kind === kind);
  const checks = last('checks'), review = last('review'), code = work.changeKey();
  const checked = checks?.kind === 'checks' && work.checkedNow
    ? checks.checks.flatMap((c) => (c.state === 'off' ? [] : [`check "${c.label}": ${c.state === 'ok' ? 'passed' : c.state === 'failed' ? 'failed' : 'passed, with a remark'}${c.note ? ` (${c.note})` : ''}`])) : [];
  const round = review?.kind === 'review' && !work.outdated ? review.rounds.at(-1) : undefined;
  const read = round && round.result !== 'skipped' ? [`an earlier review of this code: ${round.result === 'ready' ? 'approved' : 'not approved'}`, ...round.findings.map((f) => `that review said (${f.action}): ${f.why} (${f.where})`)] : [];
  const tried = code && info.tries?.key === code
    ? info.tries.tests.flatMap(({ name, run }) => (!run || run.state === 'stuck' ? [] : [`tried in the app, "${name}": ${run.state === 'good' ? 'worked' : `went wrong${run.why ? ` (${run.why})` : ''}`}`])) : [];
  return [...tried, ...read, ...checked].slice(0, MOST);
}
