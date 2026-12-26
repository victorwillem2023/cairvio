import { PULL_IT } from '../shared/pull';
import type { Question } from '../shared/types';
import { Part } from './desk';
import { withPull } from './pointed';
import { whyLost } from './pulls';

export const FIX_PULL = 'Solve what GitHub says about the pull request.';

/** The pull request of this session. */
export class Pulls extends Part {
  private seen: string | undefined;
  private reading: Promise<void> | null = null;
  private again = false;

  get through() { return Boolean(this.tools.pulls?.way(this.info.project).through); }

  /** The agent opened one, or put new work in it. */
  opened() {
    const { pull } = this.t;
    if (!pull) return;
    const mark = `${pull.url} ${pull.turn} ${this.t.landed === 'main'}`;
    if (this.seen === mark) return;
    // what a saved talk says is known already
    const old = this.seen === undefined && this.info.pull?.url === pull.url;
    this.seen = mark;
    if (old) return;
    this.info.pull = { ...(this.info.pull?.url === pull.url ? this.info.pull : {}), url: pull.url, state: 'new' };
    void this.look();
  }

  /** Asks GitHub how it stands. True when that is something else than before. */
  async look(): Promise<boolean> {
    const { info } = this, was = info.pull;
    if (!was || !this.tools.pulls) return false;
    // it changed while this asked, so the answer can be about older work
    if (this.reading) { this.again = true; await this.reading; return false; }
    let changed = false;
    this.reading = this.tools.pulls.read(info.project, was.url).then(
      (now) => { if (info.pull?.url !== was.url || this.again) return; changed = now.state !== info.pull.state || Boolean(info.pull.lost); info.pull = now; },
      (e: unknown) => { if (info.pull?.url !== was.url || this.again) return; const lost = whyLost(e instanceof Error ? e.message : String(e), was.url); changed = lost !== info.pull.lost; info.pull = { ...info.pull, lost, read: this.now() }; });
    await this.reading;
    this.reading = null;
    if (this.again) { this.again = false; return this.look(); }
    this.touch();
    return changed;
  }

  /** Sends what GitHub says to the agent. The words in it are other people's, so they go in a file that says so. */
  fix() {
    const { pull } = this.info;
    if (!pull || !this.tools.notes) return;
    this.tell(FIX_PULL, `pull-${this.now()}.json`, {
      pullRequest: pull.url, ...(pull.state === 'behind' ? { behind: 'main has newer work, or work on the same lines: bring main into this session first' } : {}),
      ...(pull.checks?.failed ? { failedChecks: pull.checks.failed.map((name, i) => ({ name, log: pull.checks!.links?.[i] })) } : {}),
      ...(pull.remarks ? { otherPeopleSaid: pull.remarks } : {}),
    }, withPull);
  }

  /** The yes under finished work opens the pull request here, so its button says that. */
  named(q: Question): Question {
    if (q.kind !== 'reply' || !this.through) return q;
    const label = this.info.pull && this.info.pull.state !== 'merged' && this.info.pull.state !== 'closed' ? 'Done, put it in the pull request' : 'Done, open a pull request';
    // the pull request is the push, and pushing alone would leave out what isn't committed yet
    const opens = q.choices.some((c) => c.key === 'done' || c.key === 'commit-push');
    return { ...q, choices: q.choices.filter((c) => !(opens && c.key === 'push')).map((c) => (c.key === 'done' || c.key === 'commit-push' ? { ...c, label } : c)) };
  }
  /** What that button says. */
  yes(key: string): string | null { return (key === 'done' || key === 'commit-push') && this.through ? PULL_IT : null; }
}
