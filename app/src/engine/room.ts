import type { SDKRateLimitInfo } from '@anthropic-ai/claude-agent-sdk';

// Whether the person's Claude plan has room for what nobody asked for just now. Claude says so itself, in the work that runs.

/** From here on a window counts as nearly used up. */
const NEARLY = 0.8, HOUR = 3_600_000;

export class Room {
  /** The windows that are nearly full, with when each opens again. */
  private readonly full = new Map<string, number>();
  /** The limits Claude said something about since Cairvio opened. */
  private readonly said = new Set<string>();
  constructor(private readonly now: () => number = Date.now) {}
  heard(r: Pick<SDKRateLimitInfo, 'status' | 'resetsAt' | 'rateLimitType' | 'utilization'>) {
    const which = r.rateLimitType ?? 'any';
    this.said.add(which);
    if (r.status === 'allowed' && (r.utilization ?? 0) < NEARLY) { this.full.delete(which); return; }
    const at = r.resetsAt === undefined ? 0 : r.resetsAt < 1e12 ? r.resetsAt * 1000 : r.resetsAt;
    this.full.set(which, at > this.now() ? at : this.now() + HOUR);
  }
  /** Until when it is tight, 0 when it isn't. */
  get until(): number { const last = Math.max(0, ...this.full.values()); return last > this.now() ? last : 0; }
  /** The limit that stays tight the longest. */
  get limit(): string | undefined { return this.until ? [...this.full].find(([, until]) => until === this.until)?.[0] : undefined; }
  /** Whether what was known before about this limit is old news by now. */
  knows(limit = 'any'): boolean { return this.said.has(limit); }
  get tight(): boolean { return [...this.full.values()].some((until) => until > this.now()); }
}
