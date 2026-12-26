import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { saidInPrompt } from '../../../payload/workflow/scripts/owner-words.mjs';
import type { CanUseTool, Options, PermissionResult, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Agent, BuildJob, Changes, Choice, Doing, Effort, Example, Item, PlanNote, Plugin, Pointed, Question, Remark, SessionInfo, SessionView, Spike, Story, Trouble, TryRun, TryTest, Wanted, ChatCard } from '../shared/types';
import { isOver } from './finished';
import { Builders } from './builders';
import { NAMES } from '../shared/agents';
import { Agreed, alarmsIn, serves } from './rest';
import { buttonSaid } from '../shared/plain';
import { NO_OTHERS } from '../shared/starting';
import { ACTIONS_HINT, asksPlan, answersTo, askFrom, asksMore, agreed, plainYes, runReplyAction, stripActions } from './ask';
import { offeredFrom } from './own-choices';
import { givesOver, isYes } from './actions';
import { applySaveButton, CHANGED_SINCE_SHOWN, runSaveAnswer, shownKeyOf, shownSaveOf, type ShownSave } from './save-button';
import { confirming } from './confirming';
import { goesAlong } from './along';
import { heldBy, keepPart, keptPart, tooFull, writeNotes } from './onward';
import { TAKEN_BACK, fromBarText, withDuring, withStopped, withBeside, withoutPointed, withHanded, withOnward, withDrawing, withMusts, withPlanFirst, withPointed, isPointed } from './pointed';
import { cameIn } from './legs';
import { afterRepair, FIX, repairIn } from './second';
import { repoAt } from './shut';
import { headOf, isSpike, spikeIn, threwAway } from './spike';
import { openLine } from './live';
import { find, madeOf, together } from './made';
import { inShort, YOU } from '../shared/glance';
import { judging, lookAtIt, lookedIn, type Shown } from './seen';
import { add, applyLine, cut, empty, withChanges, withEffect, withIntent, withSeen, lookingAt, withoutChanges, withSecond, sentBack, isAsked, PASSED, pictureName, youSaid, type Line, type Running, type Timeline } from './timeline';
import { commits, roundNow } from './round';
import { stepFor, UNSURE, WORDS } from './steps';
import { BRIEF_FILE, briefHint } from './brief';
import { DECIDED_FILE, decidedHint } from './decided';
import { HEARD_FILE } from './likes';
import { ownLooks } from './reads';
import { READY_FILE, smallOf } from './atop';
import { hearAfar } from './hearing';
import { stuckOn } from './fails';
import { Deleting } from './deleting';
import { asksFirst } from './owners';
import { behindSaid, heldBack } from './plain-run';
import { asksIfBusy, busyWords, doingNow, Underway, type Waiting } from './midway';
import { CARDS_FILE, cardsHint, ideaHint, isPiece } from './chatcards';
import { BECOMES_FILE } from './becomes';
import { alikeName, isPlain, WANTED_FILE } from './wanted';
import { alsoSaid, ANEW, ASK_TOOL, askOf, DRAW_TOOL, folderOf, HAD, holding, laid, letGo, MOST_NO, nowDraws, nowHave, nowMake, nowOn, patient, toolboxHint, toolServer, WITHOUT, type Asked, type Draws, type Toolbox } from './toolbox';
import type { Desk } from './desk';
import { Handover } from './handover';
import { Heeds, styleKey } from './heeds';
import { Looks } from './looks';
import { AGAIN, endedBy, unreached } from './offline';
import { markOf, Offers, oneLine } from './offers';
import { SHOW } from './figures';
import { Runs } from './runs';
import { Pulls } from './pulling';
import type { AgentQuery, Tools as AllTools } from './tools';
import { Vows } from './vows';
import { heldForYes, Work } from './work';

export type { AgentQuery, Beside } from './tools';
export type Tools = AllTools<Session>;

/** Said by the buttons under a warning. */
const MEND = (checks: string[]) => `${checks.length === 1 ? 'A check fails' : 'Some checks fail'}: ${checks.join(', ')}. Repair that in the code, and run the checks again.`;
const ROOM = 'Make room first: reshape this part before you build the card. Show me the new plan.';
const MY_STYLE = 'Use my style here: take what my style already has, and add nothing new to it.';
const NEW_STYLE = 'These new values belong in my style. Add them to my style file and its page, and use them from there.';

/** The other session is called by the name of its folder: its title can hold anyone's words. */
const WAIT = (topic: string) => `The session "${topic}" changes the same place as this one, and goes first. Leave the files you share alone until its work is on main. Then bring main in and build on top of it. Go on with the rest meanwhile.`;
const MOST_TYPED = 200;
const CAUSE = '/debug Find out first why this keeps failing. Change nothing until you know the cause, and tell me what it is.';
/** Who does what was picked already, so a question about it only holds the person up. */
const CHOSEN = 'The person already chose, in the settings of this window, which agent and model plans, designs, builds and reviews. `cairvio models <skill>` says it. Never ask them which agent or model to use, and never ask them to switch to another one. Use what is set when you can start it yourself: a helper with that model, or the command Cairvio gives for it. When you can’t, do that step yourself and say so in one line. Only a review must be done by someone else: when the reviewer gives no answer, ask the person which of the others Cairvio names does it this once. When nobody could, say that it wasn’t reviewed.';

/** The same, as long as there is no list. */
const UNPICKED = 'The person has no list yet of which model does what. Do each step yourself, and don’t ask them which agent or model to use. As long as nobody was picked, `cairvio review --run` has a fresh copy of the agent that built it do the review, where that agent can. When it did, say that in one line, and that they can pick another one under Agents in the settings of this window. When it says that nobody can review, say that instead.';

/** Said when the person lets the other agent go on. Where the work stands is in a file, because the first agent's words are in it. */
const TAKE = (from: string) => `Go on with this work where ${from} stopped. Check first what is already finished, and repeat none of it.`;

/** Said by the button under a drawing. */
const LIKE_THIS = `Yes, build it like the drawing I picked. It is the design to follow, ${NO_OTHERS}`;

/** The same for a video or music, which is ready as it is. */
const USE_THIS = `Use the one I made in the timeline and picked, where it belongs in this work, with its files as they are, ${NO_OTHERS}`;
const holdsYes = (text: string) => { const said = saidInPrompt(withoutPointed(text)); return Boolean(said.commit || said.push || said.merge); };
/** A yes that says itself what it is for. */
const NAMED = /\b(?:commit|push|ship|land|merge|done|finish)/i;
const LOOSE_YES = 'I typed a short “yes” while the card about a plugin was open. Nothing is switched on or agreed to by that. Ask again what you need my answer for.';
/**
 * A yes in what was never heard has to be given again when the program itself says it once more. The stop points take whatever
 * reaches an agent as typed, so it gets these words in a file.
 */
const oldYes = ({ text, person }: { text: string; person: boolean }) => !person && holdsYes(text);

/** Said when a session picks up again. It holds no approval, so it can never count as the owner's yes. */
export const GO_ON = 'Continue where you stopped. Check first what is already finished, and repeat none of it.';

/** The agents that sign in in a terminal of their own, and get their stop points from a press here. */
const NEWER: Agent[] = ['opencode', 'antigravity', 'pi'];

/** With these the agent wakes itself later, and only while its program runs. */
const ALARMS = new Set(['CronCreate', 'ScheduleWakeup', 'Monitor']);

class Inbox implements AsyncIterable<SDKUserMessage> {
  private waiting: SDKUserMessage[] = [];
  private wake: (() => void) | null = null;
  private closed = false;
  push(m: SDKUserMessage) { this.waiting.push(m); this.wake?.(); }
  close() { this.closed = true; this.wake?.(); }
  async *[Symbol.asyncIterator]() {
    for (;;) {
      const next = this.waiting.shift();
      if (next) yield next;
      else if (this.closed) return;
      else await new Promise<void>((r) => { this.wake = r; });
    }
  }
}

interface Run {
  inbox: Inbox; abort: AbortController; query: ReturnType<AgentQuery> | null;
  /** The folder it was started in. */ at?: string;
  /** When something last came from it or went to it. */ heard: number;
  /** It said something: until then nothing was done with what it was told. */ began?: true;
  /** It is in the middle of something, also when it began that by itself. */ turn: boolean;
  /** What still runs beside the talk and would end with it. */ aside: string[];
  /** Its commands by the step that ran them, and the tasks that only keep an app running, with the folder each went to. A task is in the first list before it says which step began it. */ commands: Map<string, string>; servers: Map<string, string | undefined>;
  /** The tools of this window it was given. */ mine: NonNullable<Options['mcpServers']>;
  /** It only makes a plan. Started again, it wouldn't know that anymore. */ planning: boolean;
}
/** So many answers about steps stay with a session. */
const MOST_ANSWERED = 300;
/** Something else than an app runs beside the talk. */
const behind = (run: Run) => run.aside.some((t) => !run.servers.has(t));
interface Pending { /** The step it is for. */ step?: string;
  tool: string;
  input: Record<string, unknown>;
  suggestions?: Parameters<CanUseTool>[2]['suggestions'];
  settle: (r: PermissionResult) => void;
  question: Question;
  answers: Record<string, string>;
}
interface Ask { question: string; multiSelect?: boolean; options: { label: string; description?: string }[] }

/** The question without the buttons that agree to something the person hasn't seen yet. */
function unanswered(q: Question): Question {
  const open = (all: Choice[]) => all.filter((c) => !isYes(c.key));
  return { ...q, choices: open(q.choices), ...(q.kind === 'reply' && q.each ? { each: q.each.map((e) => ({ ...e, choices: open(e.choices) })) } : {}) } as Question;
}
const line1 = (text: string) => text.trim().split('\n')[0]!.slice(0, 200);
/** "02:00", with the day in front when it is not within the next day. */
export function clock(at: number, now: number): string {
  const time = { hour: '2-digit', minute: '2-digit' } as const;
  return new Date(at).toLocaleString('en-GB', at - now > 20 * 3600_000 ? { weekday: 'long', ...time } : time);
}

/** How often the agent gets a picture of its work before the person speaks again. After that it only stands on the timeline. */
const MOST_LOOKS = 3;
const KEPT_LOOKS = 20;
/** So many words from the middle of the work stay with a session. */
const MOST_MIDWAY = 60;

const wait = (ms: number) => Math.min(ms, 2 ** 31 - 1);
/** Words the stop points take as a yes to just that. */
export const COMMIT_IT = 'Done, save it.', PUSH_IT = 'Push it now.';

export class Session {
  private t: Timeline;
  private run: Run | null = null;
  private readonly agreed = new Agreed();
  private readonly deletes = new Deleting({ cwd: () => this.cwd, apart: () => this.cwd !== this.info.project, id: () => this.nextId(), ask: (q, signal, step) => this.askPerson(q, signal, step) });
  /** The one that was put to sleep and is still putting its things away. */
  private leaving: { run: Run; gone: Promise<void> } | null = null;
  private following: Promise<void> = Promise.resolve();
  private running: Running = new Map();
  private pending: Pending[] = [];
  private closing: Question | null = null;
  private trouble: Trouble | null = null;
  /** Said, but not heard by the agent yet, because it had to ask the person something first. */
  private unheard: { text: string; person: boolean } | null = null;
  /** What the person began this turn with, until the agent says something. */
  private opening = '';
  /** What the person said before a stop that came first: the agent never got it, so it goes along with their next words. */
  private untold: string | null = null;
  /** Stop takes back a yes that came before it. The next words the person types tell the agent and its stop points, and "Go on" never says it as theirs. */
  private takenBack = false;
  private underway = new Underway({
    back: async (id) => { const q = this.run?.query; return await q?.cancelAsyncMessage?.(id).catch(() => false) ?? false; },
    now: (w) => this.hand(w, true),
    held: () => this.pending.length > 0,
    mark: (items, heard) => {
      this.t = { ...this.t, items: this.t.items.map((it) => { if (it.kind !== 'you' || !items.includes(it.id)) return it; const { heard: _was, ...rest } = it; return heard ? { ...rest, heard } : rest; }) };
      this.touch();
    },
  });
  /** What the person sent before they pressed Stop, to say again once it stands still. */
  private afterStop: Waiting[] | null = null;
  /** The last line of the agent's own talk, when something last came in, and when the person last saw that. */
  private lastLine = '';
  private moved = 0; private away = false; // away: its program can't reach the agent now, and keeps trying
  private shownAt = 0;
  /** What goes on behind the talk. */
  private behind = new Map<string, { name: string; steps: number; helper: boolean }>();
  /** Work of a helper. A command there can be the app itself, which runs for as long as it is open. */
  private get helped() { return [...this.behind.values()].filter((b) => b.helper); }
  /** How often they said no to a tool in this talk. */
  private nos = 0;
  /** How often it was closed: what was still reading then starts nothing anymore. */
  private closes = 0;
  /** What is being asked for now, with what the person answers to it. */
  private asking = new Map<string, Promise<string | null>>();
  /** What it was before the open question, and is again after the answer. A helper can ask when the work is handed over already. */
  private under: SessionInfo['state'] = 'working';
  private limitAt: number | undefined;
  private lastSaid = '';
  private failure: Trouble | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private loaded = false;
  private model: string | undefined;
  private account: 'plan' | 'key' | undefined;
  /** The agent asks before each step though the person didn't choose that: it has no auto mode for this account or model. */
  private unfree = false;
  private asked = 0;
  private looking = false;
  /** The changes that couldn't be read the last time. */
  private blind = new Set<string>();
  /** The items that were last searched for things it made. */
  private kept: Item[] | null = null;
  private lookOnce = false;
  /** The agent handed work over in this run of the program, so it may be read back. */
  private handed = false;
  private lookAgain: ReturnType<typeof setTimeout> | null = null;
  /** A step can have changed something since the last picture; the picture that is being taken; and how many the agent got since the person spoke. */
  private stirred = false;
  private glancing: AbortController | null = null;
  private glances = 0;
  private ownShot = 0;
  /** What it handed over before it looked. When it finds nothing wrong, that still stands. */
  private offered = '';
  /** Where the agent put its work to try, in this run of the program: what a saved session says can be another app by now. */
  private handedAt: { url: string; topic: string | undefined } | null = null;
  /** The person said something while the agent worked, so another turn can be on its way already. */
  private more = false;

  /** What is known about the work, and each thing Cairvio does with it. They reach this session only through its desk. */
  private readonly work: Work;
  private readonly vows: Vows;
  private readonly looks: Looks;
  private readonly runs: Runs;
  private readonly heeds: Heeds;
  private readonly offers: Offers;
  private readonly handover: Handover;
  private readonly builders: Builders;
  private readonly pulls: Pulls;

