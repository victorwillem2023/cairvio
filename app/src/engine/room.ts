import type { SDKRateLimitInfo } from '@anthropic-ai/claude-agent-sdk';

// Whether the person's Claude plan has room for what nobody asked for just now. Claude says so itself, in the work that runs.

/** From here on a window counts as nearly used up. */
const NEARLY = 0.8, HOUR = 3_600_000;

export class Room {
  /** The windows that are nearly full, with when each opens again. */
  private readonly full = new Map<string, number>();
  /** Claude said something about it since Cairvio opened. */
  knows = false;
  constructor(private readonly now: () => number = Date.now) {}
  heard(r: Pick<SDKRateLimitInfo, 'status' | 'resetsAt' | 'rateLimitType' | 'utilization'>) {
    const which = r.rateLimitType ?? 'any';
    this.knows = true;
    if (r.status === 'allowed' && (r.utilization ?? 0) < NEARLY) { this.full.delete(which); return; }
    const at = r.resetsAt === undefined ? 0 : r.resetsAt < 1e12 ? r.resetsAt * 1000 : r.resetsAt;
    this.full.set(which, at > this.now() ? at : this.now() + HOUR);
  }
  /** Until when it is tight, 0 when it isn't. */
  get until(): number { const last = Math.max(0, ...this.full.values()); return last > this.now() ? last : 0; }
  get tight(): boolean { return [...this.full.values()].some((until) => until > this.now()); }
}
