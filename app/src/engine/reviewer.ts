import type { Agent, Reviewer, Who } from '../shared/types';
import type { OneShot } from './reader';

/** These can look at a change by themselves, without a session. */
const EYES: Agent[] = ['claude', 'codex'];
const KNOWN = 120_000;
/** A plan that is used up without a word about when it opens again. */
const HOUR = 3600_000;

interface Ways {
  /** Who the person chose to review in this project. */
  picked: (project: string) => Promise<Who | undefined>;
  here: () => Agent[];
  /** When the plan of Codex opens again, if it is used up now. It says so without costing anything. */
  codexFull: () => Promise<number | null>;
  /** What it knows changed. */
  changed: () => void;
  now?: () => number;
}

/** Decides who looks at a change that another one built: the reviewer the person picked, and otherwise the agent that didn't build it. */
export class Reviewers {
  private choice = new Map<string, { at: number; who?: Who | undefined }>();
  private busy = new Set<string>();
  private full = new Map<Agent, number>();
  constructor(private ways: Ways) {}
  private get now() { return (this.ways.now ?? Date.now)(); }

  /** Null as long as the choice wasn't read. */
  of(project: string, built: Agent): Reviewer | null {
    const known = this.choice.get(project);
    if (!known || this.now - known.at > KNOWN) void this.read(project);
    if (!known) return null;
    const here = EYES.filter((a) => this.ways.here().includes(a));
    const { who } = known, agent = here.find((a) => a === who?.agent);
    const first: Reviewer | undefined = who && agent ? { agent, model: who.model, ...(who.id ? { id: who.id } : {}) } : here.filter((a) => a !== built).map((a) => ({ agent: a }))[0];
    if (!first) return null;
    const until = this.fullUntil(first.agent);
    const spare = until ? here.find((a) => a !== first.agent && !this.fullUntil(a)) : undefined;
    return until ? { ...(spare ? { agent: spare } : first), full: { agent: first.agent, until } } : first;
  }

  /** Whether a second reviewer is available (not full) or still loading from settings for this project. */
  mayLook(project: string, built: Agent): boolean {
    const known = this.choice.get(project);
    if (!known) { void this.read(project); return EYES.some((a) => this.ways.here().includes(a)); }
    const by = this.of(project, built);
    return Boolean(by && !by.full);
  }

  /** The person picked another one, so it is read again. */
  forget() { this.choice.clear(); this.busy.clear(); this.round++; this.ways.changed(); }
  private round = 0;

  /** The plan of this agent is used up. */
  spent(agent: Agent, until?: number) { this.full.set(agent, until && until > this.now ? until : this.now + HOUR); this.ways.changed(); }
  private fullUntil(agent: Agent) { const at = this.full.get(agent); return at && at > this.now ? at : undefined; }

  /** Notes when an agent that is asked one thing says that its plan is used up. */
  watched(agent: Agent, ask: OneShot): OneShot {
    const spent = (until?: number) => this.spent(agent, until);
    return (p) => (async function* () {
      for await (const m of ask(p)) {
        if (m.type === 'rate_limit_event' && m.rate_limit_info.status === 'rejected' && !m.rate_limit_info.isUsingOverage) spent(inMs(m.rate_limit_info.resetsAt));
        yield m;
      }
    })();
  }

  private async read(project: string) {
    if (this.busy.has(project)) return;
    this.busy.add(project);
    const round = this.round;
    const [who, until] = await Promise.all([
      this.ways.picked(project).catch(() => undefined),
      this.ways.here().includes('codex') ? this.ways.codexFull().catch(() => undefined) : undefined,
    ]);
    if (round !== this.round) return; // picked anew meanwhile, and that is read by itself
    this.busy.delete(project);
    if (until) this.full.set('codex', until); else if (until === null) this.full.delete('codex');
    this.choice.set(project, { at: this.now, who: who?.off ? undefined : who });
    this.ways.changed();
  }
}

export const inMs = (at: number | undefined) => (at === undefined ? undefined : at < 1e12 ? at * 1000 : at);