  constructor(readonly info: SessionInfo, private tools: Tools) {
    const desk = this.desk();
    this.work = new Work(desk);
    this.vows = new Vows(desk, this.work);
    this.builders = new Builders(desk, this.work);
    this.looks = new Looks(desk, this.work, this.vows);
    this.runs = new Runs(desk, this.work, this.vows);
    this.heeds = new Heeds(desk, this.work);
    this.offers = new Offers(desk, this.work);
    this.handover = new Handover(desk, this.work, this.vows, this.looks, this.runs, this.heeds, this.offers);
    this.pulls = new Pulls(desk);
    this.t = this.fresh();
    this.triedOut = Boolean(info.spike?.end);
    // The program closed while the agent was busy: that is a stop halfway, not a session that is still working.
    // Its work was handed over already, and only a picture of it was still being taken: that is no stop.
    if (info.glancing) { delete info.glancing; info.state = 'needs-you'; } else if (info.reviewing) { delete info.reviewing; if (info.state === 'quiet') info.state = 'needs-you'; }
    if (info.state === 'working') { this.trouble = { kind: 'stopped' }; info.state = 'needs-you'; }
    if (info.broken) this.trouble ??= { kind: 'stopped' };
    // It goes on as words the program sends: a yes in it has to be given again.
    if (info.unheard) { this.trouble = info.unheard.why; this.unheard = { text: info.unheard.text, person: false }; }
    if (info.wakeAt && info.state === 'waiting' && !info.closed) this.sleepUntil(info.wakeAt);
    // it was stopped, or closed halfway in something else: then only the person has it go on
    else if (info.wakeAt) { delete info.wakeAt; this.trouble ??= { kind: 'stopped' }; info.state = 'needs-you'; }
  }

  /** All that those parts can see and do here. */
  private desk(): Desk {
    const s = this;
    return {
      get t() { return s.t; }, set t(t) { s.t = t; },
      get info() { return s.info; },
      get tools() { return s.tools; },
      get topic() { return s.topic; },
      get model() { return s.model; },
      get spiking() { return s.spiking; },
      get playing() { return s.playing; },
      get question() { return s.question; },
      get closing() { return s.closing; },
      get pending() { return s.pending; },
      get trouble() { return s.trouble; },
      get lastSaid() { return s.lastSaid; },
      get handsOver() { return s.handsOver; },
      get finished() { return s.finished; },
      get delivered() { return s.delivered; },
      get handed() { return s.handed; },
      get stillOn() { return s.stillOn; }, get checking() { return s.checking; },
      get asksOwn() { return s.asksOwn; },
      get looking() { return s.looking; },
      get blind() { return s.blind; },
      get left() { return s.left; },
      get closes() { return s.closes; },
      watch: () => s.tools.watch?.(s),
      touch: () => s.touch(), now: () => s.now(), nextId: () => s.nextId(), becomes: (state) => s.becomes(state), syncReview: () => s.handover.syncReview(),
      say: (text, pointed, button) => s.say(text, pointed, button), send: (text, person) => s.send(text, person), goOn: (model) => s.goOn(model),
    };
  }

  get question(): Question | null {
    return this.pending[0]?.question ?? (this.trouble ? this.troubleQuestion(this.trouble) : this.closing && this.spiking ? (this.info.spike?.note && !this.info.spike.end ? null : this.closing) : this.closing && (this.heeds.difference() ?? this.heeds.clash() ?? this.heeds.place() ?? (this.handover.unread ? unanswered(this.closing) : this.heeds.reached() ?? this.heeds.style() ?? this.pulls.named(this.mending(this.handover.notice(this.closing))))));
  }
  /**
   * Finished work keeps its commit, whatever the talk went on about: the agent's last words can be about something else. Finished is what was handed over before, or what
   * the checks ran on as it is now. The same goes for a push the agent offered. `q`: what the agent asks now, which stays the question.
   */
  private withCommit(q: Question | null, was?: string): Question | null {
    this.ownAsk = q;
    const res = applySaveButton(q, { playing: this.playing, spiking: this.spiking, trouble: Boolean(this.trouble), helped: this.helped.length > 0, wakeAt: this.info.wakeAt, stages: this.t.stages, due: this.info.due, planned: this.work.planned, changes: this.info.changes, halfway: this.work.halfway, checkedWork: this.work.checkedWork, loose: this.t.loose, pull: Boolean(this.info.pull), was, nextId: () => this.nextId() });
    this.added = res.replaced ? '' : res.added; this.replaced = res.replaced ? res.added : '';
    if (res.replaced && this.work.planned) this.info.due = res.q?.kind === 'reply' && res.q.choices.some((c) => c.key === 'push') ? 'push' : 'commit';
    this.saveShown = res.q?.kind === 'reply' && res.q.choices.some((c) => givesOver(c.key)) ? shownSaveOf(res.q.id, this.info.project, this.cwd, this.info.changes, this.t.loose) : null;
    return res.q;
  }
  /** Its checks still run, out of sight of the talk. */
  private get checking() { return Boolean(this.t.afar && !this.t.afar.stale && this.run && behind(this.run)); }
  /** The commit is on offer, by the agent or because it still was. */
  private get stillOn() { return !this.helped.length && this.closing?.kind === 'reply' && this.closing.choices.some((c) => givesOver(c.key)); }
  /** What the agent asked itself, without that button; what was shown for a Save button; and which Save press is checking disk. */
  private ownAsk: Question | null = null; private saveShown: ShownSave | null = null; private saving = '';
  /** What is known about the work comes in after the agent stopped. So its commit can stand there a moment later, and goes when nothing is left to commit or the checks were about older code. */
  private offerLate() {
    this.offerNow();
    // what can be committed now is what a later stop is measured against
    const key = this.work.changeKey();
    if (key && this.stillOn && !this.trouble && this.info.state !== 'working') this.info.whole = key;
  }
  private offerNow() {
    const moved = Boolean(this.saveShown?.fromChanges && this.closing?.id === this.saveShown.id && this.saveShown.key !== shownKeyOf(this.info.changes));
    if (this.closing && (this.closing.id === this.added || this.closing.id === this.replaced || this.closing.id === this.ownAsk?.id || moved) && this.info.state !== 'working') {
      this.closing = this.withCommit(moved && this.ownAsk ? { ...this.ownAsk, id: this.nextId() } : this.ownAsk, moved ? undefined : this.added || this.replaced || this.closing.id);
      this.handover.syncReview();
      return;
    }
    if (this.closing || this.pending.length || this.trouble || this.info.state !== 'quiet') return;
    this.closing = this.withCommit(null);
    if (this.closing) this.handover.syncReview();
  }
  /** Work with a failed check can't be committed, so repairing it comes first. */
  private mending(q: Question): Question {
    if (q.kind !== 'reply' || !this.work.planned || !q.choices.some((c) => givesOver(c.key) || c.key === 'push') || !this.work.failing.length || this.checking) return q;
    return { ...q, choices: [...q.choices.map(({ main: _main, ...c }) => c), { key: 'repair', label: 'Repair it', main: true }] };
  }

  /** Something about it changed from outside. */
  show() { this.touch(); }

  /** What is being written, without the short answer that only judges a picture. */
  private get live() { return lookingAt(this.t) && judging(this.t.live) ? '' : stripActions(this.t.live); }
  view(): SessionView {
    const { spike, parts: _parts, ...info } = this.info, builds = this.builders.shown;
    return {
      ...info, ...(spike && this.spiking ? { spike } : {}), stages: this.t.stages, ...(this.pulls.through ? { throughPull: true as const } : {}), round: roundNow(this.t, this.work), items: this.inWords(), live: this.live, question: this.question,
      ...(this.info.state === 'working' && (this.glancing || lookingAt(this.t)) ? { looks: true } : {}),
      ...((this.info.state === 'working' || this.helped.length) && this.moved ? { doing: this.doing } : {}),
      ...(this.t.app.url || this.t.topics.length ? { app: this.t.app } : {}),
      ...(this.model ? { model: this.model } : {}), ...(builds.length ? { builds } : {}), ...(this.account ? { account: this.account } : {}),
      ...(this.tools.asks?.() ? { asks: 'chosen' as const } : this.unfree ? { asks: 'agent' as const } : {}), ...(this.tools.models ? { models: this.tools.models.list() } : {}), ...(this.free.length ? { hands: this.free } : {}),
      ...(this.handover.wasShown ? { wasShown: true as const } : {}), ...(this.looks.other ? { other: this.looks.other } : {}), ...(this.handover.verdict ? { verdict: this.handover.verdict } : {}), ...(this.runs.tests.length ? { trying: { tests: this.runs.tests, ...(this.runs.tryNow ? { now: this.runs.tryNow } : {}) } } : {}),
      ...(this.vows.promised ? { promised: this.vows.promised } : {}), ...(this.runs.replayed ? { replayed: this.runs.replayed } : {}), // one suggestion at a time, and none takes the place of one the person looks at: scripts are only known a while later
      ...(this.playing ? {} : { ...(this.offers.chatCards.length ? { chatCards: this.offers.chatCards } : {}), ...(this.offers.wanted && !this.offers.showing ? { wanted: this.offers.wanted } : {}), ...(this.offers.handy && !this.offers.showing && (!this.offers.wanted || this.offers.wanted.choice) ? { handy: this.offers.handy } : {}) }),
    };
  }

  private get doing(): Doing {
    const steps = this.t.items.flatMap((it) => (it.kind === 'work' ? it.steps.filter((s) => s.state === 'busy') : []));
    const step = steps.findLast((s) => s.kind !== 'helper') ?? steps.at(-1);
    const helpers = [...steps.filter((s) => s.kind === 'helper' && s !== step || s === step && s.inner).map((s) => ({ name: s.label, steps: s.inner ?? 0, ...(s.doing ? { what: s.doing } : {}) })), ...(this.info.state === 'working' ? [...this.behind.values()] : this.helped).map(({ name, steps }) => ({ name, steps }))];
    return { what: this.away && this.info.state === 'working' && !this.info.halted ? AGAIN : step ? doingNow(step) : '', since: (step && this.running.get(step.id)?.at) || this.moved, moved: this.moved, ...(helpers.length ? { helpers: helpers.slice(0, 4) } : {}) };
  }

  /** The timeline as the person reads it: what a button said to the agent stands there in everyday words, and what they typed stays theirs. */
  private inWords(): Item[] {
    const { pressed, answered } = this.info;
    const first = this.t.items.findIndex((it) => it.kind === 'you');
    return this.t.items.map((it, i) => {
      if (it.kind === 'work' && answered && it.steps.some((s) => answered[s.id])) return { ...it, steps: it.steps.map((s) => (answered[s.id] ? { ...s, said: answered[s.id]! } : s)) };
      if (it.kind !== 'you' || !(pressed?.includes(oneLine(it.text)) || it.text === CAUSE || (!pressed && i === first && it.text.startsWith('/')))) return it;
      return { ...it, shown: buttonSaid(it.text) };
    });
  }
  private press(words: string) {
    if (buttonSaid(words) !== words && !this.info.pressed?.includes(oneLine(words))) this.info.pressed = [...(this.info.pressed ?? []), oneLine(words)];
  }

  async load() {
    if (this.loaded) return;
    const { loose, ran } = this.info;
    await this.readBack();
    this.keepLoose({ loose, ran });
    void this.builders.read();
    // whether a push leaves newer work behind is known only now
    this.offerLate();
    this.touch();
  }
  private async linesOf(agentId: string, history: Tools['history'] | undefined) {
    const { cwd } = this, first = this.info.beside?.folder ?? cwd;
    const lines = await history?.(agentId, cwd).catch(() => []) ?? [];
    // the talk is kept by the folder it began in, also once that folder is gone
    return lines.length || first === cwd ? lines : await history?.(agentId, first).catch(() => []) ?? [];
  }
  /** What its agent has of the talk until now becomes an earlier part. */
  private endPart() {
    const { info } = this, { talks } = this.tools;
    if (!info.agentId) return;
    if (talks) keepPart(join(talks, info.id), info.earlier?.length ?? 0, this.linesOf(info.agentId, this.tools.history));
    info.earlier = [...(info.earlier ?? []), { agent: info.agent ?? 'claude', agentId: info.agentId }];
    delete info.agentId;
    delete info.holds;
  }
  private async readBack() {
    if (this.loaded) return;
    this.loaded = true;
    const { agentId, earlier = [], agent = 'claude' } = this.info;
    if (this.t.items.length) return;
    if (!agentId && !earlier.length) { this.unsaid(); return; }
    // each agent keeps its own part of the conversation
    const parts = [...earlier, ...(agentId ? [{ agent, agentId }] : [])];
    const read = await Promise.all(parts.map(async (p, i) => {
      const own = p.agent === agent ? this.tools.history : this.tools.historyOf?.(p.agent), other = own ? null : this.tools.other?.(p.agent);
      const history = own ?? (other?.agent === p.agent ? other.tools.history : undefined);
      const lines = await this.linesOf(p.agentId, history);
      return lines.length || i >= earlier.length || !this.tools.talks ? lines : keptPart(join(this.tools.talks, this.info.id), i);
    }));
    this.unknown = read.some((part) => !part.length);
    if (this.run || this.t.items.length) return;
    // the program closed while the work was being read back, so it is read again
    if (this.info.reading) this.handed = true;
    let t = this.fresh();
    const running: Running = new Map();
    read.forEach((part, i) => {
      if (i) t = add(cut(t), { id: this.nextId(), kind: 'hands', from: parts[i - 1]!.agent, to: parts[i]!.agent });
      // what was said in the middle of a turn isn't in the agent's own talk
      const own = new Set(part.flatMap((l) => (l.type === 'user' && !l.parent_tool_use_id ? withoutPointed(textIn(l)).split('\n\n').map((x) => x.trim()) : [])));
      const late = (this.info.midway ?? []).filter((w) => w.reply || !w.text.split('\n\n').every((x) => own.has(x.trim())));
      for (const l of part) {
        t = applyLine(t, l, running);
        for (const w of late.filter((x) => l.uuid && x.after === l.uuid)) { if (w.elsewhere) { t = add(t, { id: `w${this.nextId()}`, kind: 'elsewhere', text: w.text, reply: w.reply ?? '', ...(w.drew ? { pointed: [this.drewOf(w.drew)] } : {}) }); continue; } if (w.text) t = youSaid(t, w.text); if (w.reply) t = add(t, { id: `n${this.nextId()}`, kind: 'busy', text: w.reply }); }
      }
    });
    const lines = read.at(-1) ?? [];
    this.lastLine ||= lines.findLast((l) => l.uuid)?.uuid ?? '';
    this.t = this.withLooks(cut(t));
    // "still busy?" and its answer come after the agent's words, and change nothing about them
    const last = this.t.items.findLast((it, i, all) => it.kind !== 'busy' && it.kind !== 'elsewhere' && !(it.kind === 'you' && all[i + 1]?.kind === 'busy'));
    // The cards with changes come from git, not from the saved session: they go where they were, above the agent's last words.
    if (this.info.changes?.length) {
      const at = last?.kind === 'say' ? this.t.items.indexOf(last) : this.t.items.length, end = this.t.items.slice(at);
      this.t = this.info.changes.reduce(withChanges, { ...this.t, items: this.t.items.slice(0, at) });
      this.t = { ...this.t, items: [...this.t.items, ...end] };
    }
    for (const e of this.info.effects ?? []) this.t = withEffect(this.t, e, e.topic);
    if (this.info.intent) this.t = withIntent(this.t, 'read', this.info.intent.points);
    // "nothing wrong" was about the code as it was then
    if (this.info.second && (this.info.second.remarks.length || this.info.second.key === this.work.lookedKey())) this.t = withSecond(this.t, 'read', this.info.second);
    if (last?.kind === 'say' || last?.kind === 'plan') { this.lastSaid = lastWords(lines); if (this.info.stands && !askFrom(this.lastSaid, '') && this.info.stands.key === this.work.changeKey()) { this.lastSaid = this.info.stands.said; this.answered = this.info.stands.answered ?? []; } this.closing = this.withCommit(askFrom(this.lastSaid, this.nextId())); if (this.closing && this.closing.id === this.added && this.info.state === 'quiet') this.info.state = 'needs-you'; void this.heeds.placed(); void this.vows.promise(); }
    // Closed while a question was open inside a turn: that turn never finished.
    else if (last && this.info.state === 'needs-you') this.trouble ??= { kind: 'stopped' };
    this.offers.counted = this.work.ran.length;
    this.unsaid();
    void this.look();
    this.handover.syncReview(); this.touch();
  }

