import type { Doing, Item, Step } from '../shared/types';
import { lasted, QUIET } from '../shared/lasted';
import { behindSaid } from './plain-run';

/** Words the person sent while the agent worked, until it has read them. `items`: where they stand on the timeline. */
export interface Waiting { items: string[]; /** As the person wrote them. */ words: string[]; /** As they go to the agent. */ text: string; /** A yes or a command never cuts in on a step. */ calm: boolean }
interface Ways {
  /** Takes a message back from the agent. False when it has it already. */
  back: (id: string) => Promise<boolean>;
  /** Hands words over right now: what runs goes on behind it. */
  now: (w: Waiting) => void;
  /** The agent waits for an answer of the person first. */
  held: () => boolean;
  mark: (items: string[], heard?: Extract<Item, { kind: 'you' }>['heard']) => void;
}

/** So long a message may wait for the end of a step. After that it cuts in. */
export const PATIENCE = 8000;

/** What the person said during the work and the agent didn't read yet, so nobody has to wait behind a long step. */
export class Underway {
  /** This agent says when it reads something. Of another one nothing is known, so nothing is claimed. */
  tells = false;
  private all = new Map<string, Waiting>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private ways: Ways, private patience = PATIENCE) {}

  get size() { return this.all.size; }
  get waiting() { return [...this.all.values()]; }
  get text() { return [...this.all.values()].map((w) => w.text).join('\n\n'); }

  put(id: string, w: Waiting) {
    this.all.set(id, w);
    if (!this.tells) return;
    this.ways.mark(w.items, 'waits');
    this.wait();
  }

  /** The agent says it reads this one now. */
  read(id: string): Waiting | undefined {
    const first = !this.tells, w = this.all.get(id);
    this.tells = true;
    // what was sent before it first said so waits as well
    if (first) for (const [other, x] of this.all) if (other !== id) this.ways.mark(x.items, 'waits');
    if (!w) { this.wait(); return undefined; }
    this.all.delete(id);
    this.ways.mark(w.items, 'read');
    this.wait();
    return w;
  }

  mark(all: Waiting[]) { this.ways.mark(all.flatMap((w) => w.items)); }
  /** These never reach the agent: Stop takes back a yes from before it. */
  markBack(all: Waiting[]) { this.ways.mark(all.flatMap((w) => w.items), 'back'); }

  private wait() {
    // words never overtake a yes or a command that was sent before them: "wait, don't" has to come after it
    if (this.timer || ([...this.all.values()][0]?.calm ?? true)) return;
    this.timer = setTimeout(() => { this.timer = null; void this.hurry(); }, this.patience);
    this.timer.unref?.();
  }

  private async hurry() {
    if (this.ways.held()) { this.wait(); return; }
    const all = [...this.all.values()], first = all.findIndex((w) => w.calm), may = first < 0 ? all : all.slice(0, first);
    const got = await this.take((w) => may.includes(w));
    if (got.length) this.ways.now({ items: got.flatMap((w) => w.items), words: got.flatMap((w) => w.words), text: got.map((w) => w.text).join('\n\n'), calm: false });
  }

  /** Takes back what the agent didn't read. */
  async take(which: (w: Waiting) => boolean = () => true): Promise<Waiting[]> {
    const got: Waiting[] = [];
    for (const [id, w] of [...this.all]) {
      if (!which(w) || !await this.ways.back(id)) continue;
      if (this.all.delete(id)) got.push(w);
    }
    return got;
  }

  /** The agent is gone, and with it what is known about these. */
  clear() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const w of this.all.values()) this.ways.mark(w.items);
    this.all.clear();
    this.tells = false;
  }
}

const HEY = String.raw`^(?:(?:hey|hi|hello|ok|okay|so|and|uh|um)[\s,]+)*`;
const BUSY = new RegExp(`${HEY}(?:(?:(?:are|r) (?:you|u)|you are|you['’]?re) (?:still )?(?:busy|working|running|alive|stuck|there|building)|is it (?:still )?(?:busy|stuck|alive)|(?:still )?(?:busy|working|building))(?: on (?:it|this|that))?(?: (?:now|still))?\\s*\\?[\\s?!]*$`, 'i');
const STATUS = new RegExp(`${HEY}(?:status|are you (?:still )?(?:busy|working)|what(?:['’]s| is) the status|what are you doing(?: (?:right )?now)?)[\\s?!.]*$`, 'i');
/** Asks only whether it still works. Cairvio knows that itself. What can be about the app goes to the agent. */
export const asksIfBusy = (text: string): boolean => { const t = text.trim(); return t.length < 60 && (BUSY.test(t) || STATUS.test(t)); };

const SAYS: Record<Step['kind'], string> = { app: '', read: 'Reading', search: 'Looking for', change: 'Working on', run: '', web: 'On the web:', helper: 'A helper is busy:', other: 'Using' };
/** What a step does now, in plain words. */
export const doingNow = (s: Pick<Step, 'kind' | 'label'>): string => (s.kind === 'run' ? behindSaid(s.label, '') : `${SAYS[s.kind]} ${s.label}`.trim());

/** What Cairvio answers itself when the person asks whether it still works. */
export function busyWords(d: Doing, now: number): string {
  const parts = [`Yes, it is still working. ${d.what ? `Now: ${d.what.replace(/[.\s]+$/, '')}${now - d.since >= 5000 ? `, for ${lasted(now - d.since)}` : ''}.` : 'It is thinking about the next step.'}`];
  for (const h of d.helpers ?? []) parts.push(`${h.name.replace(/[.\s]+$/, '')}: ${h.steps ? `${h.steps} ${h.steps === 1 ? 'step' : 'steps'} so far` : 'just started'}${h.what ? `, now ${h.what[0]!.toLowerCase()}${h.what.slice(1)}` : ''}.`);
  parts.push(now - d.moved >= QUIET ? `Nothing new came in for ${lasted(now - d.moved)}. If you don’t trust it, press Stop: what it made stays.` : `Something last happened ${now - d.moved < 5000 ? 'just now' : `${lasted(now - d.moved)} ago`}.`);
  return parts.join(' ');
}
