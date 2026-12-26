import { NAMES } from '../shared/agents';
import type { Agent, Question, Remark, SessionInfo, SessionState } from '../shared/types';
import { givesOver } from './actions';

/** How long Cairvio waits for a second reviewer before giving up, so Save it and Needs you never stay hidden forever. */
export const SECOND_TIMEOUT_MS = 15 * 60_000;

/** Why a second review ended without a verdict on the work. */
export type SecondEnd = 'failed' | 'stopped' | 'timed-out';

/** The last second review that stopped or failed for the current code, so Save it can tell the person plainly. */
export interface SecondNotice {
  key: string;
  by: Agent;
  kind: SecondEnd;
}

/** Plain-English line explaining why the second reviewer did not finish. */
export function secondNoticeText(by: Agent, kind: SecondEnd): string {
  const name = NAMES[by].short;
  if (kind === 'stopped') return `${name}’s second look was stopped before it finished`;
  if (kind === 'timed-out') return `${name}’s second look took too long to finish`;
  return `${name} couldn’t finish the second look this time`;
}

/** Adds the plain-English failed or stopped second-review notice to a Save question for the same code. */
export function withSecondNotice(q: Question | null, notice: SecondNotice | null, currentKey: string): Question | null {
  if (!q || !notice || !currentKey || notice.key !== currentKey || q.kind !== 'reply') return q;
  if (!q.choices.some((c) => givesOver(c.key))) return q;
  const text = secondNoticeText(notice.by, notice.kind);
  if (q.title.includes(text)) return q;
  return { ...q, title: q.title ? `${q.title} — ${text}.` : `${text}.` };
}

/** Updates a session's reviewing flag and returns the resting state to apply, or null while working or scheduled. */
export function applyReviewState(
  info: SessionInfo,
  opts: { waiting: boolean; urgent: boolean; needsYou: boolean },
): SessionState | null {
  if (info.state === 'working' || info.wakeAt) {
    delete info.reviewing;
    return null;
  }
  if (opts.urgent) {
    delete info.reviewing;
    return 'needs-you';
  }
  if (opts.waiting) {
    info.reviewing = true;
    return 'quiet';
  }
  delete info.reviewing;
  return opts.needsYou ? 'needs-you' : 'quiet';
}

/** What came back from running the second reviewer across all changed topics with a time limit. */
export interface TimedLook {
  results: PromiseSettledResult<Remark[]>[];
  timedOut: boolean;
}

/** Runs the second reviewer with an abortable time limit so a hanging reviewer cannot hide Save it or Needs you forever. */
export async function raceSecondLook(
  runs: Promise<Remark[]>[],
  stop: AbortController,
  timeoutMs: number,
): Promise<TimedLook> {
  if (!runs.length) return { results: [], timedOut: false };
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const all = Promise.allSettled(runs);
  const ended = new Promise<null>((resolve) => {
    const onAbort = () => resolve(null);
    if (stop.signal.aborted) { resolve(null); return; }
    stop.signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      timedOut = true;
      stop.abort();
      resolve(null);
    }, timeoutMs);
    timer.unref?.();
    void all.finally(() => stop.signal.removeEventListener('abort', onAbort));
  });
  const first = await Promise.race([all, ended]);
  if (timer) clearTimeout(timer);
  if (first !== null) return { results: first, timedOut: false };
  const reason = Error(timedOut ? 'Second reviewer timed out' : 'Second reviewer stopped');
  return { results: runs.map(() => ({ status: 'rejected' as const, reason })), timedOut };
}