  /** Puts back what the agent never heard before the program closed. */
  private unsaid() {
    const { unheard } = this.info;
    if (!unheard) return;
    const words = withoutPointed(unheard.text);
    const last = this.t.items.findLast((it) => it.kind === 'you');
    const wrong = repairIn(words);
    // the person can have said something behind that repair, and the agent's own talk can hold both already
    const said = wrong ? afterRepair(words) : words, there = last?.kind === 'you' && last.text === said;
    const own = this.t.items.findLast((it) => (it.kind === 'you' && !(there && it === last)) || it.kind === 'back');
    if (wrong && !(own?.kind === 'back' && own.repair)) this.t = sentBack(this.t, wrong, true);
    if (said && !there) this.t = youSaid(this.t, said);
    this.t = add(this.t, { id: `t${this.nextId()}`, kind: 'trouble', trouble: unheard.why });
    this.closing = null;
    this.touch();
  }

  /** Where the agent works. A talk beside the open app has a folder of its own from the start, until the work is finished; otherwise the agent makes one. */
  get cwd() { const own = this.info.beside?.folder; return own && !isOver(own) ? own : this.info.project; }
  private fresh(): Timeline { const t = { ...empty(this.info.card), home: this.info.project }, topic = this.info.beside?.topic; return topic ? { ...t, topics: [topic] } : t; }

  /** What the person typed, or the words on the button they pressed. `beside`: files about the app that is open. `typed`: they wrote every word of it themselves. `plan`: they want to see the plan first. */
  say(text: string, pointed: (Pointed & { files: string[] })[] = [], button = false, beside: string[] = [], typed = false, plan = false) {
    const words = text.trim();
    if (!words) return;
    // a command has steps of its own, and /work shows its plan anyway; a yes is an answer and asks for nothing
    const planFirst = plan && !words.startsWith('/') && !plainYes(words) && !holdsYes(words);
    this.offers.passCards();
    if (!this.t.items.length) this.info.pressed ??= [];
    if (button) this.press(withoutPointed(words));
    if (typed && !button) { this.info.typed = [...new Set([...(this.info.typed ?? []), markOf(withoutPointed(words))])].slice(-MOST_TYPED); this.info.said = inShort(withoutPointed(words), YOU); }
    const musts = this.work.waits && (plainYes(words) || agreed(words, false, offeredFrom(this.lastSaid, this.closing))) ? this.vows.musts() : null;
    this.t = youSaid(this.t, withoutPointed(words), pointed.map(({ files: _files, ...p }) => p));
    if (planFirst) this.t = { ...this.t, wantsPlan: true };
    if (!button && !planFirst && !pointed.length && (this.info.state === 'working' || this.helped.length) && this.run?.query && !this.pending.length && asksIfBusy(words)) {
      const reply = busyWords(this.doing, this.now());
      this.t = { ...add(this.t, { id: `n${this.nextId()}`, kind: 'busy', text: reply }), live: this.t.live };
      this.midway([words], reply);
      this.touch();
      return;
    }
    // the card of a plugin can lie over "Say yes to commit it?", so a short yes says too little here for either of them
    if (!button && this.question?.kind === 'tool' && holdsYes(words) && !NAMED.test(words)) { this.send(LOOSE_YES, true); return; }
    this.send(withBeside(withPointed(musts ? withMusts(words, musts) : planFirst ? withPlanFirst(words) : words, pointed.flatMap((p) => p.files)), beside), true);
  }

  async answer(id: string, keys: string[]) {
    const q = this.question;
    if (!q || q.id !== id) return; // answered already, or another question took its place
    if (q.kind === 'trouble') return this.recover(keys[0] ?? '');
    if (q.kind === 'differs') return this.heeds.choose(q.point, keys[0]);
    if (q.kind === 'clash') {
      const { met } = this.heeds;
      if (!met || !this.topic) return;
      this.heeds.heeded(met.key);
      this.heeds.met = null;
      if (keys[0] === 'wait') { this.say(WAIT(met.topic)); return; }
      if (keys[0] === 'first') this.tools.beside?.tell(met.id, WAIT(this.topic));
      this.touch();
      return;
    }
    if (q.kind === 'place') {
      this.heeds.heeded(q.heed.part);
      if (keys[0] === 'room') { this.say(ROOM); return; }
      this.tools.quiet?.keep(this.info.project, q.heed);
      if (this.question === this.closing && asksPlan(this.closing, this.lastSaid, this.t.items.slice(this.t.items.findLastIndex((it) => it.kind === 'you') + 1).flatMap((it) => (it.kind === 'say' || it.kind === 'plan' ? [it.text] : [])).slice(0, -1))) this.say('yes'); else this.touch();
      return;
    }
    if (q.kind === 'reach') return this.heeds.allow(q.ask, keys[0] ?? '');
    if (q.kind === 'style') { q.values.forEach((v) => this.heeds.heeded(styleKey(v))); this.say(keys[0] === 'new' ? NEW_STYLE : MY_STYLE); return; }
    if (q.kind === 'reply' && keys[0] === 'repair') { this.say(MEND(this.work.failing.map((c) => c.label)), [], true); return; }
    if (q.kind === 'reply' && q.each && !q.choices.some((c) => c.key === keys[0])) { const said = answersTo(q.each, keys); if (said) { const pressed = [...this.answered, ...q.each.flatMap((e, i) => (keys.some((k) => k.startsWith(`${i}:`) || k.startsWith(`${i}=`)) ? [e.text] : []))]; this.info.said = ''; this.say(said); this.answered = pressed; } return; }
    if (q.kind === 'reply' && keys[0] && givesOver(keys[0]) && q.choices.some((c) => c.key === keys[0])) {
      if (this.saving === q.id) return;
      this.saving = q.id;
      try { await runSaveAnswer({ q, key: keys[0], shown: this.saveShown?.id === q.id ? this.saveShown : null, project: this.info.project, cwd: this.cwd, topic: this.topic, changes: this.info.changes, touches: this.t.touches, tools: this.tools, stillOpen: () => this.question?.id === q.id, commitWords: COMMIT_IT, ownAdded: q.id === this.added || q.id === this.replaced || q.id === this.restored?.id, pullWords: this.pulls.yes(keys[0]), say: (t) => this.say(t), onChanged: (updated) => { if (updated) { this.info.changes = updated; for (const c of updated) this.t = withChanges(this.t, c); } this.t = add(this.t, { id: `n${this.nextId()}`, kind: 'busy', text: CHANGED_SINCE_SHOWN }); this.closing = this.withCommit(this.ownAsk ? { ...this.ownAsk, id: this.nextId() } : null); this.touch(); } }); } finally { if (this.saving === q.id) this.saving = ''; }
      return;
    }
    // a button that Cairvio added or kept answers nothing the agent asked last, so its words say themselves what they are for
    if (q.kind === 'reply' && (q.id === this.added || q.id === this.replaced || q.id === this.restored?.id) && keys[0] === 'push' && q.choices.some((c) => c.key === 'push')) { this.say(PUSH_IT); return; }
    if (q.kind === 'reply') {
      const k = keys[0];
      if (k && q.choices.some((c) => c.key === k)) await runReplyAction(k, { project: this.info.project, topic: this.topic, tools: this.tools, say: (t) => this.say(t) });
      return;
    }
    const p = this.pending[0];
    if (p) this.settle(p, keys);
  }

  async stop() {
    if (this.handover.stopReview()) { this.takenBack = true; this.touch(); return; }
    // stopped already: what it offers then stays
    if (this.trouble?.kind === 'stopped' && !this.busy) return;
    // only a helper is stopped then: why the talk itself stands still goes on, with its way out
    const { trouble } = this, helper = this.pending.length > 0 && this.under !== 'working';
    this.uncover();
    this.dropPending('The person stopped the session.');
    this.trouble = helper ? trouble : null;
    // it doesn't go on by itself after a Stop, and the person can still have it go on
    if (this.info.wakeAt) {
      this.awake();
      // a turn that runs says itself that it was stopped
      if (this.under !== 'working') { this.trouble = { kind: 'stopped' }; this.becomes('needs-you'); }
    }
    this.takenBack = true;
    this.info.halted = true;
    if (this.info.second?.repair === 'busy') this.info.second = { ...this.info.second, repair: 'cut' };
    if (this.glancing) { const { more } = this; this.unglance(); this.rest(); this.touch(); if (more) await this.run?.query?.interrupt().catch(() => undefined); return; }
    const run = this.run;
    // Claude can take back what it didn't read. Of another agent that still starts the program itself is stopped, so nothing goes out after this.
    if (run && (!run.query || (!run.began && (this.info.agent ?? 'claude') !== 'claude'))) {
      // it hasn't started yet: what the person said is in the chat, and nothing was done with it
      this.run = null;
      run.inbox.close();
      run.abort.abort();
      const { waiting } = this.underway;
      if (waiting.length) this.sayAgain([this.opening, ...waiting.filter((w) => !holdsYes(w.text)).map((w) => w.text)]);
      this.untold = this.unheard?.person ? this.unheard.text : null;
      this.oldYes();
      this.halt({ kind: 'stopped' });
      this.underway.markBack(waiting.filter((w) => holdsYes(w.text)));
      this.touch();
      return;
    }
    // what it didn't read yet would start it again right after the stop, also a yes from before it
    // it was sent a moment ago, and can still be on its way
    if (this.underway.size) await new Promise((r) => setTimeout(r, 60));
    const waiting = await this.underway.take();
    this.underway.markBack(waiting.filter((w) => holdsYes(w.text)));
    this.afterStop = [...(this.afterStop ?? []), ...waiting.filter((w) => !holdsYes(w.text))];
    // one that never says what it read drops what waits by itself
    if (!this.underway.tells) this.underway.clear();
    // and "Go on" may not say it again
    if (waiting.length) this.sayAgain([this.opening]);
    this.oldYes();
    await run?.query?.interrupt().catch(() => undefined);
  }

  /** What "Go on" says again after a stop. */
  private sayAgain(words: string[]) {
    const text = words.filter(Boolean).join('\n\n');
    this.unheard = text ? { text, person: true } : null;
    if (text) this.info.unheard = { text, why: { kind: 'stopped' } }; else delete this.info.unheard;
  }
  private left = false;
  /** Its project was thrown away: what still runs for it may end, and never wakes the agent again. */
  leave() { this.left = true; this.close(); }

  /** Out of the list: its agent ends, and the talk is read anew as after a restart of Cairvio. So what it was in the middle of stands as stopped, with the words it didn't read. Resolves once the agent is gone. */
  async letGo(): Promise<void> {
    const { info } = this, busy = this.busy && !this.glancing, waited = this.leaving?.gone;
    this.leave();
    // a question in the middle of a step ends with it, and one that waited for its time doesn't go on by itself
    if (busy) info.state = 'working';
    else if (info.wakeAt) info.state = 'needs-you';
    // an alarm only rings while its program runs
    this.alarms(false);
    let late: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([Promise.all([this.following, waited]), new Promise((r) => { late = setTimeout(r, 5000); })]);
    clearTimeout(late);
  }

  /** A yes from before Stop is no yes of the person anymore, whoever says it again. */
  private oldYes() { if (this.unheard && holdsYes(this.unheard.text)) this.unheard = { ...this.unheard, person: false }; }

  /** Lets go of the agent, so the session can go on somewhere else. Nothing is lost: the agent keeps it. */
  close() {
    this.closes += 1;
    this.handover.onClose();
    if (this.timer) clearTimeout(this.timer);
    if (this.lookAgain) clearTimeout(this.lookAgain);
    const lost = this.under === 'working' || this.left ? [] : this.pending.flatMap((p) => (p.question.kind === 'tool' ? [p.question.ask.name] : []));
    this.uncover();
    // its work was handed over: only the picture is missing
    if (this.glancing) { this.unglance(); this.info.state = 'needs-you'; }
    this.dropPending('The window closed.');
    this.underway.clear();
    const run = this.run;
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
    this.leaving?.run.abort.abort();
    // the talk stands still and its helper is gone, so nothing else would say that a question was open
    for (const name of lost) {
      const reply = `The question about “${name}” closed before you answered it, so nothing was added. Say so if you still want it.`;
      this.t = add(this.t, { id: `n${this.nextId()}`, kind: 'busy', text: reply });
      this.midway([''], reply);
    }
    if (lost.length) this.touch();
  }

  /** Its agent is in the middle of something, or waits for an answer in the middle of it. */
  get busy(): boolean { return this.info.state === 'working' || this.pending.length > 0 || Boolean(this.run && (this.run.turn || behind(this.run))); }

  /** Its agent runs, and only Claude says what it still has running beside the talk. Of the others nobody would know what ends with them. */
  get unsure(): boolean { return Boolean(this.run?.query) && (this.info.agent ?? 'claude') !== 'claude'; }

  /** Since when its agent has nothing to do; null when there is none, or when stopping it would break something off. */
  get idleSince(): number | null {
    const { run } = this;
    if (this.unsure) return null;
    if (!run?.query || !this.info.agentId || run.turn || behind(run) || run.planning || this.info.alarm || this.info.state === 'working' || this.pending.length || this.glancing || this.underway.size || this.afterStop?.length) return null;
    return run.heard;
  }

  get startedIn(): string | undefined { return this.run?.at; }
  /** Its agent keeps an app running, which ends with it: the folders it went to for that, where it said one. */
  get serving(): (string | undefined)[] { const { run } = this; return run ? run.aside.flatMap((t) => (run.servers.has(t) ? [run.servers.get(t)] : [])) : []; }
  /** Until the agent that was put to sleep is gone, with what it kept running. */
  get ending(): Promise<void> | undefined { return this.leaving?.gone; }

  /** Lets the agent's program end by itself. The talk stays as it is, and the next words start it again where it was. */
  sleep() {
    const { run } = this;
    if (run && this.idleSince !== null) this.part(run, 10_000);
  }

  /** Lets go of a program that has nothing to do. One that starts after it waits until it is gone. */
  private part(run: Run, patience: number) {
    this.run = null;
    this.behind.clear();
    this.underway.clear();
    run.inbox.close();
    const late = setTimeout(() => run.abort.abort(), patience);
    late.unref?.();
    const gone = this.following.finally(() => { clearTimeout(late); if (this.leaving?.run === run) this.leaving = null; });
    this.leaving = { run, gone };
  }

  /** The session's own name in Cairvio, once it has a folder. */
  get topic(): string | undefined { return this.t.topics.findLast((t) => !this.homeless.has(t)) ?? this.t.topics.at(-1); }
  /** Names that turned out to have no folder: a command can only mention one, or it was finished. */
  private homeless = new Set<string>();
  get topics(): string[] { return this.t.topics; }
  /** The person goes on with it in a terminal, where nobody sees what changes or what they say. */
  elsewhere() { this.info.said = ''; this.t = { ...this.t, ran: true, places: [...(this.t.places ?? []), UNSURE] }; this.touch(); }
  /** Its talk couldn't be read back, so nobody knows what it did. */
  unknown = false;
  get liveUrl(): string | undefined { return this.handedAt?.topic === this.topic ? this.handedAt?.url : undefined; }
  get appUrl(): string | undefined { return this.t.app.url; }

