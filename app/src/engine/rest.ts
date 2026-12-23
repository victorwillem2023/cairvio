/** After this long without anything happening, what still runs for a session goes to sleep. */
const IDLE = 10 * 60_000;
/** So many agents may wait awake for the next words. With more, those that waited longest go first. */
const AWAKE = 3;
/** One that only just finished stays: the next words often come right away. */
const JUST = 60_000;

export interface Idle { id: string; /** When something last happened in it. */ since: number }

/** Which of the agents that have nothing to do go to sleep now. */
export function toRest(idle: Idle[], now: number): string[] {
  const newest = [...idle].sort((a, b) => b.since - a.since);
  return newest.filter((s, i) => now - s.since >= (i < AWAKE ? IDLE : JUST)).map((s) => s.id);
}

/**
 * A command that only runs the project's app, and that Cairvio can run again just so. `at`: the folder it goes to first. Anything around it,
 * such as a setting or a second command, would be lost, so that counts as other work.
 */
export function serves(command: string): { at?: string } | null {
  const m = /^\s*(?:cd\s+(?:"([^"]+)"|'([^']+)'|([^\s"'&;|]+))\s*(?:&&|;)\s*)?npm run dev\s*$/.exec(command), at = m && (m[1] ?? m[2] ?? m[3]);
  return m && (at ? { at } : {});
}

/** Apps that nobody looks at and no agent works on. */
export class Unwatched {
  private readonly from = new Map<string, number>();
  private readonly asleep = new Set<string>();
  constructor(private readonly patience = IDLE) {}

  /** `runs`: the apps that run now, and whether someone needs each. The ones that go to sleep now. */
  look(runs: { id: string; needed: boolean }[], now: number): string[] {
    for (const id of [...this.from.keys()]) if (!runs.some((r) => r.id === id && !r.needed)) this.from.delete(id);
    const gone: string[] = [];
    for (const { id, needed } of runs) {
      if (needed) continue;
      const from = this.from.get(id) ?? now;
      this.from.set(id, from);
      if (now - from >= this.patience) { this.from.delete(id); this.asleep.add(id); gone.push(id); }
    }
    return gone;
  }
  /** Whether it was put to sleep, asked once: after that it is awake again. */
  wakes(id: string): boolean { return this.asleep.delete(id); }
}
