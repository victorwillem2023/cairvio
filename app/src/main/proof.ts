import { readChanges } from '../engine/changes';
import { keepProof, proofFor, proofOf, type Proof } from '../engine/proof';
import type { SessionInfo, SessionView, TryTest } from '../shared/types';

/** Several things settle at once after a hand-over, and one page is enough for them. */
const SETTLE = 1500;

/** Makes the proof page of every change that is handed over, by itself, and again when more of it is known. */
export class Proofs {
  private readonly made = new Map<string, string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** The last proof that was seen: a quick yes ends the look at the work, and that page is still made. */
  private readonly last = new Map<string, { project: string; proof: Proof }>();
  /** One at a time, so an older page never lands on top of a newer one. */
  private queue: Promise<unknown> = Promise.resolve();

  /** `pictures`: the ones of a test's film, as the window shows them. `now`: the session as it is, or null when it is gone. */
  constructor(private readonly now: (id: string) => SessionView | null, private readonly pictures: (id: string, n: number, test: TryTest) => Promise<string[]>) {}

  seen(v: SessionView) {
    const proof = proofOf(v);
    if (!proof) return;
    this.last.set(v.id, { project: v.project, proof });
    clearTimeout(this.timers.get(v.id));
    this.timers.set(v.id, setTimeout(() => { this.timers.delete(v.id); void this.make(v.id); }, SETTLE));
  }

  private make(id: string) {
    this.queue = this.queue.then(async () => {
      const v = this.now(id), now = v && proofOf(v), seen = this.last.get(id);
      const p = now ?? seen?.proof, project = v?.project ?? seen?.project;
      const key = JSON.stringify(p);
      if (!p || !project || this.made.get(id) === key) return;
      const films = await Promise.all(p.tests.map((t, i) => (t.run ? this.pictures(id, i, t) : [])));
      await keepProof(project, p, films);
      this.made.set(id, key);
      this.last.delete(id);
    }).catch((e: unknown) => console.error('Cairvio could not make the proof page:', e instanceof Error ? e.message : e));
    return this.queue;
  }

  /** The page to open, made first when it is still on its way. */
  async page(id: string, { project, changes = [] }: SessionInfo): Promise<string | null> {
    const timer = this.timers.get(id);
    if (timer) { clearTimeout(timer); this.timers.delete(id); }
    await (timer ? this.make(id) : this.queue);
    for (const c of changes) {
      // after a commit the session looks no more, and its folder can still change
      const now = await readChanges(project, c.topic, []).catch(() => null);
      // once it is on main nothing differs anymore, and the page is still about what it was
      const page = await proofFor(project, now?.areas.length ? now : c);
      if (page) return page;
    }
    return null;
  }
}