  /** One thing it made, as long as this session is open here. */
  thing(id: string): string { return find(this.t.items, this.t.album, id); }
  picture(id: string): string { return this.t.album.get(id) ?? ''; }

  /** The change a card shows, so its files can be opened. */
  changesAt(tree: string): Changes | undefined {
    return this.t.items.flatMap((it) => (it.kind === 'changes' && it.changes.tree === tree ? [it.changes] : []))[0];
  }

  /** Looks at what changed, at most once every few seconds, until the work is committed. */
  private async look(again = 3000) {
    if (this.left || this.playing) return;
    if (this.spiking) { if (this.info.state !== 'working') await this.learn(); return; }
    const { look } = this.tools;
    if (this.looking) { this.lookOnce = true; return; }
    if (!look || this.lookAgain || !this.t.topics.length || this.t.stages.includes('commit') || commits(this.running)) return;
    this.looking = true;
    try {
      for (const topic of this.t.topics.filter((x) => !isSpike(x))) {
        const c = await look(this.info.project, topic, this.t.touches).then((x) => { this.blind.delete(topic); if (x) this.homeless.delete(topic); else this.homeless.add(topic); return x; }, (e) => {
          // said out loud: what is known then is about older code, or about nothing at all
          this.blind.add(topic);
          console.error('Cairvio could not read what changed:', e instanceof Error ? e.message : e);
          return null;
        });
        if (!c || this.t.stages.includes('commit') || commits(this.running)) continue;
        const others = (this.info.changes ?? []).filter((x) => x.topic !== topic);
        if (!c.areas.length) {
          // Undone, or on main already: main moved along in that case, and the card stays.
          if (this.info.changes?.find((x) => x.topic === topic)?.base !== c.base) continue;
          this.t = withEffect(withoutChanges(this.t, topic), null, topic);
          this.info.changes = others;
          this.info.effects = (this.info.effects ?? []).filter((e) => e.topic !== topic);
          continue;
        }
        this.t = withChanges(this.t, c);
        this.info.changes = [...others, c];
      }
    } finally {
      this.looking = false;
    }
    // a command changed something after all: that question was about other code
    if (this.restored && this.closing?.id === this.restored.id && this.work.changeKey() !== this.restored.key) { delete this.info.stands; this.closing = null; this.lastSaid = ''; if (this.info.state === 'needs-you') this.becomes('quiet'); }
    this.offerLate();
    if (this.info.state !== 'working') {
      // The agent stopped while this look was busy, so it may have missed the last edit.
      if (this.lookOnce) { this.lookOnce = false; void this.look(); } else void this.handover.judge();
      this.handover.syncReview(); this.touch(); return;
    }
    this.touch();
    this.lookOnce = false;
    this.lookAgain = setTimeout(() => { this.lookAgain = null; void this.look(); }, again);
    this.lookAgain.unref?.();
  }

  /** It only tries an idea out. Its code is thrown away, so nothing about it is measured, read back or offered for a yes. */
  private get spiking() { return this.topic ? isSpike(this.topic) : this.info.spike !== undefined; }
  /** It makes a first version to play with: no plan, no promises and no commit yet. */
  private get playing() { return Boolean(this.info.first && !this.info.first.over); }

  /** Reads what the spike taught so far. */
  private async learn() {
    const { topic } = this;
    if (!topic || !this.tools.spike) return;
    const { spike: old } = this.info;
    const asked = this.t.items.flatMap((it) => (it.kind === 'you' ? [spikeIn(it.text)] : [])).findLast((x) => x !== null);
    const question = headOf(asked?.question ?? '');
    // another question in the same chat is another try-out: nothing of the first one counts for it
    const other = old !== undefined && ((old.topic ?? topic) !== topic || (old.end !== undefined && question !== '' && question !== old.question));
    const { folder: _folder, ...was } = !old || other ? { question: question || this.info.title, ...(asked?.card ? { card: asked.card } : {}) } as Spike : old;
    const found = await this.tools.spike(this.info.project, topic, was.place).catch(() => null);
    if (!found || topic !== this.topic || this.info.spike !== old) return;
    const { place = was.place } = found;
    const note = was.end && was.note ? was.note : found.note ?? was.note;
    // the agent can have cleared it away itself, after words the person typed: what they chose isn't known then
    const end = was.end ?? (was.place && !found.folder ? 'gone' as const : undefined);
    this.info.spike = { ...was, topic, ...(place ? { place } : {}), ...(note ? { note } : {}), ...(end ? { end } : {}), ...(found.folder ? { folder: true as const } : {}) };
    // the choice is the person's, also when the agent asked nothing
    if (note && !end && this.info.state === 'quiet') this.info.state = 'needs-you';
    this.touch();
  }

  /** The person chose to build it, in a session of its own. */
  builds(into: string) { if (this.info.spike) this.info.spike = { ...this.info.spike, end: 'built', into }; this.closing = null; this.trouble = null; if (this.info.state === 'needs-you') this.info.state = 'quiet'; this.touch(); }

  /** Its try-out code is gone, because the person said so. The agent hears it unless the idea is being built. */
  cleared() {
    const { spike } = this.info;
    if (!spike || !this.topic) return;
    const { folder: _folder, ...rest } = spike;
    this.info.spike = { ...rest, end: spike.end ?? 'dropped' };
    if (spike.end) this.touch(); else this.say(threwAway(this.topic));
  }

  /**
   * It says the work is ready to look at. The end of a turn alone says nothing: the agent may have answered a question, or have been
   * stopped, or a helper may go on behind it.
   */
  private get finished(): boolean {
    return !this.helped.length && (this.handsOver || Boolean(openLine(this.lastSaid)) || this.t.stages.includes('check'));
  }
  /** The agent itself asks for the commit or the push. The button Cairvio keeps there when the talk goes on is no hand-over. */
  private get handsOver() { const { closing } = this; return closing?.kind === 'reply' && closing.id !== this.added && closing.choices.some((c) => givesOver(c.key) || c.key === 'push'); }
  /** The hand-over holds a question that nobody answered. Once it stands again after words they typed, those were the answer; after buttons only what they pressed is. */
  private get asksOwn() { return Boolean(this.closing && !(this.info.stands && !this.answered.length) && asksMore(this.closing, this.lastSaid, this.answered)); }
  /** The question that got its button from Cairvio (added alone, or replacing an agent save button). */
  private added = ''; private replaced = '';
  /** That happened since the program opened. Only then may a reading that costs something start by itself. */
  private get delivered(): boolean { return this.handed && this.finished; }

  /** An engine this work waited for is ready. It goes on by itself, unless something else is open here first. */
  legCame(session: string, version: string) {
    if (this.left) return;
    this.info.legs = (this.info.legs ?? []).map((l) => (l.session === session && l.state === 'busy' ? { ...l, state: 'ready' as const, ...(version ? { version } : {}) } : l));
    this.touch();
    // after Stop it waits for new words, and is told behind those
    if (!this.info.halted) this.takeLegs();
  }

  /** The person doesn't want to wait longer for this engine. */
  legGo(session: string) {
    this.info.legs = (this.info.legs ?? []).map((l) => (l.session === session && l.state === 'busy' ? { ...l, state: 'ready' as const, byHand: true as const } : l));
    this.touch();
    this.takeLegs();
  }

  /** Tells the agent about what is ready, once, when all of it is there and nothing waits for the person's answer to a tool or a trouble. */
  private takeLegs() {
    const { legs = [] } = this.info;
    if (!legs.some((l) => l.state === 'ready') || legs.some((l) => l.state === 'busy') || this.pending.length || this.trouble || this.info.wakeAt) return;
    for (const l of legs) if (l.state === 'ready') this.t = add(this.t, { id: this.nextId(), kind: 'came', name: l.name, ...(l.version ? { version: l.version } : {}), ...(l.byHand ? { byHand: true } : {}) });
    this.info.legs = legs.map((l) => ({ ...l, state: 'taken' as const }));
    this.send(legs.filter((l) => l.state === 'ready').map(cameIn).join('\n'), false);
  }

  told(code: string, story: Story) {
    this.info.stories = Object.fromEntries([...Object.entries(this.info.stories ?? {}).filter(([k]) => k !== code), [code, story]].slice(-3));
    this.touch();
  }

  // what the window asks for and one of the parts does
  fixPull() { this.pulls.fix(); }
  lookPull() { return this.pulls.look(); }
  secondLook() { return this.looks.secondLook(); }
  fixLater(picked: number[]) { return this.looks.fixLater(picked); }
  laterAt(picked: number[]): Remark[] { return this.looks.laterAt(picked); }
  get over(): boolean { return this.looks.over; }
  dropLater(picked: number[]) { return this.looks.dropLater(picked); }
  stronger(id: string) { return this.runs.stronger(id); }
  decide(n: number, choice: NonNullable<Example['choice']>) { return this.runs.decide(n, choice); }
  correct(to: unknown) { return this.offers.correct(to); }
  otherwise(id: string, to: string) { return this.offers.otherwise(id, to); }
  get wanted(): Wanted | undefined { return this.offers.wanted; }
  settleWanted(id: string, how: Pick<Wanted, 'choice' | 'into'>) { return this.offers.settleWanted(id, how); }
  sayFromCard(said: string, chose: { asked: string; said: string }[] = []) { this.offers.chose(chose); return this.offers.sayFromCard(said); }
  /** What they drew in a real program, with its picture as long as that is there. */
  private drewOf({ id, label }: { id: string; label: string }): Pointed {
    try { return { id, label, picture: `data:image/jpeg;base64,${readFileSync(join(this.tools.notes ?? '', this.info.id, smallOf(id))).toString('base64')}` }; } catch { return { id, label }; }
  }
  /** Something they had done in a real program with Cairvio's bar on it. It stands in the talk, and nothing in it is a yes to anything here. */
  doneElsewhere(words: string, reply: string, pointed?: Pointed) {
    // newer than what they typed here, and a button there says words too
    if (words) this.info.said = '';
    const { live } = this.t;
    this.t = { ...add(this.t, { id: `w${this.nextId()}`, kind: 'elsewhere', text: words, reply, ...(pointed ? { pointed: [pointed] } : {}) }), live };
    // these have a number of their own, so they never push out what was said here
    const all = [...(this.info.midway ?? []), { text: words, after: this.lastLine, reply, elsewhere: true as const, ...(pointed ? { drew: { id: pointed.id, label: pointed.label } } : {}) }], much = all.filter((w) => w.elsewhere).length > MOST_MIDWAY;
    this.info.midway = much ? all.toSpliced(all.findIndex((w) => w.elsewhere), 1) : all;
    this.touch();
  }
  /** Something from the bar for this agent, with their words only in a file. `words`: what they asked, for the talk. False: not now. It is no yes and no answer, so it never comes in between. */
  fromBar(how: string, words = '', pointed?: Pointed): boolean {
    const { busy, asks } = this.atWork;
    if (busy || asks || this.spiking || (!words && (this.info.halted || this.trouble))) return false;
    if (words) this.doneElsewhere(words, PASSED, pointed);
    const text = fromBarText(how);
    // said again when Cairvio closes before the agent read it
    this.info.unheard = { text, why: { kind: 'stopped' } };
    this.send(text, false);
    return true;
  }
  /** `asks`: nothing new can start before the person answers; `wonders`: its last words are a question; `halted`: the person stopped it; `stuck`: it can't go on, and `what` says why. */
  get atWork(): { busy: boolean; asks: boolean; wonders: boolean; halted: boolean; stuck: boolean; what?: string } {
    const busy = this.info.state === 'working', kind = this.trouble?.kind ?? (!busy && this.info.wakeAt ? 'limit' : undefined);
    const what = kind === 'limit' ? `Your ${NAMES[this.info.agent ?? 'claude'].short} plan is used up for now, so this waits.` : kind && kind !== 'stopped' ? 'Your agent can’t go on now. The chat says why.' : this.doing?.what;
    return { busy, asks: this.pending.length > 0 || Boolean(kind && kind !== 'stopped') || this.work.waits || this.offers.asksOnCard || (!busy && Boolean(this.info.unheard)), wonders: !busy && !this.looks.asksNothing, halted: Boolean(this.info.halted), stuck: Boolean(kind && kind !== 'stopped'), ...(what ? { what } : {}) };
  }
  /** What it made stands in the program now. */
  arrived(reply: string, pictures: { name: string; src: string }[]) {
    // the ones the agent looked at itself for this stand in the talk already
    const since = this.t.items.slice(this.t.items.findLastIndex(isAsked) + 1).flatMap((it) => (it.kind === 'pictures' ? it.pictures.map((p) => p.name) : []));
    const kept = pictures.map((p) => ({ src: p.src, name: pictureName(p.name), id: `g${this.nextId()}` })).filter((p) => !since.includes(p.name));
    this.doneElsewhere('', reply);
    if (!kept.length) return;
    for (const p of kept) this.t.album.set(p.id, p.src);
    this.t = { ...add(this.t, { id: `p${this.nextId()}`, kind: 'pictures', pictures: kept.map(({ id, name }) => ({ id, name })) }), live: this.t.live };
    this.touch();
  }
  askInWords() { return this.offers.askInWords(); }
  settleIdea(id: string, how: Partial<NonNullable<ChatCard['idea']>>) { return this.offers.settleIdea(id, how); }
  addWanted(w: Wanted) { return this.offers.addWanted(w); }
  askCard(card: ChatCard) { this.offers.askCard(card); }
  settleCard(id: string, how: Parameters<Offers['settleCard']>[1]) { return this.offers.settleCard(id, how); }
  keepScripts(ids: string[], choice: 'keep' | 'no' | 'clear') { return this.offers.keepScripts(ids, choice); }
  test(n: number): { key: string; test: TryTest } | null { return this.runs.test(n); }
  tryingAt(now: { test: number; step: number; hidden?: true } | null) { return this.runs.tryingAt(now); }
  keeps(key: string, n: number, run: TryRun): boolean { return this.runs.keeps(key, n, run); }
  tried(key: string, n: number, run: TryRun) { return this.runs.tried(key, n, run); }
  leaves(key: string, which: number[]) { return this.runs.leaves(key, which); }
  fixTry(n: number) { return this.runs.fixTry(n); }
  filmed(n: number): { key: string; test: TryTest } | null { return this.runs.filmed(n); }
  unfilmed(n: number) { return this.runs.unfilmed(n); }
  missed(id: string) { return this.vows.missed(id); }
  reviewed(plan: string, notes: PlanNote[], more: string) { this.vows.reviewed(plan, notes, more); }
  looked(id: string) { return this.vows.looked(id); }
  /** What the person said here in their own words, and what the agent told them. */
  get talked(): { said: string[]; told: string } {
    return { said: this.offers.typed, told: this.t.items.flatMap((it) => (it.kind === 'say' ? [it.text.trim()] : [])).join('\n\n').slice(-6000) };
  }
  get request(): string { return this.work.request; }
  fix(picked: number[]) { return this.looks.fix(picked); }
  get plan(): string { return this.work.plan; }
  instead(point: string, to: string) { return this.vows.instead(point, to); }

  /** Has it built like the drawing the person picked. The button that calls this says yes to an open plan too. */
  drawn(version: string, files: string[], plays = false) {
    if (!this.info.concepts || this.t.stages.includes('commit')) return;
    const waits = this.t.items.some((it) => it.kind === 'plan' && it.state === 'open');
    if (waits && this.info.concepts.by) throw Error('The plan waits for your answer first.');
    // it would be a yes to a plan the person didn't see drawn
    if (waits && this.info.concepts.plan !== this.work.plan) throw Error('The plan changed after this was drawn. Have it drawn again first.');
    this.info.concepts = { ...this.info.concepts, picked: version };
    // what they asked for on the drawing goes along
    this.info.said = '';
    const words = plays ? USE_THIS : waits ? LIKE_THIS : `${LIKE_THIS.slice(5, 6).toUpperCase()}${LIKE_THIS.slice(6)}`;
    this.t = youSaid(this.t, words);
    const musts = waits ? this.vows.musts() : null;
    this.send(withDrawing(musts ? withMusts(words, musts) : words, files), true);
  }

  private nextId() { return `q${++this.asked}`; }
  private now() { return (this.tools.now ?? Date.now)(); }

  /** The person's plugins changed. An agent reads them only when it starts, so it starts again with their next words. */
  renew() { this.dated = this.run; }
  private dated: Run | null = null;
  /** A hand-over the person said something else to. When nothing changes by that, it still stands. */
  private standing: { said: string; edits: number; key: string; stages: number } | null = null;
  /** The questions of that hand-over they answered: when it stands again, those ask nothing anymore. */
  private answered: string[] = [];
  /** A command ran since they said it, and a command can change code too. */
  private ranSince = false;
  /** The hand-over that came back, and the code it was about. */
  private restored: { id: string; key: string } | null = null;

  /** The agent waits for an answer. Finished work that waits for a "done" asks nothing, and nor does a button that Cairvio added. */
  private get asksNow() { return Boolean(this.closing && (this.closing.id === this.added ? this.ownAsk : !this.handsOver || this.asksOwn)); }

  /** Its agent can begin again from notes: nothing runs, nothing waits for an answer, and the talk was read back. Of the other agents nobody knows what still runs beside a talk, so with those it has to have ended. */
  private get settled(): boolean {
    const { run, info } = this;
    return Boolean(info.agentId && this.tools.notes) && !this.unknown && this.t.items.some((it) => it.kind === 'say' || it.kind === 'plan')
      && !this.asksNow && !this.offers.asksOnCard && !this.pending.length && !this.trouble && !this.spiking && !this.unheard && !info.unheard && !this.untold && !this.takenBack && !info.alarm && !info.wakeAt && !this.work.waits && !this.helped.length && !this.looks.checking
      && (!run || (this.idleSince !== null && !this.serving.length));
  }

  /** The notes went along with the last words. */
  private briefed = false;

  /** The same agent goes on in a session of its own that holds only the notes. The old one keeps its part of the talk. */
  private startOver() {
    const { run, info } = this, agent = info.agent ?? 'claude';
    const at = this.t.items.findLastIndex((it) => it.kind === 'you'), items = this.t.items.slice(0, at);
    const file = writeNotes(join(this.tools.notes!, info.id), { items, info, plan: this.work.plan, topic: this.topic }, this.now());
    if (!file) return;
    if (run) this.part(run, 2000);
    this.running = new Map();
    this.endPart();
    info.onward = file;
    this.t = { ...this.t, items: [...items, { id: this.nextId(), kind: 'hands', from: agent, to: agent }, ...this.t.items.slice(at)] };
  }

  private send(text: string, person: boolean) {
    if (this.left) return;
    // a yes goes to the one that asked for it, and a command takes everything behind it for its subject
    const over = person && !holdsYes(text) && !text.startsWith('/') && tooFull(this.info.holds, this.now()) && this.settled;
    const rests = this.info.state !== 'working' && !this.pending.length && !this.glancing;
    const midway = person && (this.info.state === 'working' || (this.pending.length > 0 && this.under === 'working')) && !this.glancing && this.run !== null;
    // what was said before a stop is no hand-over of what comes after it
    if (this.trouble) { this.info.halfway = true; this.standing = null; this.lastSaid = ''; }
    else if (this.stillOn && !this.looking && this.work.changeKey()) this.info.whole = this.work.changeKey();
    if (person && holdsYes(text)) this.standing = null;
    else if (person && this.closing?.kind === 'reply') {
      this.standing = this.handsOver && !this.work.halfway ? { said: this.lastSaid, edits: this.t.edits, key: this.work.changeKey(), stages: this.t.stages.length } : null;
      this.ranSince = false;
    }
    this.unglance();
    if (person && this.info.state === 'working') this.more = true;
    // new words of the person are new work, and that may go back again
    this.handover.stopWaiting(false); this.looks.dropLook();
    if (person) this.answered = [];
    if (person && this.info.looked) this.info.looked = { ...this.info.looked, repairs: 0 };
    if (person) { this.glances = 0; this.offered = ''; if (this.info.state !== 'working') this.tools.see?.before(this.info, { topic: this.topic, url: this.liveUrl }); }
    const { untold, takenBack } = this;
    if (person && !text.startsWith('/')) {
      // a yes that stands alone counts only when nothing is around it
      const earlier = untold && text !== untold && !(holdsYes(untold) && holdsYes(text)) ? (holdsYes(untold) ? `What I said before I pressed Stop: “${untold.replace(/["“”]/g, '’')}”` : untold) : '';
      if (takenBack && !holdsYes(text) && this.t.items.some((it) => it.kind === 'you' && it.text !== text && holdsYes(it.text))) text = `${TAKEN_BACK}${earlier ? `${earlier}\n\n` : ''}${text}`;
      else if (earlier) text = `${earlier}\n\n${text}`;
      this.takenBack = false;
    }
    if (person) this.untold = null;
    this.awake();
    delete this.info.reading; delete this.info.reviewing; delete this.info.stands; delete this.info.halted;
    // "Go on" goes on with a repair that was broken off, and other words come in its place
    if (this.info.second?.repair && this.info.state !== 'working') this.info.second = { ...this.info.second, repair: text.startsWith(GO_ON) || text.startsWith(FIX) || repairIn(text) ? 'busy' : 'cut' };
    this.trouble = null;
    this.closing = null;
    this.failure = null;
    this.t = { ...this.t, fails: {} };
    // Typing instead of choosing: the open question is withdrawn, and the words go to the agent.
    this.dropPending('The person answered in their own words. Read their message.', !person);
    this.becomes('working');
    const said = this.t.items.findLast((it) => it.kind === 'you');
    if (midway && said?.kind === 'you') {
      const calm = text.startsWith('/') || holdsYes(text);
      this.hand({ items: [said.id], words: [said.text], text, calm });
      this.touch();
      return;
    }
    if (over) this.startOver();
    this.unheard = { text, person };
    const again = text === this.info.unheard?.text;
    this.opening = person || again ? text : '';
    if (person || again) this.info.unheard = { text, why: { kind: 'stopped' } };
    // what it is in the middle of would end with it: then the new plugins, or the helpers on another model, count from the first words after that
    const home = person && !midway && !holdsYes(text) && this.builders.home(); // a push is still the same work
    if (this.run && (this.run === this.dated || (this.run.query && (home || this.builders.stale) && !this.serving.length)) && rests && !this.underway.size && !this.run.turn && !this.run.planning && !behind(this.run) && this.info.agentId) this.part(this.run, 2000);
    if (home && this.run) void this.goOn(this.info.wants).catch(() => undefined);
    if (person && !midway) void this.builders.begin();
    this.run ??= this.start();
    this.moved = this.now(); this.away = false;
    // until it has read them: what it was told first can have been lost with its start
    this.briefed = Boolean(this.info.onward) && !text.startsWith('/');
    this.push(this.briefed ? withOnward(text, this.info.onward!) : text, person);
    this.touch();
  }

  private push(text: string, person: boolean, more: Partial<SDKUserMessage> = {}): string {
    const uuid = randomUUID();
    if (this.run) this.run.heard = this.now();
    this.run?.inbox.push({
      type: 'user',
      message: { role: 'user', content: text },
      parent_tool_use_id: null,
      uuid,
      // Cairvio lets only a person approve a commit or a push. This mark is set for typed words and pressed buttons, never for
      // a message the program sends on its own.
      ...(person ? { origin: { kind: 'human' as const } } : {}),
      ...more,
    });
    return uuid;
  }

  /** Words of the person for an agent that is busy. `now`: they waited long enough behind a step. */
  private hand(w: Waiting, now = false) {
    this.underway.put(this.push(w.calm ? w.text : withDuring(w.text), true, now ? { priority: 'now' } : {}), w);
    this.keepUnheard();
  }
  /** What was said and not read yet is said again when the agent stops before that. */
  private keepUnheard() {
    if (!this.underway.size) return;
    const all = [this.opening, this.underway.text].filter(Boolean), text = all.join('\n\n');
    // a yes with other words around it isn't sure anymore: they may have taken it back in those
    this.unheard = { text, person: !((this.opening ? 1 : 0) + this.underway.size > 1 && holdsYes(text)) };
    this.info.unheard = { text, why: { kind: 'stopped' } };
  }
  private midway(words: string[], reply?: string) {
    const all: NonNullable<SessionInfo['midway']> = [...(this.info.midway ?? []), ...words.map((text) => ({ text, after: this.lastLine, ...(reply ? { reply } : {}) }))];
    this.info.midway = all.filter((w, i) => w.elsewhere || all.slice(i).filter((x) => !x.elsewhere).length <= MOST_MIDWAY);
  }

  /** The person chose whether it asks before each step. Claude follows at once, Codex from its next turn. */
  asksChanged() {
    this.agreed.asksAgain();
    const run = this.run, auto = !this.tools.asks?.();
    this.unfree = false;
    // an agent that has no auto mode for this account or model says no here, and goes on asking
    void run?.query?.setPermissionMode?.(auto ? 'auto' : 'default').catch(() => { if (this.run === run && auto) { this.unfree = true; this.touch(); } });
    this.touch();
  }

  /** Another model for a part of this card, from the next step that changes something. */
  usePart(job: BuildJob, value?: string) { this.builders.give(job, value); this.renewed(); }
  /** The person's list changed. */
  async relist() { await this.builders.read(); this.renewed(); }
  /** A program with nothing to do opens again at the next words, with the helpers as they are now. For one that is busy, send() sees to it. One that keeps an app running is left alone, because the app would end with it. */
  private renewed() { if (this.run && this.builders.stale && !this.serving.length) this.sleep(); }

  /** Goes on with another model from the next step; without one, with what the agent takes itself. */
  async useModel(value?: string) {
    if (value && !this.tools.models?.list().some((m) => m.value === value)) return;
    this.builders.pick(Boolean(value));
    await this.goOn(value);
  }
  private async goOn(value?: string) {
    if (value) this.info.wants = value; else delete this.info.wants;
    delete this.model; // the agent says which one it is as soon as it goes on
    await this.run?.query?.setModel?.(value);
    this.touch();
  }
  /** Goes on with another thinking level from the next step; without one, with what the agent takes itself. */
  async useEffort(value?: Effort) {
    if (value) this.info.effort = value; else delete this.info.effort;
    const query = this.run?.query;
    await (query?.setEffort ? query.setEffort(value) : query?.applyFlagSettings?.({ effortLevel: value ?? null }));
    this.touch();
  }

  private start(): Run {
    const run: Run = { inbox: new Inbox(), abort: new AbortController(), query: null, heard: this.now(), turn: false, aside: [], commands: new Map(), servers: new Map(), mine: {}, planning: false };
    this.behind.clear();
    this.following = this.follow(run);
    return run;
  }

  private async follow(run: Run) {
    let error = '';
    let stderr = '';
    try {
      // two programs in one conversation would write through each other
      await this.leaving?.gone;
      const notes = this.tools.notes && join(this.tools.notes, this.info.id);
      // a plugin that can't be read never keeps the agent from working; Settings says what is wrong with it
      const { toolbox } = this.tools, [own, ready, game] = await Promise.all([this.tools.plugins?.(this.cwd).catch(() => undefined), toolbox?.ready(this.info.project).catch(() => undefined), this.tools.cards?.(this.info.project) ? this.tools.ideas?.game(this.cwd, this.info.project).catch(() => false) : false, this.builders.read(), this.tools.decided?.(this.info).catch(() => undefined)]);
      const agents = this.builders.agents();
      if (this.run !== run) return;
      this.offers.game = game === true;
      if (notes) mkdirSync(notes, { recursive: true });
      const briefs = this.offers.briefs;
      const hint = [(this.tools.listed?.() ?? true) ? CHOSEN : UNPICKED, ACTIONS_HINT, this.builders.hint(), this.tools.scripts?.hint(this.info.project), notes && this.offers.liked(notes), briefs && briefHint(this.offers.own(BRIEF_FILE)), notes && !this.spiking && decidedHint(this.offers.own(DECIDED_FILE)), own?.hint, toolbox && ready && toolboxHint(ready, toolbox.refused(this.info.project), Boolean(toolbox.draw)), this.offers.cardsFile && this.tools.cards && cardsHint(this.offers.cardsFile, this.tools.cards(this.info.project)), this.offers.game && this.offers.cardsFile && ideaHint(this.tools.ideas!.refused(this.info.project)), this.offers.wantedFile && this.tools.wanted?.hint(this.info.project, this.offers.wantedFile)].filter(Boolean).join('\n\n');
      const extra = this.tools.extra?.(this.info);
      run.mine = { ...extra?.mcpServers, ...(toolbox && ready ? { toolbox: toolServer((a, signal) => this.askTool(run, toolbox, a, signal), toolbox.draw && ((kind, words) => this.drawFor(run, toolbox, kind, words))) } : {}) };
      run.at = this.cwd;
      run.query = this.tools.query({
        prompt: run.inbox,
        options: {
          cwd: run.at,
          abortController: run.abort,
          systemPrompt: { type: 'preset', preset: 'claude_code', ...(hint ? { append: hint } : {}) },
          settingSources: ['user', 'project', 'local'],
          includePartialMessages: true,
          canUseTool: this.deletes.first((tool, input, o) => this.mayUse(tool, input, o)),
          onElicitation: confirming((tool, input, signal) => this.mayUse(tool, input, { signal, toolUseID: '' } as Parameters<CanUseTool>[2])),
          permissionMode: this.tools.asks?.() ? this.agreed.mode : 'auto',
          askWhenAutoModeCannotCheck: true,
          ...(this.info.wants ? { model: this.info.wants } : {}), ...(this.info.effort ? { effort: this.info.effort } : {}),
          stderr: (d) => { stderr = (stderr + d).slice(-2000); },
          ...(this.info.agentId ? { resume: this.info.agentId } : {}),
          additionalDirectories: [...(notes ? [notes] : []), ...this.agreed.dirs],
          ...this.agreed.settings,
          hooks: { PreToolUse: [asksFirst(() => this.info.project, (c) => this.tools.bypass?.(this.info.id, c) ?? null), this.deletes.hook, { matcher: 'Write|Edit|MultiEdit', hooks: [async (h) => { const why = h.hook_event_name === 'PreToolUse' ? this.tools.held?.(String((h.tool_input as { file_path?: unknown } | null)?.file_path ?? '')) : null; return why ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } } : {}; }] }, { hooks: [async (h) => { if (this.run !== run || h.hook_event_name !== 'PreToolUse') return {}; const held = this.builders.before(h); if (!('hookSpecificOutput' in held)) await this.builders.move(h); return held; }] }, { hooks: [async (h) => {
            // a helper would keep it for itself
            const news = this.run === run && h.hook_event_name === 'PreToolUse' && !h.agent_id ? this.tools.tookBack?.(this.info.id) : null;
            return news ? { hookSpecificOutput: { hookEventName: 'PreToolUse' as const, additionalContext: news } } : {};
          }] }], Stop: [{ hooks: [async (h) => { if (this.run === run && h.hook_event_name === 'Stop' && h.session_crons) this.alarms(h.session_crons.length > 0); return {}; }] }] },
          ...(Object.keys(agents).length ? { agents } : {}),
          ...(run.mine.toolbox || this.tools.env || notes ? { env: { ...(run.mine.toolbox ? patient(this.tools.env ?? process.env) : this.tools.env ?? process.env), ...(notes ? { [SHOW]: notes } : {}) } } : {}),
          ...extra,
          // it says when it reads what the person sent, so the page can say so too
          extraArgs: { ...extra?.extraArgs, 'replay-user-messages': null },
          allowedTools: [...ownLooks(), ...(run.mine.toolbox ? [ASK_TOOL, ...(toolbox?.draw ? [DRAW_TOOL] : [])] : []), ...(extra?.allowedTools ?? [])],
          ...(Object.keys({ ...own?.servers, ...run.mine }).length ? { mcpServers: { ...own?.servers, ...run.mine } } : {}),
        },
      });
      for await (const m of run.query) {
        // one that was put to sleep still says goodbye: leaving here would cut it off
        if (this.run !== run) { if (this.leaving?.run === run) continue; return; }
        run.began = true;
        this.keepsBusy(run, m);
        this.take(m);
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    if (this.run !== run) return;
    this.run = null;
    this.behind.clear();
    run.inbox.close();
    if (this.info.state === 'working' || this.pending.length) {
      const why = error || stderr.trim();
      this.halt(this.failure ?? endedBy(why));
    }
    this.touch();
  }

  /** At the end of each turn Claude says which alarms are still set. They come back when a talk goes on, but only ring while its program runs. */
  private alarms(set: boolean) { if (set) this.info.alarm = true; else if (!alarmsIn(this.cwd) && !alarmsIn(this.info.project)) delete this.info.alarm; }

  /** What tells whether it can go to sleep. */
  private keepsBusy(run: Run, m: SDKMessage) {
    run.heard = this.now();
    if (m.type === 'result') run.turn = false;
    else if ((m.type === 'assistant' || m.type === 'stream_event') && !m.parent_tool_use_id) run.turn = true;
    else if (m.type === 'system' && m.subtype === 'task_started') { const app = serves(run.commands.get(m.tool_use_id ?? '') ?? ''); if (app) run.servers.set(m.task_id, app.at); }
    else if (m.type === 'system' && m.subtype === 'background_tasks_changed') run.aside = m.tasks.filter((t) => !t.ambient).map((t) => t.task_id);
    if (m.type !== 'assistant') return;
    for (const b of m.message.content) if (b.type === 'tool_use') { const { command } = (b.input ?? {}) as { command?: unknown }; if (typeof command === 'string') run.commands.set(b.id, command); if (ALARMS.has(b.name)) this.info.alarm = true; else if (b.name === 'EnterPlanMode') run.planning = true; }
  }

  private take(m: SDKMessage) {
    // the agent is busy with what the person said meanwhile: a picture now would be of half a change
    if (this.glancing && (m.type === 'assistant' || m.type === 'stream_event') && !m.parent_tool_use_id) this.unglance();
    if ('session_id' in m && m.session_id) this.info.agentId = m.session_id;
    // it goes on by itself: something it had running is done, or it had the person's words after all
    if ((m.type === 'assistant' || m.type === 'stream_event') && !m.parent_tool_use_id && !('error' in m && m.error) && (this.info.state === 'quiet' || this.info.state === 'needs-you' || this.info.state === 'waiting') && !(this.pending.length && this.under === 'working')) {
      this.becomes('working');
      this.closing = null;
      this.trouble = null;
      this.touch();
    }
    if (this.away !== unreached(m)) { this.away = !this.away; this.touch(); }
    if (m.type !== 'tool_progress' && !this.away) this.moved = this.now();
    this.tools.heard?.(this.info.id, m);
    const tokens = heldBy(m);
    if (tokens) this.info.holds = { tokens, at: this.now() };
    if ((m.type === 'assistant' || m.type === 'user') && m.uuid && !m.parent_tool_use_id && !('isReplay' in m && m.isReplay)) this.lastLine = m.uuid;
    // a long thought sends nothing to show, but it is a sign of life
    if (this.moved - this.shownAt > 10_000) { this.shownAt = this.moved; this.touch(); }
    switch (m.type) {
      case 'system':
        if (m.subtype === 'permission_denied') {
          // its own check said no without asking the person, who would otherwise only see a step that failed
          const why = m.decision_reason?.trim();
          if (m.decision_reason_type === 'rule') {
            // a rule the person set themself: words in the chat can't lift it
            this.t = add(this.t, { id: `held-${m.uuid}`, kind: 'say', text: `**Held back.** A rule in your own settings didn’t let a step go through${why ? `: ${why}` : '.'}\n\nIf you do want it, change that rule first.` });
            break;
          }
          this.t = add(this.t, { id: `held-${m.uuid}`, kind: 'say', text: heldBack(NAMES[this.info.agent ?? 'claude'].full, why) });
          break;
        }
        if (m.subtype === 'background_tasks_changed') {
          this.behind = new Map(m.tasks.filter((x) => !x.ambient).map((x) => [x.task_id, this.behind.get(x.task_id) ?? { name: behindSaid(x.description, x.task_type, this.run?.commands.values()), steps: 0, helper: /agent|workflow/.test(x.task_type) }]));
          break;
        }
        if (m.subtype === 'task_progress') {
          const it = this.behind.get(m.task_id);
          if (!it) return;
          it.steps = m.usage.tool_uses;
          break;
        }
        if ((m.subtype === 'init' || m.subtype === 'status') && m.permissionMode) this.unfree = m.permissionMode === 'default' && !this.tools.asks?.();
        if (m.subtype === 'status' && m.permissionMode) break;
        if (m.subtype !== 'init') return;
        this.model = m.model;
        this.account = m.apiKeySource === 'none' || m.apiKeySource === 'oauth' ? 'plan' : 'key';
        void this.run?.query?.supportedModels?.().then((all) => {
          this.tools.models?.keep(all.map((x) => ({ value: x.value, name: x.displayName, about: x.description, ...(x.resolvedModel ? { full: x.resolvedModel } : {}), ...(x.supportedEffortLevels?.length ? { efforts: x.supportedEffortLevels } : {}) })));
          this.touch();
        }).catch(() => undefined);
        break;
      case 'stream_event': {
        if (m.parent_tool_use_id) return;
        const e = m.event;
        if (e.type !== 'content_block_delta' || e.delta.type !== 'text_delta') return;
        this.t = { ...this.t, live: this.t.live + e.delta.text };
        if (!this.tools.wrote) break;
        this.tools.wrote(this.info.id, this.live);
        return;
      }
      case 'rate_limit_event': {
        const r = m.rate_limit_info;
        if ((this.info.agent ?? 'claude') === 'claude') this.tools.room?.(r);
        if (r.status !== 'rejected' || r.isUsingOverage) return;
        this.limitAt = r.resetsAt === undefined ? undefined : r.resetsAt < 1e12 ? r.resetsAt * 1000 : r.resetsAt;
        this.failure = this.limit();
        this.tools.spent?.(this.info.agent ?? 'claude', this.limitAt);
        return;
      }
      case 'assistant':
        // this one never says what it read, so it has it once it goes on
        if (!('unheard' in m) && !m.parent_tool_use_id && !this.underway.tells && this.underway.size) this.underway.clear();
        if (!('unheard' in m) && this.opening) { this.opening = ''; this.keepUnheard(); }
        if (!('unheard' in m) && !this.underway.size) { this.unheard = null; delete this.info.unheard; }
        if (m.error) {
          this.failure = m.error === 'rate_limit' ? this.limit()
            : m.error === 'authentication_failed' ? { kind: 'signin' }
              : (m.error as string) === 'hooks' ? { kind: 'hooks' }
                : endedBy(saidBy(m));
          return; // shown as the question above the chat, not as something the agent said
        }
        if (!m.parent_tool_use_id && !('unheard' in m) && this.briefed) delete this.info.onward;
        this.t = applyLine(this.t, m, this.running);
        if (!m.parent_tool_use_id) this.lastSaid = saidBy(m) || this.lastSaid;
        break;
      case 'user':
        if ('isReplay' in m && m.isReplay) {
          const w = m.uuid && this.underway.read(m.uuid);
          if (w) { this.midway(w.words); this.keepUnheard(); }
          return;
        }
        // The words the person sent are in the timeline already; only results of tools come from here.
        if (Array.isArray(m.message.content)) {
          const results = m.message.content.filter((b) => b.type === 'tool_result');
          const before = this.t;
          if (heldForYes(results)) this.info.due = this.t.stages.includes('commit') ? 'push' : 'commit';
          const began = results.flatMap((b) => { const call = b.type === 'tool_result' && this.running.get(b.tool_use_id); return call && (call.edits || call.ran) ? [call.at] : []; });
          const paths = new Map([...this.running].flatMap(([id, c]) => (/\.(?:png|jpe?g|webp)$/i.test(c.path) && !isPointed(c.path) ? [[id, resolve(this.cwd, c.path)] as const] : [])));
          this.t = applyLine(before, { ...m, message: { content: results } }, this.running);
          if (began.length) { this.stirred = true; this.ranSince = true; }
          for (const b of results) { const path = b.type === 'tool_result' && !b.is_error && before !== this.t ? paths.get(b.tool_use_id) : ''; if (path) this.ownShot = Math.max(this.ownShot, statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0); }
          if (began.length) this.tools.worked?.(this.info, Math.min(...began));
          this.offers.takeBrief();
          this.builders.checked(before);
          void this.handover.prove(before);
          this.enough();
          void this.look();
        }
        break;
      case 'result':
        this.ended(m);
        break;
      default:
        return;
    }
    this.touch();
  }

  /** The same mistake three times in a row: it stops by itself, because more tries only cost time and plan. */
  private enough() {
    const what = stuckOn(this.t);
    if (!what || this.failure || !this.run) return;
    this.failure = { kind: 'stuck', what };
    // these tries were stopped: what goes on after that, such as a helper, gets three of its own
    this.t = { ...this.t, fails: {} };
    void this.run.query?.interrupt().catch(() => undefined);
  }

  private ended(m: Extract<SDKMessage, { type: 'result' }>) {
    // a helper works on after it, and still waits for its answer
    this.dropPending('The turn ended.', true);
    const { afterStop } = this;
    this.afterStop = null;
    if (afterStop?.length) {
      // Stop was pressed to be heard: what they said goes first, and it waits after that
      this.failure = null;
      this.t = cut(this.t);
      this.underway.mark(afterStop);
      this.info.state = 'quiet';
      this.send(withStopped(afterStop.map((w) => w.text).join('\n\n')), true);
      // those words are from before the Stop, so after the answer to them still nothing starts by itself
      this.info.halted = true;
      return;
    }
    // the talk had stopped already, and this is only a helper that ends: why it stopped, and the way out, stay
    if (this.trouble && !this.failure) return;
    if (m.is_error && this.failure === null && m.subtype !== 'success') {
      this.failure = endedBy(m.errors.join('\n'));
    }
    if ((m.is_error || this.failure?.kind === 'stuck') && this.failure) { const { failure } = this; this.failure = null; this.halt(failure); return; }
    this.failure = null;
    const before = this.t;
    this.t = cut(hearAfar(before, [this.cwd, ...(before.went ?? []).map((w) => resolve(this.cwd, w))], this.checking));
    if (before.afar && this.t.asOf) void this.handover.prove(before);
    // it goes on by itself with what the person said meanwhile
    if (this.underway.tells && this.underway.size) return;
    if (!this.glance()) this.rest();
  }

  /** Before work is handed over: when something new can be seen, the agent gets a picture of it first. Nothing else costs anything. */
  private glance(): boolean {
    const { see } = this.tools, at = openLine(this.lastSaid);
    this.unglance();
    if (at) this.handedAt = { url: at, topic: this.topic };
    // while it waits for its time nothing is said to it, so the picture comes after that
    if (!see || !this.stirred || this.info.wakeAt || this.info.halted || this.spiking || (this.t.stages.includes('commit') && !this.info.beside)) return false;
    // the app stands beside a first version, and Claude looks at it itself before it is done
    if (this.playing && (this.info.agent ?? 'claude') === 'claude') return false;
    this.stirred = false;
    const stop = this.glancing = new AbortController();
    this.info.glancing = true;
    void see.after(this.info, { topic: this.topic, url: this.liveUrl, known: this.round, shot: this.ownShot }, stop.signal).catch((e) => { console.error('Cairvio could not take a picture of the app:', e instanceof Error ? e.message : e); return null; }).then((got) => {
      if (this.glancing !== stop) return;
      this.glancing = null;
      delete this.info.glancing;
      if (!got || !this.shows(got)) this.rest();
      this.touch();
    });
    return true;
  }
  /** The pictures since the person's last words. */
  private get round() { const it = this.t.items.findLast((x) => x.kind === 'seen' || x.kind === 'you'); return it?.kind === 'seen' ? it.looks.map((l) => l.id) : []; }
  /** Something came first. The change is still new, so it gets its picture later. */
  private unglance() { if (this.glancing) this.stirred = true; this.glancing?.abort(); this.glancing = null; delete this.info.glancing; }

  /** Puts a picture on the timeline, and has the agent look at it. False when it had its turns: then only the person does. */
  private shows(got: Shown): boolean {
    const asks = this.glances < MOST_LOOKS;
    const before = this.round.at(-1);
    this.t = withSeen(this.t, { ...got.seen, state: asks ? 'looking' : 'shown', ...(asks || !before ? {} : { after: before }) });
    this.keepLooks();
    if (!asks) return false;
    this.glances++;
    // a repair that asks nothing leaves the question of the hand-over standing
    if (!this.offered || askFrom(this.lastSaid, '')) this.offered = this.lastSaid;
    this.send(lookAtIt(got), false);
    return true;
  }
  private keepLooks() {
    const now = this.t.items.flatMap((it) => (it.kind === 'seen' ? it.looks : []));
    if (now.length) this.info.seen = [...(this.info.seen ?? []).filter((l) => !now.some((n) => n.id === l.id)), ...now].sort((a, b) => a.at - b.at).slice(-KEPT_LOOKS);
  }
  /** The agent's own saved session knows only which pictures it was sent; the rest about them is kept here. */
  private withLooks(t: Timeline): Timeline {
    const known = new Map((this.info.seen ?? []).map((l) => [l.id, l]));
    const items = t.items.flatMap((it): Item[] => {
      if (it.kind !== 'seen') return [it];
      const looks = it.looks.flatMap((l) => { const k = known.get(l.id); known.delete(l.id); return k ? [{ ...k, state: l.state === 'looking' ? 'shown' as const : l.state }] : []; });
      return looks.length ? [{ ...it, looks }] : [];
    });
    // the agent was never sent the last one of a round that had them all
    return { ...t, items: items.map((it) => (it.kind === 'seen' ? { ...it, looks: [...it.looks, ...[...known.values()].filter((l) => l.after === it.looks.at(-1)!.id)] } : it)) };
  }

  /** The agent stopped, and it is the person's turn. */
  private rest() {
    // what it says about the picture asks nothing new, so the question of its hand-over still stands
    if (this.offered && !askFrom(this.lastSaid, '')) this.lastSaid = this.offered;
    this.offered = '';
    const { standing } = this;
    // without a folder of its own nobody can tell what a command did
    const back = standing && !askFrom(this.lastSaid, '') && standing.edits === this.t.edits && standing.key === this.work.changeKey() && (standing.key || !this.ranSince) && standing.stages === this.t.stages.length;
    if (back) this.lastSaid = standing.said;
    if (back) this.info.stands = { said: standing.said, key: standing.key, ...(this.answered.length ? { answered: this.answered } : {}) }; else delete this.info.stands;
    if (!back) this.answered = [];
    this.standing = null;
    this.more = false;
    const left = lookingAt(this.t);
    if (left) this.t = { ...this.t, items: this.t.items.map((it) => (it.kind === 'seen' ? { ...it, looks: it.looks.map((l) => (l.id === left.id ? { ...l, state: 'shown' as const } : l)) } : it)) };
    this.keepLooks();
    const asked = askFrom(this.lastSaid, this.nextId()), offers = asked?.kind === 'reply' ? asked.choices.map((c) => c.key) : [];
    if (offers.some(givesOver)) delete this.info.halfway;
    if (this.work.planned && offers.some(givesOver)) this.info.due = 'commit'; else if (offers.includes('push')) this.info.due = 'push';
    this.closing = this.withCommit(asked);
    this.restored = back && this.closing ? { id: this.closing.id, key: standing.key } : null;
    this.offers.takeCards();
    this.handed = true;
    if (this.info.second?.repair === 'busy') { const { repair: _repair, ...done } = this.info.second; this.info.second = done; }
    // a helper that ends doesn't change that it goes on later
    if (this.info.wakeAt) this.later(this.info.wakeAt); else this.info.state = 'quiet';
    this.offers.takeWanted();
    this.offers.takeBrief();
    this.offers.takeDecided();
    if (this.tools.notes) this.tools.likes?.heard(this.info, this.offers.typed, join(this.tools.notes, this.info.id));
    void this.heeds.placed();
    void this.vows.promise();
    if (!this.info.halted) this.takeLegs();
    // One last look, so the card shows what is there now that the agent stopped.
    if (this.lookAgain) { clearTimeout(this.lookAgain); this.lookAgain = null; }
    void this.look();
    this.handover.afterRest();
  }

  private limit(): Trouble { return { kind: 'limit', ...(this.limitAt ? { resetsAt: this.limitAt } : {}) }; }

  private halt(trouble: Trouble) {
    this.dropPending('The session stopped.');
    this.underway.clear();
    this.behind.clear();
    if (this.afterStop?.length) { this.untold = this.afterStop.map((w) => w.text).join('\n\n'); this.afterStop = null; }
    this.more = false;
    // the person let it go on at a time: what ends before that changes nothing about it
    if (this.info.wakeAt) { this.t = cut(this.t); this.later((trouble.kind === 'limit' && trouble.resetsAt) || this.info.wakeAt); return; }
    this.t = add(cut(this.t), { id: `t${this.nextId()}`, kind: 'trouble', trouble, by: this.info.agent ?? 'claude' });
    this.trouble = trouble;
    if (this.info.unheard) this.info.unheard = { ...this.info.unheard, why: trouble };
    this.becomes('needs-you');
  }

  /** The agents that can take the work over now: nothing runs, no step waits for an answer, and there is something to go on with. */
  private get free(): Agent[] {
    if (this.busy || this.helped.length || this.info.state === 'working' || this.info.state === 'waiting' || this.pending.length || this.looks.checking || !this.tools.notes || !this.t.items.length) return [];
    return this.tools.others ? this.tools.others() : [this.tools.other?.()?.agent].filter((a): a is Agent => Boolean(a));
  }
  /** The person lets another agent go on, from the message box. */
  giveOver(agent?: Agent) {
    if (!this.free.length) throw Error('It is still busy. Stop it first, or wait until it is done.');
    if (agent !== undefined && !this.free.includes(agent)) throw Error('That agent isn’t on this computer.');
    this.handOver(agent);
  }

  /** Another agent takes the work over, in the same session. The first one keeps its own part of the conversation. */
  private handOver(agent?: Agent) {
    const next = this.tools.other?.(agent);
    const { notes } = this.tools;
    if (!next || !notes) return;
    const { trouble, unheard, run } = this;
    const from = this.info.agent ?? 'claude';
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
    this.running = new Map();
    this.endPart();
    this.tools = next.tools;
    delete this.info.onward;
    // the model of the first one means nothing to the other
    if (next.wants) this.info.wants = next.wants; else delete this.info.wants;
    if (next.effort) this.info.effort = next.effort; else delete this.info.effort;
    this.builders.pick(false);
    if (next.agent === 'claude') delete this.info.agent; else this.info.agent = next.agent;
    delete this.model;
    delete this.account;
    this.t = add(cut(this.t), { id: this.nextId(), kind: 'hands', from, to: next.agent });
    // nothing was done yet, so the other one simply gets the same words
    const missed = unheard && unheard.text !== GO_ON ? unheard : null;
    if (missed && !oldYes(missed) && !this.t.items.some((it) => it.kind === 'work')) { this.send(missed.text, missed.person); return; }
    const folder = join(notes, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `handed-${this.now()}.json`);
    const steps = this.t.items.flatMap((it) => (it.kind === 'work' ? it.steps : [])).slice(-40).map((s) => `${WORDS[s.kind][0]}: ${s.label}${s.state === 'failed' ? ' (did not work)' : ''}`);
    writeFileSync(file, JSON.stringify({
      whatWasAsked: this.work.request, sessionFolder: this.t.topics.at(-1) ?? 'none yet', reached: this.t.stages,
      changedFiles: (this.info.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files.map((f) => f.path))), lastSteps: steps, lastWords: this.lastSaid,
      ...(trouble ? { whyItStopped: trouble } : {}),
      // with the files that came along, like the remarks the person picked
      // after a restart too: here it is only something to read, so it never counts as a yes
      ...(missed ? { notHeardYet: missed.text } : {}),
    }, null, 2));
    const words = `${this.info.card ? `/work ${this.info.card} ` : ''}${TAKE(NAMES[from].short)}${trouble?.kind === 'stuck' ? ' Find out first why it keeps failing.' : ''}${missed?.person ? `\n\nWhat ${NAMES[from].short} didn’t hear anymore: ${withoutPointed(missed.text)}` : ''}`;
    this.press(words);
    this.t = youSaid(this.t, words);
    this.send(withHanded(words, file), true);
  }

  /** Says once more what the agent never heard, or lets it go on. */
  private again(byItself = false) {
    const { notes } = this.tools, unheard = this.unheard && { ...this.unheard, person: this.unheard.person && !byItself };
    if (unheard && oldYes(unheard)) {
      if (!notes) { this.send(GO_ON, false); return; }
      const folder = join(notes, this.info.id), file = join(folder, `handed-${this.now()}.json`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, JSON.stringify({ notHeardYet: unheard.text }, null, 2));
      this.send(withHanded(GO_ON, file), false);
      return;
    }
    // it ended before it got what they said at Stop
    const { untold } = this;
    if (!unheard && untold && !byItself && !holdsYes(untold)) { this.send(untold, true); return; }
    if (unheard) this.untold = null;
    this.send(unheard?.text ?? GO_ON, unheard?.person ?? false);
  }

  private async recover(key: string) {
    if (key === 'hand' || key.startsWith('hand:')) { this.handOver(key.startsWith('hand:') ? key.slice(5) as Agent : undefined); return; }
    if (key === 'cause') { this.say(CAUSE, [], true); return; }
    if (key === 'terminal') { this.tools.terminal?.(this.info); return; }
    if (key === 'hold') {
      const { trouble } = this;
      // pressed twice, or gone on meanwhile: then there is nothing to start again
      const held = await this.tools.hold?.().catch(() => false);
      if (this.trouble !== trouble) return;
      if (!held) { this.trouble = { kind: 'hooks', tried: true }; this.touch(); return; }
    }
    if (key === 'hold' || (key === 'go-on' && (this.trouble?.kind === 'hooks' || this.trouble?.kind === 'signin'))) {
      // a fresh start of the agent reads what the person approved meanwhile, and gets the same words again
      this.run?.inbox.close();
      this.run = null;
      this.again();
    } else if (key === 'go-on') this.again();
    if (key === 'later' && this.trouble?.kind === 'limit' && this.trouble.resetsAt) {
      const { resetsAt } = this.trouble;
      this.trouble = null;
      this.later(resetsAt);
      this.touch();
    }
    if (key === 'sign-in' && await this.tools.signIn()) this.signedIn();
  }
  /** They signed in, here or anywhere else in the window: what waited for that goes on. */
  signedIn() {
    if (this.trouble?.kind !== 'signin') return;
    // The old process still holds the old sign-in.
    const { run } = this;
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
    this.again();
  }

  /** It goes on by itself then. Only the person ends that: with a message, or with Stop. */
  private later(at: number) {
    this.info.wakeAt = at;
    this.becomes('waiting');
    this.sleepUntil(at);
  }
  private sleepUntil(at: number) {
    if (this.timer) clearTimeout(this.timer);
    const left = at - this.now();
    this.timer = setTimeout(() => { if (at > this.now()) this.sleepUntil(at); else void this.wakeUp(); }, wait(Math.max(left, 0) + 1000));
    this.timer.unref?.();
  }

  /** The time it would go on by itself counts no more. */
  private awake() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    delete this.info.wakeAt;
  }

  /** Reads the earlier conversation back before it goes on: once new steps are in, it can't be put above them anymore. */
  private async wakeUp() {
    const { closes } = this;
    await this.load();
    if (this.closes !== closes) return;
    // the question of a helper stays open meanwhile, and one about a step goes first (afterPending)
    if (this.info.state === 'waiting' || (this.under === 'waiting' && this.pending.length && this.pending.every((p) => p.tool === ASK_TOOL))) this.again(true);
  }

  private mayUse(tool: string, input: Record<string, unknown>, o: Parameters<CanUseTool>[2]): Promise<PermissionResult> {
    // its suggestion, what its work becomes, its cards, the brief and what it heard are only read here, so writing one down is no question for the person; Codex calls every change an edit
    const file = String(input.file_path);
    // the hook does this for Claude; the others name every file of one change here
    const shut = tool === 'Write' || tool === 'Edit' ? file.split('\n').map((f) => this.tools.held?.(f)).find(Boolean) : null;
    if (shut) return Promise.resolve({ behavior: 'deny', message: shut });
    if ((tool === 'Write' || tool === 'Edit') && this.tools.notes && ([WANTED_FILE, BECOMES_FILE, HEARD_FILE, BRIEF_FILE, DECIDED_FILE, CARDS_FILE, READY_FILE].some((f) => file === this.offers.own(f)) || (isPiece(basename(file)) && file === this.offers.own(basename(file)))) && isPlain(file)) return Promise.resolve({ behavior: 'allow', updatedInput: input });
    // a yes to a call that auto mode couldn't check, or that may not be remembered, counts for that call only
    const always = o.autoModeUnchecked || o.suppressAlwaysAllowRule ? undefined : o.suggestions;
    if (always && this.agreed.covers(always)) return Promise.resolve({ behavior: 'allow', updatedInput: input, updatedPermissions: always });
    return new Promise((settle) => {
      const p: Pending = { tool, input, step: o.toolUseID, settle, answers: {}, question: this.questionFor(tool, input, Boolean(always?.length), 0, this.tools.asks?.() ? undefined : o.decisionReason), ...(always ? { suggestions: always } : {}) };
      this.pending.push(p);
      o.signal.addEventListener('abort', () => {
        if (!this.pending.includes(p)) return;
        this.pending = this.pending.filter((x) => x !== p);
        settle({ behavior: 'deny', message: 'Cancelled.' });
        this.afterPending();
      });
      if (this.pending.length === 1) this.under = this.info.state;
      this.info.state = 'needs-you';
      this.touch();
    });
  }

  /** Waits for the person's yes or no to a card in the middle of the work. */
  private askPerson(question: Question, signal: AbortSignal, step?: string): Promise<PermissionResult> {
    return new Promise((settle) => {
      const p: Pending = { tool: ASK_TOOL, input: {}, settle, answers: {}, question, ...(step ? { step } : {}) };
      this.pending.push(p);
      signal.addEventListener('abort', () => { if (this.pending.includes(p)) this.finish(p, { behavior: 'deny', message: 'Cancelled.' }); });
      if (this.pending.length === 1) this.under = this.info.state;
      this.info.state = 'needs-you';
      this.touch();
    });
  }

  /** The agent misses something. A yes makes it or switches it on for this project, and the agent goes on in this talk. */
  private async askTool(run: Run, box: Toolbox, a: Asked, signal: AbortSignal): Promise<string> {
    // two helpers can miss the same thing at once: the person answers one time, for both
    const key = a.use || (a.have ? `have ${a.have.toLowerCase()}` : folderOf(String(a.make?.name)));
    for (let first; (first = this.asking.get(key));) {
      const said = await first;
      if (signal.aborted || this.run !== run) throw Error('Cancelled.');
      if (said !== null) return alsoSaid(said);
    }
    const mine = this.askOnce(run, box, a, signal);
    const told = mine.then((said) => (signal.aborted ? null : said), () => null).finally(() => { this.asking.delete(key); });
    this.asking.set(key, told);
    return mine;
  }
  /** Starts a drawing for this work in the editor for it. The person picks one in the talk, like with the ways a card can look. */
  private drawFor(run: Run, box: Toolbox, kind: Draws, words: string): string {
    if (this.run !== run || this.t.stages.includes('commit')) throw Error('This work is over.');
    const now = this.info.concepts;
    // three ways for an open plan wait too; after the yes to that plan nobody has to pick one anymore
    const open = now && !now.picked && (now.by || this.t.items.some((it) => it.kind === 'plan' && it.state === 'open'));
    if (open && (box.waits?.(now.drawing) ?? true)) throw Error('One drawing waits for the person already. Go on when they picked it.');
    const asked = words.trim().slice(0, 4000);
    if (!asked) throw Error('Say in "words" what to make.');
    this.info.concepts = { drawing: box.draw!(this.info.project, this.info.id, kind, asked), by: 'agent', asked };
    this.touch();
    return nowDraws;
  }
  private async askOnce(run: Run, box: Toolbox, a: Asked, signal: AbortSignal): Promise<string> {
    const { project } = this.info, used = a.use && !a.make ? a.use : '';
    // looking takes a moment, and the person can have pressed Stop or closed the talk in it
    const still = () => { if (signal.aborted || this.run !== run) throw Error('Cancelled.'); };
    if (this.nos >= MOST_NO) return 'They said no more than once in this talk. Go on with what is there.';
    if (used) holding(used);
    try {
      let ready = await box.ready(project);
      still();
      if (ready.plugins.some((p) => p.name === used && p.state === 'on')) return `${used} is on here already. ${await this.nowUsing(run, used, ready.plugins, [])}`;
      // only a copy, and still off: so the person sees what it can do before their yes
      if (ready.free.some((f) => f.name === used && f.added === 'no')) { laid(used); await box.lay(project, used); ready = await box.ready(project); still(); }
      const ask = askOf(a, ready);
      if (ask.what === 'have' ? box.refused(project).includes(`${HAD}${ask.name}`) : ask.what !== 'use' && box.refused(project).some((n) => alikeName(n, ask.name))) return ask.what === 'have' ? ANEW : WITHOUT;
      if (ask.what === 'have') { Object.assign(ask, await box.terms?.(ask.plugin!, project).catch(() => undefined)); still(); }
      const title = ask.what === 'have' ? `You already have “${ask.name}” in ${ask.app}. Use that one?` : ask.what === 'use' ? `Use “${ask.name}” in this project?` : `Make “${ask.name}” for this project?`;
      const r = await this.askPerson({ kind: 'tool', id: this.nextId(), title, ask, choices: [{ key: 'no', label: ask.what === 'have' ? 'Make a new one' : 'Go on without it' }, { key: 'yes', label: ask.what === 'have' ? 'Use that one' : ask.what === 'use' ? 'Use it' : 'Make it', main: true }] }, signal);
      if (r.behavior !== 'allow') {
        if (r.message !== WITHOUT) return r.message;
        // a no to this is a yes to building it here, so it doesn't count as one
        if (ask.what === 'have') { box.refuse(project, `${HAD}${ask.name}`); return ANEW; }
        this.nos++;
        if (ask.what !== 'use') box.refuse(project, ask.name);
        return WITHOUT;
      }
      if (ask.what === 'have') {
        const lent = await box.lend?.(ask.plugin!, this.info.id).catch(() => undefined);
        still();
        return lent?.files.length ? nowHave(ask, lent.files, lent.terms) : 'They said yes, but its files could not be read. Say so in one sentence, and build it here.';
      }
      if (ask.what !== 'use') return nowMake(ask, this.offers.own(`plugin-${folderOf(ask.name)}`));
      still();
      await box.on(project, ask.plugin!, ask.print!, this.info.id);
      // it is on now, whatever goes wrong after this
      try { return await this.nowUsing(run, ask.plugin!, (await box.ready(project)).plugins, ask.needs); } catch { this.renew(); return `They said yes, and ${ask.plugin} is on in this project. It could not be given to this talk yet: it comes with the person's next words. Go on with what you have, and say so.`; }
    } finally { if (used && letGo(used)) await box.away(project, used).catch(() => undefined); }
  }

  /** Gives the running agent the tools of the plugins that are on now, and says what came with this one. */
  private async nowUsing(run: Run, name: string, plugins: Plugin[], needs: string[]): Promise<string> {
    const p = plugins.find((x) => x.name === name)!;
    const { tools, failed } = p.tools.length ? await this.retool(run) : { tools: [], failed: [] };
    const start = `${name}-`.replace(/[^\w-]/g, '-');
    return nowOn(p, tools.filter((t) => t.startsWith(start)), failed, needs);
  }
  private async retool(run: Run): Promise<{ tools: string[]; failed: string[] }> {
    const own = await this.tools.plugins?.(this.cwd);
    if (!own || !run.query?.setMcpServers) return { tools: [], failed: [] };
    const r = await run.query.setMcpServers({ ...own.servers, ...run.mine });
    return { tools: Object.keys(own.servers), failed: Object.entries(r?.errors ?? {}).filter(([n]) => n in own.servers).map(([n, why]) => `${n}: ${line1(why)}`) };
  }

  private questionFor(tool: string, input: Record<string, unknown>, canAlways: boolean, nth = 0, reason?: string): Question {
    const why = typeof input.why === 'string' && input.why ? input.why : reason;
    const id = this.nextId();
    const asks = input.questions as Ask[] | undefined;
    const ask = tool === 'AskUserQuestion' ? asks?.[nth] : undefined;
    if (ask) {
      return {
        kind: 'pick', id, title: ask.question, many: Boolean(ask.multiSelect), nth: nth + 1, of: asks!.length,
        choices: ask.options.map((c) => ({ key: c.label, label: c.label, ...(c.description ? { hint: c.description } : {}) })),
      };
    }
    if (tool === 'ExitPlanMode') {
      return {
        kind: 'plan', id, title: 'Is this the plan?', plan: typeof input.plan === 'string' ? input.plan : '',
        choices: [{ key: 'no', label: 'Not yet' }, { key: 'yes', label: 'Yes, build it', main: true }],
      };
    }
    const s = stepFor('', tool, input);
    const title = { app: 'May it use your app?', change: 'May it change this file?', run: 'May it run this?', web: 'May it look this up?', read: 'May it read this file?', search: 'May it search here?', helper: 'May it send a helper?', other: `May it use ${s.label}?` }[s.kind];
    const choices: Choice[] = [{ key: 'no', label: 'No' }];
    if (canAlways) choices.push({ key: 'always', label: 'Yes, and don’t ask again' });
    choices.push({ key: 'yes', label: 'Yes', main: true });
    return { kind: 'allow', id, title, detail: goesAlong(tool, input, s), ...(why ? { why: why.slice(0, 300) } : {}), choices };
  }

  private settle(p: Pending, keys: string[]) {
    const q = p.question;
    if (q.kind === 'pick') {
      if (!keys.length) return;
      p.answers[q.title] = keys.join(', ');
      if (keys.some((k) => !q.choices.some((c) => c.key === k))) this.info.said = '';
      if (q.nth < q.of) { p.question = this.questionFor(p.tool, p.input, false, q.nth); this.touch(); return; }
      this.t = youSaid(this.t, Object.values(p.answers).join('\n'));
      this.offers.chose(Object.entries(p.answers).map(([asked, said]) => ({ asked, said })));
      this.finish(p, { behavior: 'allow', updatedInput: { ...p.input, answers: p.answers } });
      return;
    }
    const key = keys[0];
    if (q.kind === 'tool') { if (key === 'yes') this.finish(p, { behavior: 'allow' }); else if (key === 'no') this.finish(p, { behavior: 'deny', message: WITHOUT }); return; }
    if (q.kind === 'allow' && p.step && (key === 'yes' || key === 'always' || key === 'no')) this.info.answered = Object.fromEntries([...Object.entries(this.info.answered ?? {}), [p.step, key]].slice(-MOST_ANSWERED));
    if (key === 'no') this.finish(p, { behavior: 'deny', message: q.kind === 'plan' ? 'Not yet. Ask what should change in the plan.' : 'The person said no. Ask what they want instead, and do not try another way to do the same.' });
    else if (key === 'always') { this.agreed.add(p.suggestions ?? []); this.finish(p, { behavior: 'allow', updatedInput: p.input, ...(p.suggestions ? { updatedPermissions: p.suggestions } : {}) }); }
    else if (key === 'yes') this.finish(p, { behavior: 'allow', updatedInput: p.input });
  }

  private finish(p: Pending, r: PermissionResult) {
    if (this.run && p.tool === 'ExitPlanMode') this.run.planning = r.behavior !== 'allow';
    this.pending = this.pending.filter((x) => x !== p);
    // an answer after a Stop lets it go on, just like new words
    if (r.behavior === 'allow') delete this.info.halted;
    p.settle(r);
    this.afterPending();
  }

  private afterPending() {
    if (!this.pending.length && this.info.state === 'needs-you') this.info.state = this.under;
    if (this.under === 'waiting' && (this.info.wakeAt ?? Infinity) <= this.now()) void this.wakeUp();
    // an engine that came in meanwhile waited for the answer
    if (!this.pending.length && this.under !== 'working' && !this.info.halted) this.takeLegs();
    this.touch();
  }
  /** The open question goes away unanswered. When it was a helper's, the talk itself stood still already. */
  private uncover() { if (this.pending.length && this.under !== 'working') this.info.state = this.under; }
  /** What it is now, or once the open question is answered. */
  private becomes(state: SessionInfo['state']) {
    this.under = state;
    this.info.state = this.pending.length ? 'needs-you' : state;
  }

  /** `asks`: a question for a plugin stays. Its agent takes it back itself when it stops. */
  private dropPending(message: string, asks = false) {
    const all = this.pending.filter((p) => !asks || p.tool !== ASK_TOOL);
    this.pending = this.pending.filter((p) => !all.includes(p));
    for (const p of all) p.settle({ behavior: 'deny', message });
  }

  private troubleQuestion(t: Trouble): Question {
    const id = `trouble-${t.kind}-${this.asked}`;
    const { short, full } = NAMES[this.info.agent ?? 'claude'];
    const go: Choice = { key: 'go-on', label: 'Go on', main: true };
    // only where this agent can't go on at all; anywhere else the person finds the other ones in the message box
    const hand: Choice[] = (this.tools.others ? this.tools.others() : [this.tools.other?.()?.agent].filter((a): a is Agent => Boolean(a))).map((a) => ({ key: `hand:${a}`, label: `Go on with ${NAMES[a].short}` }));
    switch (t.kind) {
      case 'limit': return {
        kind: 'trouble', id, title: `Your ${short} plan is used up for now`, detail: 'Everything so far is saved.',
        choices: t.resetsAt ? [{ key: 'go-on', label: 'Try now' }, ...hand, { key: 'later', label: `Go on by itself at ${clock(t.resetsAt, this.now())}`, main: true }] : [...hand, { ...go, label: 'Try again' }],
      };
      case 'signin': return { kind: 'trouble', id, title: `${short} needs you to sign in`, detail: `You sign in on ${short}’s own page. This program never sees your password.`, ...((this.info.agent ?? 'claude') === 'claude' ? { account: true as const } : {}), choices: [...(NEWER.includes(this.info.agent ?? 'claude') ? [{ key: 'go-on', label: 'Try again' }] : []), ...hand, { key: 'sign-in', label: 'Sign in', main: true }] };
      case 'hooks': return this.info.agent === 'pi' ? {
        kind: 'trouble', id, title: 'Cairvio’s own part didn’t start in Pi', detail: 'Without it saving would not wait for your yes, so nothing was started.', choices: [...hand, { ...go, label: 'Try again' }],
      } : NEWER.includes(this.info.agent ?? 'claude') ? {
        kind: 'trouble', id, title: `${full} has no stop points here yet`,
        detail: `Until it does, saving would not wait for your yes, so nothing was started. Cairvio can put them in ${full}’s own folder on this computer. They only do something in projects that use Cairvio.${t.tried ? ' That didn’t work just now: its settings there can’t be read, or its hooks are switched off. “Is everything set up right?” under How it goes says which.' : ''}`,
        choices: [...hand, { key: 'go-on', label: 'Check again' }, { key: 'hold', label: 'Switch them on', main: true }],
      } : {
        kind: 'trouble', id, title: `${full} doesn’t follow Cairvio’s stop points here yet`,
        detail: `Until you approve them, saving would not wait for your yes. Only you can do that: open ${full}, type “/hooks”, press Enter and approve what it lists. Then check again. Nothing to approve there? Then one is missing, and “Is everything set up right?” under How it goes says which.`,
        choices: [...hand, { key: 'go-on', label: 'Check again' }, { key: 'terminal', label: `Open ${full}`, main: true }],
      };
      case 'offline': return { kind: 'trouble', id, title: `No connection to ${short}`, detail: `Everything so far is saved.${this.info.agent === 'pi' || this.info.agent === 'opencode' ? ' Does it use a model on this computer? Then turn that on first, under Settings, Agents.' : ''}`, choices: [{ ...go, label: 'Try again' }] };
      case 'stopped': return { kind: 'trouble', id, ...((this.info.agent ?? 'claude') === 'claude' ? { account: true as const } : {}), title: 'It stopped halfway', detail: 'What was finished is still there. It checks that first.', choices: [go] };
      case 'stuck': return { kind: 'trouble', id, title: 'It keeps hitting the same mistake', detail: `“${t.what}” failed three times in a row, so it stopped. More tries only cost you time.`, choices: [{ key: 'go-on', label: 'Let it try again' }, { key: 'cause', label: 'Find the cause first', main: true }] };
    }
  }

  private readonly shelved = new Set<string>();

  /** Keeps what it made, each thing once. */
  private collect() {
    const now = madeOf(this.t.items, this.t.album);
    if (!now.length) return;
    for (const m of now) {
      if (this.shelved.has(m.id) || m.kind === 'link') continue;
      this.shelved.add(m.id);
      this.tools.shelve?.(this.info.id, m.id, this.thing(m.id));
    }
    this.info.made = together(this.info.made, now);
  }

  /** `known`: from before the talk was read back. It leaves out what helpers did, so what was known stays; the code of an ended try-out is gone, and the work from before it isn't. */
  private keepLoose(known?: Pick<SessionInfo, 'loose' | 'ran'>) {
    if (this.t.since) this.info.since = true; else if (this.info.since) this.t = { ...this.t, since: true };
    if (this.t.places !== this.placedAt) { this.placedAt = this.t.places; this.info.places = [...new Set([...(this.info.places ?? []), ...(this.t.places ?? []).flatMap((p) => { if (this.found.has(p)) return []; this.found.add(p); return p === UNSURE ? [p] : repoAt(this.info.project, p); })])]; }
    const ended = Boolean(this.info.spike?.end);
    if (ended && !this.triedOut) { this.t = { ...this.t, loose: false, ran: false, ...this.t.before }; }
    this.triedOut = ended;
    for (const k of ['loose', 'ran'] as const) {
      if (known) this.t = { ...this.t, [k]: Boolean(known[k] || (ended ? this.t.before : this.t)?.[k]) };
      if (this.t[k]) this.info[k] = true; else if (this.t[k] === false) delete this.info[k];
    }
  }
  private placedAt: string[] | undefined;
  private found = new Set<string>();
  /** Looks again where its work is: a folder can have become a repo since. */
  placesNow() { this.placedAt = undefined; this.found.clear(); this.keepLoose(); }
  /** The idea it tried has ended. */
  private triedOut = false;

  private touch() {
    if (this.left) return;
    // Before the timeline is read back it knows no stages; after a run of the checks an empty list means they are not green anymore.
    if (this.t.stages.length || this.t.items.some((it) => it.kind === 'checks')) this.info.stages = this.t.stages;
    if (this.trouble) { this.info.broken = true; this.info.halfway = true; } else delete this.info.broken;
    if (this.t.landed) this.info.landed = this.t.landed;
    this.pulls.opened(); this.vows.leavePlan();
    this.keepLoose();
    if (this.kept !== this.t.items) { this.kept = this.t.items; this.collect(); }
    this.info.updated = this.now();
    this.tools.changed(this);
  }
}

const saidBy = (m: Extract<SDKMessage, { type: 'assistant' }>) =>
  m.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

const textIn = (l: Line) => { const c = (l.message as { content?: unknown } | null)?.content; return typeof c === 'string' ? c : Array.isArray(c) ? c.map((b: { text?: unknown }) => (typeof b.text === 'string' ? b.text : '')).join('\n') : ''; };

const lastWords = (lines: Line[]) => {
  const looked = lines.filter((l) => l.type === 'user' && lookedIn(textIn(l))).length;
  const says = (from: Line[]) => from.findLast((l) => l.type === 'assistant' && !l.parent_tool_use_id && saidBy(l as never));
  let last = says(lines);
  // each picture came after a hand-over; when the words after it ask nothing, the ones before it still count
  for (let at = lines.length; last && looked > 0 && !askFrom(saidBy(last as never), '');) {
    at = lines.slice(0, at).findLastIndex((l) => l.type === 'user' && Boolean(textIn(l).trim()));
    if (at < 1 || !lookedIn(textIn(lines[at]!))) break;
    last = says(lines.slice(0, at)) ?? last;
  }
  return last ? saidBy(last as never) : '';
};
