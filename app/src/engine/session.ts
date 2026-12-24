import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { saidInPrompt } from '../../../payload/workflow/scripts/owner-words.mjs';
import type { CanUseTool, Options, PermissionResult, Query, SDKMessage, SDKRateLimitInfo, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Agent, Around, Changes, Choice, Doing, Effect, Example, Examples, Item, LooseRule, Model, Pace, Plugin, Point, Pointed, Promised, PromiseView, Proof, Question, Reach, ReachAsk, Remark, Reuse, Reviewer, SessionInfo, SessionView, Spike, SpikeNote, SpikePlace, Spot, Story, Trouble, TryRun, TryTest, Verdict, Wanted, Guarded, ChatCard } from '../shared/types';
import type { Fact } from './reader';
import { NAMES } from '../shared/agents';
import { Agreed, alarmsIn, serves } from './rest';
import { isPromise } from '../shared/flow';
import { buttonSaid } from '../shared/plain';
import { NO_OTHERS } from '../shared/starting';
import { answersTo, askFrom, asksMore, agreed, plainYes } from './ask';
import { confirming, isAsking } from './confirming';
import { accepted, askedFor, choices, CHOSE, MISSED, differs, open } from './intent';
import { TAKEN_BACK, fromBarText, withDuring, withStopped, withCorrected, withBeside, withChoices, withoutPointed, withHanded, withDrawing, withKept, withMissed, withMusts, withPointed, withRan as withRanFile, withRemarks, withSwap, withWrong, withWeak, isPointed } from './pointed';
import { cameIn } from './legs';
import { asWritten, withAlso, inForce, inSpec, perPromise, promised, sourceOf, unseen, whenSaved } from './promises';
import { CHANGED, pointsOf } from './ways';
import { NO_FILM } from './film';
import { afterRepair, FIX, repairFirst, repairIn } from './second';
import { ofChange, STRONGER, watchedIn, type Watched } from './guards';
import { FIX_TRY, triedAgain } from './trying';
import { again, FIX_RAN, judged, MEANT_RAN, runnable, settled, UNDO_RAN, withRan, withRuns } from './behave';
import type { Pair } from './replay';
import { CLEAR, KEEP, madeHere, type Found } from './reuse';
import { repoAt } from './shut';
import { headOf, isSpike, spikeIn, threwAway } from './spike';
import { openLine } from './live';
import { find, madeOf, together } from './made';
import { judging, lookAtIt, lookedIn, type Shown } from './seen';
import { add, applyLine, cut, empty, withChanges, withEffect, withIntent, withSeen, lookingAt, withoutChanges, withoutReading, withSecond, sentBack, stuckOn, isAsked, PASSED, pictureName, youSaid, type Line, type Running, type Timeline } from './timeline';
import { stepFor, UNSURE, WORDS } from './steps';
import { nameOf } from './changes';
import { answeredKeys, reachLine, reachQuestion, reachWords } from './reach';
import { BRIEF_FILE, briefHint, corrected, CORRECTED, takeBrief } from './brief';
import { HEARD_FILE } from './likes';
import { ownLooks } from './reads';
import { READY_FILE, smallOf } from './atop';
import { asksIfBusy, busyWords, doingNow, Underway, type Waiting } from './midway';
import { CARDS_FILE, cardsHint, LOST, takeCards } from './chatcards';
import { alikeName, isPlain, MOST_WANTED, WANTED_FILE } from './wanted';
import { alsoSaid, ANEW, ASK_TOOL, askOf, type Asked, DRAW_TOOL, type Draws, folderOf, HAD, holding, laid, letGo, MOST_NO, nowDraws, nowHave, nowMake, nowOn, patient, type Toolbox, toolboxHint, toolServer, WITHOUT } from './toolbox';
import { intentOf, tidyFirst, verdict, worseIn } from './verdict';

export type AgentQuery = (p: { prompt: AsyncIterable<SDKUserMessage>; options?: Options }) => Pick<Query, 'interrupt'> & Partial<Pick<Query, 'setPermissionMode' | 'setModel' | 'supportedModels' | 'setMcpServers'>> & { /** Not in its types yet: takes a message back that it didn't read. */ cancelAsyncMessage?: (id: string) => Promise<boolean> } & AsyncIterable<SDKMessage>;

/** What the other agent looks with. `since`: the change it saw last, and what it said about it then. */
export interface Beside { promises: Promised[]; still: string[]; since?: { tree: string; base?: string; remarks: Remark[] }; signal: AbortSignal }
/** How often mistakes go back by themselves before the person decides. */
const MOST_REPAIRS = 2;
const MOST_LATER = 40;

export interface Tools {
  /** Whether the person has a list of who does what. */
  listed?: () => boolean;
  /** Why no agent may write this file now: it is open in a real program. */
  held?: (file: string) => string | null;
  query: AgentQuery;
  history: (agentId: string, project: string) => Promise<Line[]>;
  /** Opens the agent in a terminal of the person's own, in the project. */
  terminal?: (info: SessionInfo) => void;
  /** Opens the agent's own sign-in page; true when the person is signed in afterwards. */
  signIn: () => Promise<boolean>;
  changed: (s: Session) => void;
  /** More of the text that is being written, and nothing else. Without it that counts as a change. */
  wrote?: (id: string, live: string) => void;
  /** Keeps a copy of a picture or plan this session made. */
  shelve?: (session: string, id: string, src: string) => void;
  /** What a session's folder changed since it left main; null when there is nothing to see. */
  look?: (project: string, topic: string, touches: string[]) => Promise<Changes | null>;
  /** The note of a spike, and whether its try-out code is still there. */
  spike?: (project: string, topic: string, was?: SpikePlace) => Promise<{ note?: SpikeNote; folder: boolean; place?: SpikePlace }>;
  /** Reads the change back and lays it beside what was asked. */
  compare?: (project: string, changes: Changes, asked: string, promises: Promised[], known?: Fact[]) => Promise<Point[]>;
  /** The first half of that: what the change does, read without what was asked. */
  facts?: (project: string, changes: Changes) => Promise<Fact[]>;
  /** What this work promises the person, out of its plan or its spec. */
  promises?: { read: (project: string, plan: string, asked: string, card?: number) => Promise<Promised[]>; spec: (project: string, topic: string) => Promise<string>; /** When each of them must still be true. */ also?: (project: string, plan: string, asked: string, promises: Promised[]) => Promise<string[][]> };
  /** The other agent with what it needs to take the work over; null when it isn't on this computer. */
  /** Puts Cairvio's stop points for this agent on the computer; true when they are there. */
  hold?: () => Promise<boolean>;
  /** What another agent keeps of its own part of this session. */
  historyOf?: (agent: Agent) => Tools['history'] | undefined;
  other?: () => { agent: Agent; tools: Tools; /** The model the person picked for it. */ wants?: string | undefined } | null;
  /** The sessions beside this one, whether two of them change the same place, and a way to reach one. */
  beside?: { others: (info: SessionInfo) => SessionInfo[]; clash: (project: string, a: Changes, b: Changes) => Promise<string[]>; tell: (id: string, words: string) => void };
  /** Who looks at a change that `built` made, and that look. */
  second?: { by: (project: string, built: Agent) => Reviewer | null; look: (project: string, changes: Changes, asked: string, by: Reviewer, more: Beside) => Promise<Remark[]> };
  /** The plan of the agent is used up. */
  spent?: (agent: Agent, until?: number) => void;
  /** What Claude says about how much of the plan is left. */
  room?: (r: SDKRateLimitInfo) => void;
  /** What a person could do in the app to see that the change works. */
  tries?: (project: string, changes: Changes, asked: string, promises: Promised[]) => Promise<TryTest[]>;
  /** Does those tests out of the person's sight. */
  watch?: (s: Session) => void;
  /** Picks input for the changed code, and runs it on the old and the new version. */
  examples?: { pick: (project: string, changes: Changes, asked: string, plan: string, promises: Promised[]) => Promise<Example[]>; run: (project: string, changes: Changes, list: Example[]) => Promise<Pair[]> };
  /** The project's own scripts: a line about them for the agent, which ones a session used, and what it made that can be of use again. */
  scripts?: {
    hint: (project: string) => string; used: (project: string, commands: string[]) => void;
    sort: (project: string, topic: string, session: string, found: Found[]) => Promise<{ list: Reuse['list']; read: boolean }>;
    refuse: (project: string, list: Reuse['list']) => void; kept: (project: string, topic: string) => Promise<NonNullable<Reuse['kept']>>;
    /** One that wasn't used often enough to ask about. */
    found?: (project: string, session: string, script: Reuse['list'][number]) => void;
  };
  /** Breaks each promise in a copy, and looks whether its test notices. */
  guard?: (project: string, changes: Changes, list: Watched[]) => Promise<Guarded>;
  /** What an agent may suggest to add to Cairvio: a few lines about it, and what it wrote. */
  /** Whether a card can go on a board of this project. */
  cards?: (project: string) => boolean;
  wanted?: { hint: (project: string, file: string) => string; take: (project: string, file: string) => Wanted | null };
  /** What the person likes: lays what matters for this work in the folder of the session and gives a line about it, and keeps what they said about it there. */
  likes?: { hint: (info: SessionInfo, words: string, folder: string) => string; heard: (info: SessionInfo, typed: string[], folder: string) => void };
  /** Measures what the change did to the shape of the code; null when it touched none of the app. */
  weigh?: (project: string, changes: Changes) => Promise<Effect | null>;
  /** Builds the app and times its pages, when Cairvio says that is due. It can take minutes. */
  pace?: (project: string, changes: Changes, due: Proof['timed'], on: () => boolean) => Promise<Pace | null>;
  /** What the person set aside about the project's code, over all its sessions. Without it no warning is brought up. */
  quiet?: { has: (project: string, spot: Spot) => boolean; keep: (project: string, spot: Spot) => void };
  around?: (project: string, path: string) => Promise<Around | null>;
  /** What a change reaches that main doesn't, the looser rules that still wait for a yes, a terminal to type it in, and a yes to a service that is kept. */
  reach?: { of: (project: string, changes: Changes) => Promise<Omit<Reach, 'key'>>; loose: (project: string, topic: string) => Promise<LooseRule[] | null>; /** Whether what is only for building is in the last release build. */ left?: (project: string, changes: Changes) => Promise<Reach['left']>; type: (project: string, topic: string) => Promise<void>; yes: (project: string, host: string) => void };
  /** The folder with what the person pointed at in their app. The agent may read the part of its own session. */
  notes?: string;
  /**
   * How the app looks after a change that can be seen. `before`: remembers how it is now, as the person says something; `after`: a picture
   * when something new can be seen, and null otherwise. `url`: where the agent handed it over; `known`: pictures it looked at already; `shot`: when the newest picture was made that it took and looked at by itself.
   */
  see?: { before: (info: SessionInfo, about: { topic?: string | undefined; url?: string | undefined }) => void; after: (info: SessionInfo, about: { topic?: string | undefined; url?: string | undefined; known: string[]; shot: number }, stop: AbortSignal) => Promise<Shown | null> };
  /** What the agent gets extra in this session: its eyes on the app that is open beside it. */
  extra?: (info: SessionInfo) => Partial<Options>;
  /** The person's own plugins that are on in a folder: their tools, and a line that names their skills. */
  plugins?: (folder: string) => Promise<{ servers: NonNullable<Options['mcpServers']>; hint: string }>;
  /** What stands ready besides those, and the way to ask for one during the work. Only for an agent that can be given a tool of this window. */
  toolbox?: Toolbox;
  /** A step that can have changed files is done; `from`: when it began. */
  worked?: (info: SessionInfo, from: number) => void;
  env?: Record<string, string | undefined>;
  /** Whether the agent asks before each step. Otherwise it goes on by itself, and a check of the agent's own holds what looks dangerous. */
  asks?: () => boolean;
  /** The models this agent offered last. */
  models?: { list: () => Model[]; keep: (all: Model[]) => void };
  now?: () => number;
}

/** Said by the buttons under a warning. */
const MEND = (checks: string[]) => `${checks.length === 1 ? 'A check fails' : 'Some checks fail'}: ${checks.join(', ')}. Repair that in the code, and run the checks again.`;
const ROOM = 'Make room first: reshape this part before you build the card. Show me the new plan.';
const MY_STYLE = 'Use my style here: take what my style already has, and add nothing new to it.';
const NEW_STYLE = 'These new values belong in my style. Add them to my style file and its page, and use them from there.';

/** The other session is called by the name of its folder: its title can hold anyone's words. */
const WAIT = (topic: string) => `The session "${topic}" changes the same place as this one, and goes first. Leave the files you share alone until its work is on main. Then bring main in and build on top of it. Go on with the rest meanwhile.`;
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Stands for a message, so the list of sessions doesn't hold its words twice. */
const markOf = (s: string) => createHash('sha256').update(oneLine(s)).digest('hex').slice(0, 16);
const MOST_TYPED = 200;
const CAUSE = '/debug Find out first why this keeps failing. Change nothing until you know the cause, and tell me what it is.';
/** Who does what was picked already, so a question about it only holds the person up. */
const CHOSEN = 'The person already chose, in the settings of this window, which agent and model plans, designs, builds and reviews. `cairvio models <skill>` says it. Never ask them which agent or model to use, and never ask them to switch to another one. Use what is set when you can start it yourself: a helper with that model, or the command Cairvio gives for it. When you can’t, do that step yourself and say so in one line. Only a review must be done by someone else: when the reviewer gives no answer, ask the person which of the others Cairvio names does it this once. When nobody could, say that it wasn’t reviewed.';

/** The same, as long as there is no list. */
const UNPICKED = 'The person has no list yet of which model does what. Do each step yourself, and don’t ask them which agent or model to use. When a review needs one, say that they can pick who reviews under Agents in the settings of this window.';

/** Said when the person lets the other agent go on. Where the work stands is in a file, because the first agent's words are in it. */
const TAKE = (from: string) => `Go on with this work where ${from} stopped. Check first what is already finished, and repeat none of it.`;

/** So many times in one piece of work, and it is worth a question. */
const OFTEN = 3;
/** Looked at while it wasn't used often enough yet: it can still be asked about later in the same work. */
const few = (id: string) => `few ${id}`;

/** Said by the button under a drawing. */
const LIKE_THIS = `Yes, build it like the drawing I picked. It is the design to follow, ${NO_OTHERS}`;

/** The same for a video or music, which is ready as it is. */
const USE_THIS = `Use the one I made in the timeline and picked, where it belongs in this work, with its files as they are, ${NO_OTHERS}`;

/** What is new behind what was there already, each once. */
const joined = (old: Remark[] = [], more: Remark[]): Remark[] => [...old, ...more.filter((r) => !old.some((o) => o.what === r.what))].slice(-MOST_LATER);
const holdsYes = (text: string) => { const said = saidInPrompt(withoutPointed(text)); return said.commit || said.push; };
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
interface Met { key: string; id: string; title: string; topic: string; files: string[] }
interface Ask { question: string; multiSelect?: boolean; options: { label: string; description?: string }[] }

/** The question without the buttons that agree to something the person hasn't seen yet. */
function unanswered(q: Question): Question {
  const open = (all: Choice[]) => all.filter((c) => c.key !== 'done' && c.key !== 'push' && c.key !== 'yes');
  return { ...q, choices: open(q.choices), ...(q.kind === 'reply' && q.each ? { each: q.each.map((e) => ({ ...e, choices: open(e.choices) })) } : {}) } as Question;
}
const line1 = (text: string) => text.trim().split('\n')[0]!.slice(0, 200);
const OFFLINE = /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|fetch failed|Connection error|Unable to connect/i;
/** "02:00", with the day in front when it is not within the next day. */
export function clock(at: number, now: number): string {
  const time = { hour: '2-digit', minute: '2-digit' } as const;
  return new Date(at).toLocaleString('en-GB', at - now > 20 * 3600_000 ? { weekday: 'long', ...time } : time);
}

/** How often the agent gets a picture of its work before the person speaks again. After that it only stands on the timeline. */
const MOST_LOOKS = 3;
const MOST_KEPT_CARDS = 30;
const KEPT_LOOKS = 20;
/** So many words from the middle of the work stay with a session. */
const MOST_MIDWAY = 60;

const wait = (ms: number) => Math.min(ms, 2 ** 31 - 1);

const UNKEPT = 'This work isn’t committed yet';
/** Words the stop points take as a yes to just that. */
export const COMMIT_IT = 'Commit the work.', PUSH_IT = 'Push it to GitHub now.';
export class Session {
  private t: Timeline;
  private run: Run | null = null;
  private readonly agreed = new Agreed();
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
  private moved = 0;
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
  private proposing = '';
  /** The code no tests could be written for, and the code that couldn't be timed. */
  private unproposed = '';
  private untimed = '';
  /** The promises are being taken from the plan. */
  private finding: Promise<void> | null = null;
  private derives = false;
  /** What it made is being looked at, and the steps whose scripts were counted. */
  private sorting = false;
  private counted = 0;
  /** The code that examples are being run on. */
  private replaying = '';
  /** The code that is being broken in a copy. */
  private guarding = '';
  private tryNow: { test: number; step: number } | null = null;
  private weighing = false;
  /** Which look at the work is the newest. */
  private judging = 0;
  private facts: { key: string; all: Promise<Map<string, Fact[]>> } | null = null;
  /** The code whose pages are being timed. */
  private timing = '';
  /** The items that were last searched for things it made. */
  private kept: Item[] | null = null;
  private lookOnce = false;
  /** The agent handed work over in this run of the program, so it may be read back. */
  private handed = false;
  private reading = '';
  private checking = false;
  /** That look started by itself, and the yes waits for it. */
  private combing = false;
  private met: Met | null = null;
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

  constructor(readonly info: SessionInfo, private tools: Tools) {
    this.t = this.fresh();
    this.triedOut = Boolean(info.spike?.end);
    // The program closed while the agent was busy: that is a stop halfway, not a session that is still working.
    // Its work was handed over already, and only a picture of it was still being taken: that is no stop.
    if (info.glancing) { delete info.glancing; info.state = 'needs-you'; }
    if (info.state === 'working') { this.trouble = { kind: 'stopped' }; info.state = 'needs-you'; }
    if (info.broken) this.trouble ??= { kind: 'stopped' };
    // It goes on as words the program sends: a yes in it has to be given again.
    if (info.unheard) { this.trouble = info.unheard.why; this.unheard = { text: info.unheard.text, person: false }; }
    if (info.wakeAt && info.state === 'waiting' && !info.closed) this.sleepUntil(info.wakeAt);
    // it was stopped, or closed halfway in something else: then only the person has it go on
    else if (info.wakeAt) { delete info.wakeAt; this.trouble ??= { kind: 'stopped' }; info.state = 'needs-you'; }
  }

  get question(): Question | null {
    return this.pending[0]?.question ?? (this.trouble ? this.troubleQuestion(this.trouble) : this.closing && this.spiking ? (this.info.spike?.note && !this.info.spike.end ? null : this.closing) : this.closing && (this.difference() ?? this.clash() ?? this.place() ?? (this.unread ? unanswered(this.closing) : this.reached() ?? this.style() ?? this.mending(this.unreviewed(this.closing)))));
  }
  /** The checks that failed on the code as it is now. */
  private get failing() { const last = this.t.items.findLast((it) => it.kind === 'checks'); return last?.kind === 'checks' && this.checkedNow ? last.checks.filter((c) => c.state === 'failed') : []; }
  /**
   * Finished work keeps its commit, whatever the talk went on about: the agent's last words can be about something else. Finished is what was handed over before, or what
   * the checks ran on as it is now. The same goes for a push the agent offered. `q`: what the agent asks now, which stays the question.
   */
  private withCommit(q: Question | null, was?: string): Question | null {
    this.ownAsk = q;
    this.added = '';
    if (this.spiking || this.trouble || this.helped.length || this.info.wakeAt || (q && (q.kind !== 'reply' || q.choices.some((c) => c.key !== 'yes')))) return q;
    const { stages } = this.t, { due } = this.info;
    const commit = !stages.includes('commit') && this.planned && Boolean(this.info.changes?.length) && !this.halfway && (due === 'commit' || this.checkedWork);
    // a push while there is newer work would leave that work behind
    if (!commit && !(due === 'push' && !this.t.loose && stages.includes('commit') && !stages.includes('push'))) return q;
    const choice: Choice = commit ? { key: 'done', label: q ? 'Commit it as it is' : 'Done, commit it' } : { key: 'push', label: 'Push it' };
    const id = q?.id ?? was ?? this.nextId();
    this.added = id;
    return q ? { ...q, choices: [...q.choices, choice] } as Question : { kind: 'reply', id, title: commit ? UNKEPT : 'It is committed, and not on GitHub yet', choices: [{ ...choice, main: true }] };
  }
  /** The checks ran on the code as it is now. */
  private get checkedWork() { return this.checkedNow && this.t.items.some((it) => it.kind === 'checks'); }
  /** Stopped halfway, and nothing since says it is finished. */
  private get halfway() { const { halfway, whole } = this.info; return Boolean(halfway) && !(whole && whole === this.changeKey()) && !this.checkedWork; }
  /** The commit is on offer, by the agent or because it still was. */
  private get stillOn() { return !this.helped.length && this.closing?.kind === 'reply' && this.closing.choices.some((c) => c.key === 'done'); }
  /** What the agent asked itself, without that button. */
  private ownAsk: Question | null = null;
  /** What is known about the work comes in after the agent stopped. So its commit can stand there a moment later, and goes when nothing is left to commit or the checks were about older code. */
  private offerLate() {
    this.offerNow();
    // what can be committed now is what a later stop is measured against
    const key = this.changeKey();
    if (key && this.stillOn && !this.trouble && this.info.state !== 'working') this.info.whole = key;
  }
  private offerNow() {
    if (this.closing && this.closing.id === this.added && this.info.state !== 'working') {
      this.closing = this.withCommit(this.ownAsk, this.added);
      if (!this.closing && this.info.state === 'needs-you' && !this.pending.length && !this.trouble && !this.asksOnCard) this.info.state = 'quiet';
      return;
    }
    if (this.closing || this.pending.length || this.trouble || this.info.state !== 'quiet') return;
    this.closing = this.withCommit(null);
    if (this.closing) this.info.state = 'needs-you';
  }
  /** Committing goes before a review when the person wants that, and they know it then. */
  private unreviewed(q: Question): Question {
    return q.kind === 'reply' && q.title === UNKEPT && this.outdated && !this.reviewedAgain && (this.partial || this.info.second?.key !== this.lookedKey()) ? { ...q, title: `${UNKEPT}. The newest code isn’t reviewed` } : q;
  }
  /** Work with a failed check can't be committed, so repairing it comes first. */
  private mending(q: Question): Question {
    if (q.kind !== 'reply' || !this.planned || !q.choices.some((c) => c.key === 'done' || c.key === 'push') || !this.failing.length) return q;
    return { ...q, choices: [...q.choices.map(({ main: _main, ...c }) => c), { key: 'repair', label: 'Repair it', main: true }] };
  }

  /** Something about it changed from outside. */
  show() { this.touch(); }

  /** What is being written, without the short answer that only judges a picture. */
  private get live() { return lookingAt(this.t) && judging(this.t.live) ? '' : this.t.live; }
  view(): SessionView {
    const { spike, ...info } = this.info;
    return {
      ...info, ...(spike && this.spiking ? { spike } : {}), stages: this.t.stages, items: this.inWords(), live: this.live, question: this.question,
      ...(this.info.state === 'working' && (this.glancing || lookingAt(this.t)) ? { looks: true } : {}),
      ...((this.info.state === 'working' || this.helped.length) && this.moved ? { doing: this.doing } : {}),
      ...(this.t.app.url || this.t.topics.length ? { app: this.t.app } : {}),
      ...(this.model ? { model: this.model } : {}), ...(this.account ? { account: this.account } : {}),
      ...(this.tools.asks?.() ? { asks: 'chosen' as const } : this.unfree ? { asks: 'agent' as const } : {}), ...(this.tools.models ? { models: this.tools.models.list() } : {}), ...(this.free ? { hands: this.free } : {}),
      ...(this.wasShown ? { wasShown: true as const } : {}), ...(this.other ? { other: this.other } : {}), ...(this.verdict ? { verdict: this.verdict } : {}), ...(this.tests.length ? { trying: { tests: this.tests, ...(this.tryNow ? { now: this.tryNow } : {}) } } : {}),
      ...(this.promised ? { promised: this.promised } : {}), ...(this.replayed ? { replayed: this.replayed } : {}), // one suggestion at a time, and none takes the place of one the person looks at: scripts are only known a while later
      ...(this.chatCards.length ? { chatCards: this.chatCards } : {}), ...(this.wanted && !this.showing ? { wanted: this.wanted } : {}), ...(this.handy && !this.showing && (!this.wanted || this.wanted.choice) ? { handy: this.handy } : {}),
    };
  }

  /** Whether something showed the committed work, when nobody wrote down what it promises. */
  private get wasShown() {
    const { tries, intent } = this.info;
    if (!this.t.stages.includes('commit')) return false;
    const ran = tries?.key === this.changeKey() ? tries.tests.filter((t) => t.run) : [];
    return !ran.some((t) => t.run!.state === 'bad') && (ran.some((t) => t.run!.state === 'good') || Boolean(this.compared && intent?.points.length && intent.points.every((p) => p.state === 'same')));
  }

  private get doing(): Doing {
    const steps = this.t.items.flatMap((it) => (it.kind === 'work' ? it.steps.filter((s) => s.state === 'busy') : []));
    const step = steps.findLast((s) => s.kind !== 'helper') ?? steps.at(-1);
    const helpers = [...steps.filter((s) => s.kind === 'helper' && s !== step || s === step && s.inner).map((s) => ({ name: s.label, steps: s.inner ?? 0, ...(s.doing ? { what: s.doing } : {}) })), ...(this.info.state === 'working' ? [...this.behind.values()] : this.helped).map(({ name, steps }) => ({ name, steps }))];
    return { what: step ? doingNow(step) : '', since: (step && this.running.get(step.id)?.at) || this.moved, moved: this.moved, ...(helpers.length ? { helpers: helpers.slice(0, 4) } : {}) };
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
    // whether a push leaves newer work behind is known only now
    this.offerLate();
    this.touch();
  }
  private async readBack() {
    if (this.loaded) return;
    this.loaded = true;
    const { agentId, earlier = [], agent = 'claude' } = this.info;
    if (this.t.items.length) return;
    if (!agentId && !earlier.length) { this.unsaid(); return; }
    // each agent keeps its own part of the conversation
    const parts = [...earlier, ...(agentId ? [{ agent, agentId }] : [])];
    const other = this.tools.other?.();
    const { cwd } = this, first = this.info.beside?.folder ?? cwd;
    const read = await Promise.all(parts.map(async (p) => {
      const history = p.agent === agent ? this.tools.history : this.tools.historyOf?.(p.agent) ?? (p.agent === other?.agent ? other.tools.history : undefined);
      const lines = await history?.(p.agentId, cwd).catch(() => []) ?? [];
      // the talk is kept by the folder it began in, also once that folder is gone
      return lines.length || first === cwd ? lines : await history?.(p.agentId, first).catch(() => []) ?? [];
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
    if (this.info.second && (this.info.second.remarks.length || this.info.second.key === this.lookedKey())) this.t = withSecond(this.t, 'read', this.info.second);
    if (last?.kind === 'say' || last?.kind === 'plan') { this.lastSaid = lastWords(lines); if (this.info.stands && !askFrom(this.lastSaid, '') && this.info.stands.key === this.changeKey()) this.lastSaid = this.info.stands.said; this.closing = this.withCommit(askFrom(this.lastSaid, this.nextId())); if (this.closing && this.closing.id === this.added && this.info.state === 'quiet') this.info.state = 'needs-you'; void this.placed(); void this.promise(); }
    // Closed while a question was open inside a turn: that turn never finished.
    else if (last && this.info.state === 'needs-you') this.trouble ??= { kind: 'stopped' };
    this.counted = this.ran.length;
    this.unsaid();
    this.touch();
    void this.look();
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
  get cwd() { const own = this.info.beside?.folder; return own && existsSync(own) ? own : this.info.project; }
  private fresh(): Timeline { const t = empty(this.info.card), topic = this.info.beside?.topic; return topic ? { ...t, topics: [topic] } : t; }

  /** What the person typed, or the words on the button they pressed. `beside`: files about the app that is open. `typed`: they wrote every word of it themselves. */
  say(text: string, pointed: (Pointed & { files: string[] })[] = [], button = false, beside: string[] = [], typed = false) {
    const words = text.trim();
    if (!words) return;
    this.passCards();
    if (!this.t.items.length) this.info.pressed ??= [];
    if (button) this.press(withoutPointed(words));
    if (typed && !button) this.info.typed = [...new Set([...(this.info.typed ?? []), markOf(withoutPointed(words))])].slice(-MOST_TYPED);
    const musts = this.waits && (plainYes(words) || agreed(words, false)) ? this.musts() : null;
    this.t = youSaid(this.t, withoutPointed(words), pointed.map(({ files: _files, ...p }) => p));
    if (!button && !pointed.length && (this.info.state === 'working' || this.helped.length) && this.run?.query && !this.pending.length && asksIfBusy(words)) {
      const reply = busyWords(this.doing, this.now());
      this.t = { ...add(this.t, { id: `n${this.nextId()}`, kind: 'busy', text: reply }), live: this.t.live };
      this.midway([words], reply);
      this.touch();
      return;
    }
    // the card of a plugin can lie over "Say yes to commit it?", so a short yes says too little here for either of them
    if (!button && this.question?.kind === 'tool' && holdsYes(words) && !NAMED.test(words)) { this.send(LOOSE_YES, true); return; }
    this.send(withBeside(withPointed(musts ? withMusts(words, musts) : words, pointed.flatMap((p) => p.files)), beside), true);
  }

  async answer(id: string, keys: string[]) {
    const q = this.question;
    if (!q || q.id !== id) return; // answered already, or another question took its place
    if (q.kind === 'trouble') return this.recover(keys[0] ?? '');
    if (q.kind === 'differs') return this.choose(q.point, keys[0]);
    if (q.kind === 'clash') {
      const { met } = this;
      if (!met || !this.topic) return;
      this.heeded(met.key);
      this.met = null;
      if (keys[0] === 'wait') { this.say(WAIT(met.topic)); return; }
      if (keys[0] === 'first') this.tools.beside?.tell(met.id, WAIT(this.topic));
      this.touch();
      return;
    }
    if (q.kind === 'place') {
      this.heeded(q.heed.part);
      if (keys[0] === 'room') { this.say(ROOM); return; }
      this.tools.quiet?.keep(this.info.project, q.heed);
      this.touch();
      return;
    }
    if (q.kind === 'reach') return this.allow(q.ask, keys[0] ?? '');
    if (q.kind === 'style') { q.values.forEach((v) => this.heeded(styleKey(v))); this.say(keys[0] === 'new' ? NEW_STYLE : MY_STYLE); return; }
    if (q.kind === 'reply' && keys[0] === 'repair') { this.say(MEND(this.failing.map((c) => c.label)), [], true); return; }
    if (q.kind === 'reply' && q.each && !q.choices.some((c) => c.key === keys[0])) { const said = answersTo(q.each, keys); if (said) { const pressed = [...this.answered, ...q.each.flatMap((e, i) => (keys.some((k) => k.startsWith(`${i}:`) || k.startsWith(`${i}=`)) ? [e.text] : []))]; this.say(said); this.answered = pressed; } return; }
    // a button that Cairvio added or kept answers nothing the agent asked last, so its words say themselves what they are for
    if (q.kind === 'reply' && (q.id === this.added || q.id === this.restored?.id) && (keys[0] === 'done' || keys[0] === 'push') && q.choices.some((c) => c.key === keys[0])) { this.say(keys[0] === 'done' ? COMMIT_IT : PUSH_IT); return; }
    if (q.kind === 'reply') { if (q.choices.some((c) => c.key === keys[0])) this.say(keys[0]!); return; }
    const p = this.pending[0];
    if (p) this.settle(p, keys);
  }

  async stop() {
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
    this.dropLook();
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
  /** The person goes on with it in a terminal, where nobody sees what changes. */
  elsewhere() { this.t = { ...this.t, ran: true, places: [...(this.t.places ?? []), UNSURE] }; this.touch(); }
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
    if (this.left) return;
    if (this.spiking) { if (this.info.state !== 'working') await this.learn(); return; }
    const { look } = this.tools;
    if (this.looking) { this.lookOnce = true; return; }
    if (!look || this.lookAgain || !this.t.topics.length || this.t.stages.includes('commit')) return;
    this.looking = true;
    try {
      for (const topic of this.t.topics.filter((x) => !isSpike(x))) {
        const c = await look(this.info.project, topic, this.t.touches).then((x) => { this.blind.delete(topic); if (x) this.homeless.delete(topic); else this.homeless.add(topic); return x; }, (e) => {
          // said out loud: what is known then is about older code, or about nothing at all
          this.blind.add(topic);
          console.error('Cairvio could not read what changed:', e instanceof Error ? e.message : e);
          return null;
        });
        if (!c || this.t.stages.includes('commit')) continue;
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
    if (this.restored && this.closing?.id === this.restored.id && this.changeKey() !== this.restored.key) { delete this.info.stands; this.closing = null; this.lastSaid = ''; if (this.info.state === 'needs-you') this.becomes('quiet'); }
    this.offerLate();
    this.touch();
    if (this.info.state !== 'working') {
      // The agent stopped while this look was busy, so it may have missed the last edit.
      if (this.lookOnce) { this.lookOnce = false; void this.look(); } else void this.judge();
      return;
    }
    this.lookOnce = false;
    this.lookAgain = setTimeout(() => { this.lookAgain = null; void this.look(); }, again);
    this.lookAgain.unref?.();
  }

  /** It only tries an idea out. Its code is thrown away, so nothing about it is measured, read back or offered for a yes. */
  private get spiking() { return this.topic ? isSpike(this.topic) : this.info.spike !== undefined; }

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

  /** The first difference without an answer. It comes before the hand-over's own question: a "done" would accept it unseen. */
  private difference(): Question | null {
    const { intent } = this.info;
    return intent && !this.t.stages.includes('commit') && intent.key === this.readKey() ? differs(intent.points, `d${intent.key}`) : null;
  }

  /** Whether another session changes the same place. Each pair is asked about once. */
  private async meet() {
    const { beside } = this.tools;
    const c = this.info.changes?.at(-1);
    if (!beside || !c || this.t.stages.includes('commit')) return;
    let met: Met | null = null;
    for (const o of beside.others(this.info)) {
      const theirs = o.stages.includes('commit') ? undefined : o.changes?.at(-1);
      const key = `clash ${o.id}`;
      if (!theirs || theirs.topic === c.topic || this.info.heeded?.includes(key) || o.heeded?.includes(`clash ${this.info.id}`)) continue;
      const files = await beside.clash(this.info.project, c, theirs).catch(() => []);
      if (files.length) { met = { key, id: o.id, title: o.title, topic: theirs.topic, files }; break; }
    }
    if (c !== this.info.changes?.at(-1) || met?.key === this.met?.key) return;
    this.met = met;
    this.touch();
  }

  private clash(): Question | null {
    const { met } = this;
    if (!met || this.t.stages.includes('commit') || this.info.heeded?.includes(met.key)) return null;
    // answered in the other session meanwhile
    if (this.tools.beside?.others(this.info).find((o) => o.id === met.id)?.heeded?.includes(`clash ${this.info.id}`)) return null;
    return {
      kind: 'clash', id: met.key, title: 'Another session changes the same place', other: { id: met.id, title: met.title }, files: met.files,
      choices: [{ key: 'wait', label: 'The other one first' }, { key: 'first', label: 'This one first' }, { key: 'join', label: 'Let both go on', main: true }],
    };
  }

  private heeded(what: string) { this.info.heeded = [...(this.info.heeded ?? []), what]; }

  /** The card lands in a spot that Cairvio warns about, and there is a plan to say yes to: the moment to make room first. */
  private place(): Question | null {
    const { heed } = this.t;
    const { quiet } = this.tools;
    if (!heed || !quiet || this.t.stages.length || !this.t.items.some((it) => it.kind === 'plan' && it.state === 'open')) return null;
    if (this.info.card && heed.card && heed.card !== this.info.card) return null;
    if (this.info.heeded?.includes(heed.part) || quiet.has(this.info.project, heed)) return null;
    const name = heed.around?.name ?? (heed.part.includes('/') ? nameOf(heed.part, {}) : heed.part);
    return {
      kind: 'place', id: `h${heed.part}`, heed, title: heed.first ? `${name} keeps causing extra work` : `This lands in a busy spot: ${name}`,
      choices: [{ key: 'room', label: 'Make room first', main: heed.first }, { key: 'go', label: 'Build it as planned', main: !heed.first }],
    };
  }

  /** The name of that spot and what hangs on it. */
  private async placed() {
    const { heed } = this.t;
    if (!heed || heed.around || !this.tools.around || !this.place()) return;
    const around = await this.tools.around(this.info.project, heed.part).catch(() => null);
    if (!around || this.t.heed !== heed) return;
    this.t = { ...this.t, heed: { ...heed, around } };
    this.touch();
  }

  /** The checks found values that the style doesn't have, and the work is handed over. Each value is asked about once. */
  private style(): Question | null {
    const drifted = this.t.drifted.filter((v) => !this.info.heeded?.includes(styleKey(v)));
    if (!this.tools.quiet || !drifted.length || !this.t.topics.length || this.t.stages.includes('commit')) return null;
    return {
      kind: 'style', id: `y${drifted.map(styleKey).join(', ')}`, values: drifted, title: drifted.length === 1 ? 'One thing here isn’t in your style' : `${drifted.length} things here aren’t in your style`,
      choices: [{ key: 'mine', label: 'Use my style' }, { key: 'new', label: 'Make it part of my style' }],
    };
  }

  /** The looser rules wait for a yes in the terminal, or that yes wasn't there when Cairvio looked. */
  private typing: '' | 'typing' | 'unseen' = '';
  /** Nothing read from older code counts. */
  private nowReach() { return this.info.reach?.key === this.lookedKey() ? this.info.reach : undefined; }
  private reached() { return this.tools.reach && this.t.topics.length && !this.t.stages.includes('commit') ? reachQuestion(this.nowReach(), this.info.heeded ?? [], this.typing) : null; }
  private async reaches() {
    const { reach } = this.tools;
    const key = this.lookedKey();
    if (!reach || !key) return;
    if (this.info.reach?.key === key && !this.info.reach.unread) {
      // a release build can come after the code was read, without a change to the code
      if (!reach.left) return;
      const all = await Promise.all((this.info.changes ?? []).map((c) => reach.left!(this.info.project, c))).catch(() => null);
      if (!all || key !== this.lookedKey() || this.info.reach?.key !== key) return;
      const { left: _left, ...rest } = this.info.reach, left = all.find((l) => l === 'in') ?? all.find(Boolean);
      this.info.reach = { ...rest, ...(left ? { left } : {}) };
      return;
    }
    const all = await Promise.all((this.info.changes ?? []).map((c) => reach.of(this.info.project, c))).catch(() => null);
    if (key !== this.lookedKey()) return;
    // no answer is said, and asked again the next time the same code is looked at
    this.info.reach = all ? { key, hosts: all.flatMap((r) => r.hosts), data: all.flatMap((r) => r.data), rules: all.flatMap((r) => r.rules), ...(all.some((r) => r.unread) ? { unread: 'rules' as const } : {}), ...((left) => (left ? { left } : {}))(all.some((r) => r.left === 'in') ? 'in' as const : all.find((r) => r.left)?.left) } : { key, hosts: [], data: [], rules: [], unread: 'all' };
    this.typing = '';
  }
  private async allow(ask: ReachAsk, key: string) {
    const { reach } = this.tools;
    if (!reach) return;
    if (ask.what === 'rules' && key !== 'out') {
      const here = this.reached()?.id;
      const topics = (this.info.changes ?? []).map((c) => c.topic);
      if (key === 'type') { this.typing = 'typing'; await Promise.all(topics.map((t) => reach.type(this.info.project, t))); this.touch(); return; }
      if (key !== 'done') return;
      const left = await Promise.all(topics.map((t) => reach.loose(this.info.project, t).catch(() => null)));
      // looking takes a while, and the person can have answered it another way
      if (this.reached()?.id !== here) return;
      if (left.some((l) => l === null || l.length)) { this.typing = 'unseen'; this.touch(); return; }
    }
    this.typing = '';
    answeredKeys(ask, key === 'out' || key === 'look' ? key : 'yes').forEach((k) => this.heeded(k));
    if (ask.what === 'host' && key === 'yes') reach.yes(this.info.project, ask.host);
    const words = reachWords(ask, key);
    if (words) this.say(words, [], true); else this.touch();
  }

  /** Handed-over work is measured first: that costs nothing of the plan. Only code that stayed good is worth reading back. */
  private async judge() {
    if (this.left) return;
    const turn = ++this.judging;
    this.unsend();
    this.weighing = true;
    // closing the program before that is done means doing it again after opening it
    if (this.tools.compare && !this.info.halted && this.delivered && this.planned && this.closing && !this.compared && !this.t.stages.includes('commit')) this.info.reading = true;
    // what it reaches can take a while, and only the yes has to wait for that
    const weighed = this.weigh();
    void Promise.allSettled([weighed, this.reaches()]).then(() => {
      if (turn !== this.judging) return;
      this.weighing = false;
      // the comparison can be done before it, and then nothing is left to do again after a restart
      const ended = this.compared || this.t.items.some((it) => it.kind === 'intent' && it.state === 'failed');
      if (ended && !this.finding && !this.reading && !this.guarding) delete this.info.reading;
      this.touch();
    });
    await weighed;
    // a newer look at the work does all of this itself
    if (turn !== this.judging || this.tidy()) return;
    // read early when nothing is going to change the code first
    if (!this.combs()) this.readFacts();
    const first = this.promise();
    if (first) await first;
    // what goes back is another change a moment later, so nothing else is read before that
    if (turn !== this.judging || await this.comb() || turn !== this.judging) return;
    this.readFacts();
    void this.compare();
    void this.guard();
    void this.propose();
    void this.replay();
    void this.reuse();
    void this.meet();
    void this.time();
    this.touch();
  }

  /** How fast the pages are, beside the rest: the person can say yes before it is known. */
  private async time() {
    const { pace } = this.tools;
    const key = this.changeKey();
    const still = () => this.changeKey() === key && this.info.state !== 'working' && !this.t.stages.includes('commit');
    const last = this.t.items.findLast((it) => it.kind === 'checks');
    const off = new Set(last?.kind === 'checks' ? last.checks.filter((c) => c.state === 'off').map((c) => c.name) : []);
    const due = this.nowEffects().flatMap((e) => { const timed = e.proof?.timed.filter((t) => !off.has(t)) ?? []; return timed.length && !e.pace ? [{ ...e, timed }] : []; });
    if (!pace || !due.length || !this.handed || this.timing === key || this.untimed === key || !still()) return;
    this.timing = key;
    this.touch();
    for (const e of due) {
      const c = this.info.changes?.find((x) => x.topic === e.topic);
      const found = c && still() ? await pace(this.info.project, c, e.timed, still).catch(() => null) : null;
      if (!found && still()) this.untimed = key;
      // it is about this code, also when the work went on meanwhile
      if (found) this.info.effects = this.info.effects?.map((x) => (x.topic === e.topic && x.code === e.code ? { ...x, pace: found } : x));
    }
    if (this.timing !== key) return;
    this.timing = '';
    // a person who is already deciding about it isn't interrupted: then it is one more thing to look at
    if (!still() || this.info.intent?.points.some((p) => p.right) || !this.tidy()) this.touch();
  }

  /** The change left the code worse, so the agent solves that before the person has to look. Once: a second time it is theirs to judge. */
  private tidy(): boolean {
    const effects = this.nowEffects();
    const facts = worseIn(effects);
    if (!facts.length || this.info.halted || this.info.tidied || !this.delivered || !this.planned || !this.closing || this.asksOwn || this.tools.asks?.() || this.t.stages.includes('commit') || this.info.state === 'working' || this.pending.length || this.trouble || this.info.wakeAt) return false;
    this.info.tidied = true;
    this.t = sentBack(this.t, facts);
    this.send(tidyFirst(effects), false);
    return true;
  }

  /** What was measured on the change as it is now. */
  private nowEffects(): Effect[] {
    return (this.info.changes ?? []).flatMap((c) => this.info.effects?.filter((e) => e.topic === c.topic && e.code === (c.code ?? c.tree)) ?? []);
  }

  /** The code changed after its last review. */
  private get outdated() { const review = this.t.items.findLast((it) => it.kind === 'review'), { proven } = this.info; return review?.kind === 'review' && review.rounds.at(-1)?.result !== 'skipped' && (proven?.review ? proven.review !== this.changeKey() : !this.t.reviewed); }
  /** The other agent looks at the newest code by itself: still busy, or done. */
  /** A piece of this work wasn't looked at, because that look failed. */
  private get partial() { const { second } = this.info; return Boolean(second?.partial) && second!.key === this.lookedKey(); }
  private get reviewedAgain(): 'busy' | 'done' | null { return this.seenNow ? 'done' : this.combs() ? 'busy' : null; }
  private get verdict(): Verdict | null {
    if ((!this.info.changes?.length && !this.blind.size) || !this.planned || !(this.finished || this.stillOn) || this.info.state === 'working' || this.t.stages.includes('commit') || this.pending.length || this.trouble) return null;
    const last = <K extends Item['kind']>(kind: K) => this.t.items.findLast((it) => it.kind === kind) as Extract<Item, { kind: K }> | undefined;
    const [checks, review, read, seen] = [last('checks'), last('review'), last('intent'), last('second')];
    // when the rest of a look fails again, what the first half said still stands
    const second = seen?.state === 'failed' && this.partial ? { ...seen, ...this.info.second!, state: 'read' as const } : seen;
    const compared = this.compared ? this.info.intent : undefined;
    return withRan(verdict({
      ...intentOf(this.reading || (!compared && this.unread) ? 'reading' : read?.state === 'failed' ? 'failed' : compared || !this.tools.compare || this.spiking ? undefined : 'none', compared),
      ...(this.blind.size ? { intent: 'blind' as const } : {}),
      ...(checks ? { checks: checks.checks } : {}), passed: this.t.stages.includes('check'), fresh: this.checkedNow,
      guards: this.guarded, tries: this.tests, reach: reachLine(this.nowReach(), this.info.heeded ?? []), effects: this.nowEffects(), unseen: unseen(this.promised), measuring: this.weighing, timing: this.timing !== '' && this.timing === this.changeKey(), tidied: this.info.tidied === true,
      ...(review ? { rounds: review.rounds, outdated: this.outdated, ...(this.reviewedAgain ? { again: this.reviewedAgain } : {}) } : {}),
      ...(second && (second.state === 'reading' || this.info.second?.key === this.lookedKey()) ? { second: { ...second, remarks: second.remarks.filter((r) => r.weight === 'fix' || !this.info.looked || this.info.later?.some((l) => l.what === r.what)) } }
        : this.unlooked && this.reviewedAgain !== 'busy' ? { unlooked: { by: this.info.second!.by, count: this.info.second!.sent!.length } } : {}),
    }), this.replayed);
  }

  /** What each change did to the shape of the code. It costs nothing of the plan, so it runs at every stop. */
  private async weigh() {
    const { weigh } = this.tools;
    if (!weigh) return;
    for (const c of this.info.changes ?? []) {
      const code = c.code ?? c.tree;
      if (this.info.effects?.some((e) => e.topic === c.topic && e.code === code)) continue;
      const effect = code ? await weigh(this.info.project, c).catch(() => null) : null;
      if (!this.info.changes?.includes(c)) continue; // it changed meanwhile, and the next stop measures that
      this.info.effects = [...(this.info.effects ?? []).filter((e) => e.topic !== c.topic), ...(effect ? [effect] : [])];
      this.t = withEffect(this.t, effect, c.topic);
      this.touch();
    }
  }

  /** What a reading was about: the code, what was promised, and what the person changed in the plan since. */
  private readKey() {
    const key = this.changeKey();
    const { swaps, promises } = this.info;
    return key && [key, ...(promises ? [promises.from] : []), ...(swaps ? [swaps.map((x) => `${x.point}\n${x.to}`).join('\n')] : [])].join(' ');
  }

  private changeKey(changes = this.info.changes ?? []) { return changes.map((c) => c.code ?? c.tree).filter(Boolean).sort().join(' '); }

  /** What another agent looked at: also the tests and the docs, because it reads those too. */
  private lookedKey(changes = this.info.changes ?? []) { return changes.map((c) => c.tree).sort().join(' '); }

  /** Whether the last checks were about the code as it is now. A command can change code too, and only its tree tells. */
  private get checkedNow() { const { proven } = this.info; return proven?.checks ? proven.checks === this.lookedKey() : this.t.fresh; }

  /** The project's tests ran on the code as it is now, and passed. */
  private get testsPassed() { const last = this.t.items.findLast((it) => it.kind === 'checks'); return this.checkedNow && last?.kind === 'checks' && last.checks.some((c) => c.name === 'tests' && c.state === 'ok'); }

  /** Checks or a review just ended: remembers which code they were about, because a command can change code without the timeline seeing an edit. */
  private async prove(before: Timeline) {
    const last = (t: Timeline, kind: 'checks' | 'review') => t.items.findLast((it) => it.kind === kind);
    const ended = (['checks', 'review'] as const).flatMap((kind) => { const card = last(this.t, kind); return card && card !== last(before, kind) ? [{ kind, card }] : []; });
    const { look } = this.tools;
    if (!ended.length || !look) return;
    const { edits } = this.t;
    this.info.proven = Object.fromEntries(Object.entries(this.info.proven ?? {}).filter(([k]) => !ended.some((e) => e.kind === k)));
    const seen = await Promise.all(this.t.topics.map((topic) => look(this.info.project, topic, this.t.touches))).catch(() => []);
    if (!seen.length || seen.some((c) => !c)) return;
    const now = seen.filter((c) => c !== null && c.areas.length > 0) as Changes[];
    // an edit that came in while the folder was looked at isn't what they were about
    if (this.t.edits !== edits) return;
    for (const { kind, card } of ended) if (last(this.t, kind) === card) this.info.proven = { ...this.info.proven, [kind]: kind === 'checks' ? this.lookedKey(now) : this.changeKey(now) };
    this.touch();
    void this.guard();
  }

  private get planned() { return this.t.stages.includes('plan') || this.t.stages.includes('build') || this.t.items.some((it) => it.kind === 'plan' && it.state === 'approved'); }

  /**
   * It says the work is ready to look at. The end of a turn alone says nothing: the agent may have answered a question, or have been
   * stopped, or a helper may go on behind it.
   */
  private get finished(): boolean {
    return !this.helped.length && (this.handsOver || Boolean(openLine(this.lastSaid)) || this.t.stages.includes('check'));
  }
  /** The agent itself asks for the commit or the push. The button Cairvio keeps there when the talk goes on is no hand-over. */
  private get handsOver() { const { closing } = this; return closing?.kind === 'reply' && closing.id !== this.added && closing.choices.some((c) => c.key === 'done' || c.key === 'push'); }
  /** The question that got its button from Cairvio, and not from the agent. */
  private added = '';
  /** That happened since the program opened. Only then may a reading that costs something start by itself. */
  private get delivered(): boolean { return this.handed && this.finished; }

  /** The reading of handed-over work is still busy, or about to start: no button says "done" yet. Typing it still works. */
  private get unread() {
    return Boolean(this.tools.compare || this.tools.second) && this.delivered && this.planned && !this.t.stages.includes('commit') && (this.looking || this.weighing || this.combing || this.finding !== null || this.reading !== '');
  }

  /** The code as it is now was laid beside the request. */
  private get compared() { return this.info.intent !== undefined && this.info.intent.key === this.readKey(); }

  /** Starts reading what the code does, while the promises are still being looked up. One reading per change, and only for a comparison that will come. */
  private readFacts() {
    const { compare, facts } = this.tools, key = this.changeKey();
    if (!compare || !facts || !key || this.info.halted || this.compared || !this.planned || !this.delivered || !this.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.reading || this.facts?.key === key) return;
    // by topic, because the changes can change places
    const all = Promise.all((this.info.changes ?? []).map(async (c) => [c.topic, await facts(this.info.project, c)] as const)).then((list) => new Map(list));
    const mine = this.facts = { key, all };
    // a comparison that waits for it says that it failed, and a later one reads again
    all.catch(() => { if (this.facts === mine) this.facts = null; });
  }

  /** Once per change, after a hand-over of planned work: a fresh agent reads the code back, and what it finds stands beside the request. */
  private async compare() {
    const { compare } = this.tools;
    const key = this.readKey();
    if (!compare || !key || this.info.halted || !this.planned || !this.delivered || !this.closing || this.t.stages.includes('commit') || this.reading === key || this.info.intent?.key === key) return;
    this.reading = key;
    this.info.reading = true;
    const { settled } = this;
    const asked = askedFor(this.info.title, this.t.items, this.info.intent?.kept ?? [], this.info.swaps, this.info.brief);
    this.t = withIntent(this.t, 'reading');
    this.touch();
    // used once: with other promises it is read again
    const known = this.facts?.key === this.changeKey() ? this.facts.all : undefined;
    this.facts = null;
    const found = await Promise.all((this.info.changes ?? []).map(async (c) => compare(this.info.project, c, asked, this.unsettled, (await known)?.get(c.topic)))).catch(() => null);
    if (this.reading !== key) return; // the work changed meanwhile, and a newer reading is busy
    this.reading = '';
    if (!this.weighing) delete this.info.reading;
    if (key !== this.readKey()) { this.t = withoutReading(this.t); this.touch(); return; }
    const points = found && perPromise(found.flat());
    if (points) this.info.intent = { key, points, kept: this.info.intent?.kept ?? [], ...(settled.length ? { settled } : {}) };
    this.t = withIntent(this.t, points ? 'read' : 'failed', points ?? []);
    this.touch();
    void this.guard();
  }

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

  /** Who can check the change now: work that stands still, isn't committed, and wasn't checked as it is. */
  private get other(): Reviewer | null {
    const key = this.lookedKey();
    if (!key || this.checking || this.info.state === 'working' || this.t.stages.includes('commit') || (this.info.second?.key === key && !this.partial)) return null;
    return this.tools.second?.by(this.info.project, this.info.agent ?? 'claude') ?? null;
  }

  /** The other agent looks for mistakes in the work as it is now, because the person asked. */
  async secondLook() {
    const eyes = this.other;
    if (eyes) await this.lookedAt(eyes);
  }

  /** The look that runs now, and the change it is about. */
  private glass: { code: string; stop: AbortController } | null = null;
  /** The change whose mistakes go back by themselves once the work stands still. */
  private due = '';
  /** The change nobody could look at. */
  private uncombed = '';

  /** Nobody waits for that look anymore: the work goes on, or the session closes. */
  private dropLook() {
    this.due = '';
    this.combRun = null;
    this.combing = false;
    if (!this.glass) return;
    this.glass.stop.abort();
    this.glass = null;
    this.checking = false;
    this.t = withSecond(this.t, null, { by: 'claude', remarks: [] });
  }

  /** What it finds stands in the session after this, unless the work went on meanwhile. After its first look it only gets what came after that. */
  private lookedAt(eyes: Reviewer): Promise<void> {
    const by = eyes.agent, key = this.lookedKey(), code = this.changeKey(), about = this.combKey(), asked = this.request, stop = new AbortController();
    const { looked, changes = [] } = this.info, topics = looked?.topics ?? {};
    const promises = this.unsettled, still = this.info.promises?.still ?? [];
    this.checking = true;
    this.t = withSecond(this.t, 'reading', { by, remarks: [] });
    const mine = { code: about, stop };
    this.glass = mine;
    const look = async () => {
      const work = changes.filter((c) => topics[c.topic]?.tree !== c.tree);
      const all = await Promise.allSettled(work.map(async (c) => this.tools.second!.look(this.info.project, c, asked, eyes, { promises, still, signal: stop.signal, ...(topics[c.topic] ? { since: topics[c.topic]! } : {}) })));
      if (this.glass !== mine) return;
      this.glass = null;
      this.checking = false;
      // the work went on meanwhile, so what it read is not what is there now
      if (key !== this.lookedKey()) { this.t = withSecond(this.t, null, { by, remarks: [] }); this.touch(); return; }
      const now = all.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])), was = this.info.second;
      // the rest of a look that failed halfway comes beside what that one found
      const found = this.partial && !was!.sent ? joined(was!.remarks, now) : now;
      // with nothing found, one that couldn't finish may not count as "no mistakes"
      const missed = all.some((r) => r.status === 'rejected'), failed = missed && !now.length;
      if (!failed) {
        this.info.second = { by, key, remarks: found, ...(missed ? { partial: true as const } : {}) };
        const seen = work.flatMap((c, i) => { const r = all[i]!; return r.status === 'fulfilled' ? [[c.topic, { tree: c.tree, base: c.base, remarks: joined(topics[c.topic]?.remarks, r.value) }] as const] : []; });
        // one that couldn't finish leaves its piece of work unseen
        this.info.looked = { code: missed ? '' : code, topics: { ...topics, ...Object.fromEntries(seen) }, repairs: this.info.looked?.repairs ?? 0 };
        const small = joined(this.info.later, found.filter((r) => r.weight === 'advice'));
        if (small.length) this.info.later = small;
      }
      this.t = withSecond(this.t, failed ? 'failed' : 'read', { by, remarks: found, ...(missed ? { partial: true as const } : {}) });
      this.touch();
    };
    this.touch();
    return look();
  }

  /** What a look is about. After mistakes went back also the tests and the docs count: a repair can be in those alone, and a test made weaker is one of them. */
  private combKey() {
    const code = this.changeKey();
    return code && this.unlooked ? `${code} ${this.lookedKey()}` : code;
  }
  /** Mistakes went back, something changed since, and nobody looked at that yet. */
  private get unlooked() { const { second } = this.info; return Boolean(second?.sent?.length && second.key !== this.lookedKey()); }
  /** The other agent saw all of the work as it is now. */
  private get seenNow() { const { looked } = this.info; return Boolean(looked?.code) && looked!.code === this.changeKey() && !this.unlooked; }
  /** It was reviewed before and is other code now. Then the agent can stop without a question, and it still has to be looked at. */
  private get changedSince() {
    const { proven, looked } = this.info;
    return Boolean((looked && !this.seenNow) || (proven?.review && proven.review !== this.changeKey()));
  }
  /** The hand-over holds a question that nobody answered. Once it stands again after words they typed, those were the answer; after buttons only what they pressed is. */
  private get asksOwn() { return Boolean(this.closing && !(this.info.stands && !this.answered.length) && asksMore(this.closing, this.lastSaid, this.answered)); }
  /** Its last words are the hand-over itself, or ask nothing: a question of the agent goes before any look. */
  private get asksNothing() {
    // beside "say done" the hand-over can hold questions of its own, and a repair would take them away unanswered
    if (this.asksOwn) return false;
    if (this.handsOver) return true;
    // the commit that Cairvio offers by itself is no question of the agent
    if (this.closing ? !(this.closing.kind === 'reply' && this.closing.title === UNKEPT) : !this.changedSince) return false;
    return !/\?(?=[\s"'”’)*_]|$)/.test(this.lastSaid.trim().split(/\n\s*\n/).at(-1)!);
  }
  /** Handed-over work that stands still, with nothing the person has to answer first. After Stop nothing starts by itself. */
  private get still() { return this.planned && this.delivered && !this.info.halted && !this.halfway && !this.waits && this.asksNothing && !this.spiking && this.info.state !== 'working' && !this.t.stages.includes('commit') && !this.pending.length && !this.trouble && !this.info.wakeAt; }
  private combs() {
    const key = this.combKey();
    return Boolean(this.tools.second && key) && this.still && !this.failing.length && (this.combing || this.due === key || (this.glass?.code !== key && !this.seenNow && this.uncombed !== key));
  }

  /** Handed-over work is looked at by the other agent before the person has to, and mistakes go back to be repaired. True when they did, or when the work isn't there anymore to go on with. */
  private async comb(): Promise<boolean> {
    if (!this.combs()) return false;
    const code = this.combKey(), { closes } = this;
    // a look at older code says nothing about this
    if (this.combRun ? this.combRun.code !== code : this.glass && this.glass.code !== code) this.dropLook();
    if (this.due !== code) await (this.combRun ??= this.startLook(code)).end;
    return this.closes !== closes || this.left || this.sendBack();
  }
  /** The look that started by itself, from finding out who looks to what came of it. */
  private combRun: { code: string; end: Promise<void> } | null = null;

  private startLook(code: string) {
    const run = { code, end: Promise.resolve() }, change = this.changeKey();
    const mine = () => this.combRun === run;
    this.combing = true;
    // closing the program before this is done means doing it again after opening it
    this.info.reading = true;
    this.touch();
    const go = async () => {
      // the caller has to know this run before it can end
      await null;
      // who looks is read from the project's settings, and that takes a moment the first time
      for (let i = 0; i < 20 && mine() && !this.other && this.still; i++) await new Promise((r) => { setTimeout(r, 150).unref?.(); });
      if (!mine()) return;
      const eyes = this.other;
      if (eyes && !eyes.full && this.still && code === this.combKey()) await this.lookedAt(eyes);
      if (!mine()) return;
      this.combRun = null;
      this.combing = false;
      const now = this.combKey();
      if (this.info.second && !this.info.second.sent && this.info.second.key === this.lookedKey()) this.due = now;
      // it costs some of the plan, so what gave nothing isn't asked again about the same code
      if (!this.seenNow && this.still && change === this.changeKey()) this.uncombed = now;
      if (!this.weighing && !this.reading && !this.guarding) delete this.info.reading;
      this.touch();
    };
    run.end = go();
    return run;
  }

  /** Sends the mistakes of the look at this code back, at most twice in a row. */
  private sendBack(): boolean {
    const { second, looked } = this.info, { notes } = this.tools;
    if (!this.due || this.due !== this.combKey() || !second || second.sent || !looked || !notes || !this.still) return false;
    const wrong = second.remarks.flatMap((r, i) => (r.weight === 'fix' ? [i] : []));
    this.due = '';
    if (!wrong.length || looked.repairs >= MOST_REPAIRS || this.tools.asks?.()) return false;
    const file = this.note(`remarks-${this.now()}.json`, wrong.map((i) => second.remarks[i]));
    // without the file the person still has the button that sends them
    if (!file) return false;
    this.info.looked = { ...looked, repairs: looked.repairs + 1 };
    this.info.second = { ...second, sent: wrong };
    this.t = withSecond(this.t, 'read', this.info.second);
    const text = repairFirst(wrong.length, file);
    // said again after opening the program, when it closed before the agent read it
    this.info.unheard = { text, why: { kind: 'stopped' } };
    this.send(text, false);
    this.info.second = { ...this.info.second, repair: 'busy' };
    return true;
  }
  /** A repair that was broken off and changed nothing didn't handle those mistakes, so the person can still send them. */
  private unsend() {
    const { second } = this.info;
    if (second?.repair !== 'cut') return;
    const { repair: _repair, sent, ...rest } = second;
    this.info.second = this.unlooked && sent ? { ...rest, sent } : rest;
    const at = this.t.items.findLast((it) => it.kind === 'second');
    if (!this.info.second.sent) this.t = { ...this.t, items: this.t.items.map((it) => { if (it !== at || it.kind !== 'second') return it; const { sent: _sent, ...card } = it; return card; }) };
  }

  /** A file for the agent, or null when it couldn't be written, like on a full disk. */
  private note(name: string, about: unknown): string | null {
    const folder = join(this.tools.notes!, this.info.id), file = join(folder, name);
    try { mkdirSync(folder, { recursive: true }); writeFileSync(file, JSON.stringify(about, null, 2)); return file; } catch (e) {
      console.error('Cairvio could not write a file for the agent:', e instanceof Error ? e.message : e);
      return null;
    }
  }

  /** The small things the person wants repaired after all. */
  fixLater(picked: number[]) {
    const chosen = this.laterAt(picked);
    if (!chosen.length || !this.tools.notes || this.over) return;
    // with a full disk this throws, and then they stay on the list
    this.tell(FIX, `remarks-${this.now()}.json`, chosen, withRemarks);
    // these come in the place of a repair that was broken off
    if (this.info.second?.repair) this.info.second = { ...this.info.second, repair: 'cut' };
    this.dropLater(picked);
  }
  laterAt(picked: number[]): Remark[] { return (this.info.later ?? []).filter((_, i) => picked.includes(i)); }
  /** It is committed: nothing goes to its agent anymore. */
  get over(): boolean { return this.t.stages.includes('commit'); }
  dropLater(picked: number[]) {
    const left = (this.info.later ?? []).filter((_, i) => !picked.includes(i));
    if (left.length) this.info.later = left; else delete this.info.later;
    this.touch();
  }

  /** Handed-over work with an app to open gets a few tests to watch. They are done out of sight, so their films are there when the person looks. */
  private async propose() {
    const { tries } = this.tools;
    const key = this.changeKey();
    if (!tries || !key || this.info.halted || !this.t.app.url || !this.planned || !this.delivered || !this.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.proposing === key || this.unproposed === key) return;
    // what was left, because it was stopped or the program closed
    if (this.info.tries?.key === key) { if (this.info.tries.tests.some((t) => !t.run && !t.waits)) this.tools.watch?.(this); return; }
    const again = triedAgain(this.info.tries?.tests ?? []);
    if (again) { this.info.tries = { key, tests: again }; this.touch(); this.tools.watch?.(this); return; }
    this.proposing = key;
    const found = await Promise.all((this.info.changes ?? []).map((c) => tries(this.info.project, c, this.request, this.unsettled))).then((all) => all.flat().slice(0, 4), () => null);
    if (this.proposing !== key) return; // the work changed meanwhile, and newer tests are on their way
    this.proposing = '';
    if (key !== this.changeKey()) return;
    // it costs some of the plan, so what gave nothing isn't asked again about the same code
    if (!found) { this.unproposed = key; return; }
    this.info.tries = { key, tests: found };
    this.touch();
    if (found.length) this.tools.watch?.(this);
  }

  /** The code with its tests, and the reading that says what to break. */
  private guardKey() { return this.compared && this.testsPassed ? `${this.lookedKey()} ${this.info.intent!.key}` : ''; }

  /** Once per hand-over whose tests pass. The person can say yes before it is known: it only warns. */
  private async guard() {
    const { guard } = this.tools;
    const key = this.guardKey(), { intent, changes = [] } = this.info;
    if (!guard || !key || this.info.halted || !this.planned || !this.delivered || !this.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.guarding === key || this.info.guards?.key === key) return;
    const all = watchedIn(intent!.points);
    if (!all.length) return;
    const work = changes.map((c) => ({ c, list: ofChange(all, c) })).filter((w) => w.list.length);
    this.guarding = key;
    // closing the program before this is done means doing it again after opening it
    this.info.reading = true;
    this.touch();
    const failed = (list: Watched[], why: string): Guarded => Object.fromEntries(list.map((w) => [w.promise, { state: 'unknown' as const, why }]));
    const found = await Promise.all(work.map(({ c, list }) => guard(this.info.project, c, list).catch(() => failed(list, 'The copy couldn’t be made'))));
    if (this.guarding !== key) return; // the work changed meanwhile, and that is being looked at
    this.guarding = '';
    if (!this.reading && !this.weighing) delete this.info.reading;
    if (key === this.guardKey()) this.info.guards = { key, list: { ...failed(all, 'Nobody could say what to break in this change'), ...(Object.assign({}, ...found) as Guarded) } };
    this.touch();
  }

  private get guarded(): Guarded | 'busy' | undefined {
    const key = this.guardKey();
    return !key ? undefined : this.guarding === key ? 'busy' : this.info.guards?.key === key ? this.info.guards.list : undefined;
  }

  /** Sends a test that guards nothing to the agent, with what was broken. */
  stronger(id: string) {
    const now = this.guarded, point = this.info.intent?.points.find((p) => p.promise === id), promise = this.promises.find((p) => p.id === id);
    const was = now && now !== 'busy' ? now[id] : undefined;
    if (was?.state !== 'missed' || was.sent || !point?.test?.off || !this.tools.notes || this.info.state === 'working' || this.t.stages.includes('commit')) return;
    const { name, at, off } = point.test;
    this.info.guards = { ...this.info.guards!, list: { ...this.info.guards!.list, [id]: { ...was, sent: true } } };
    this.tell(STRONGER, `guard-${this.now()}.json`, { promise: promise?.say ?? point.asked, test: name, testFile: at, stillPassesWhen: { file: off.file, thisCode: off.find, becomes: { never: 'false', always: 'true', nothing: 'undefined', out: 'left out', number: String(off.number) }[off.how] } }, withWeak);
  }

  /** Both sides of what is run: the code the work started from, and the code as it is now. */
  private replayKey() { const now = this.changeKey(); return now && `${(this.info.changes ?? []).map((c) => c.base).sort().join(' ')} ${now}`; }

  /** Once per change, after a hand-over with changed logic: the same input through the old and the new code. */
  private async replay() {
    const { examples } = this.tools;
    const key = this.replayKey(), changes = this.info.changes ?? [], was = this.info.examples;
    const can = runnable(changes);
    if (!examples || !key || !can || this.info.halted || !this.planned || !this.delivered || !this.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.replaying === key || was?.key === key) return;
    const plan = `${this.info.promises?.from ?? ''} ${(this.info.swaps ?? []).map((s) => s.to).join(' ')}`;
    if (can !== 'yes') { this.info.examples = { key, plan, list: [], cannot: can }; this.touch(); return; }
    this.replaying = key;
    this.touch();
    const known = was?.plan === plan ? again(was) : null;
    const found = await Promise.all(changes.filter((c) => runnable([c]) === 'yes').map(async (c) => {
      const list = known?.filter((e) => e.topic === c.topic) ?? (await examples.pick(this.info.project, c, this.request, this.plan, this.promises)).map((e) => ({ ...e, topic: c.topic }));
      return settled(list, await examples.run(this.info.project, c, list), was?.list);
    })).then((all) => all.flat().slice(0, 6), () => null);
    if (this.replaying !== key) return; // the work changed meanwhile, and newer examples are on their way
    this.replaying = '';
    // it costs some of the plan, so what failed isn't tried again on the same code
    if (key === this.replayKey()) this.info.examples = { key, plan, list: found ?? [], ...(found ? {} : { cannot: 'failed' as const }) };
    this.touch();
  }

  /** The examples for the code as it is now. */
  private get replayed(): Examples | 'busy' | undefined {
    const key = this.replayKey(), { examples } = this.info;
    if (!key || this.info.state === 'working' || this.t.stages.includes('commit')) return undefined;
    return this.replaying === key ? 'busy' : examples?.key === key ? examples : undefined;
  }

  /** The person keeps what changed, or sends it back with what came out before and now. */
  decide(n: number, choice: NonNullable<Example['choice']>) {
    const now = this.replayed;
    const e = now && now !== 'busy' ? now.list[n] : undefined;
    if (!e || !now || now === 'busy' || (e.choice && e.choice !== 'keep') || (choice === 'fix' ? e.ran?.is !== 'else' && !e.ran?.asked : !judged(e.ran)) || (choice !== 'keep' && !this.tools.notes)) return;
    this.info.examples = { ...now, list: now.list.map((x, i) => (i === n ? { ...x, choice } : x)) };
    if (choice === 'keep') { this.touch(); return; }
    this.tell(choice === 'undo' ? UNDO_RAN : e.ran?.asked ? MEANT_RAN : FIX_RAN, `example-${this.now()}.json`, { example: e.input, file: e.file, function: e.fn, arguments: e.args, ...(e.look ? { partOfTheResult: e.look } : {}), before: e.ran?.before?.say, now: e.ran?.after?.say, ...(e.ran?.why ? { alsoChanged: e.ran.why } : {}), ...(e.expect ? { shouldBe: e.expect.value, agreed: e.expect.agreed } : {}), ...(e.ran?.asked ? { asked: e.ran.asked } : {}) }, withRanFile);
  }

  private get ran() { return this.t.items.flatMap((it) => (it.kind === 'work' ? it.steps : [])); }

  /** After a hand-over: what the agent made to do this job, and can be of use again. One card for a session, and at most two small readings. */
  private async reuse() {
    const { scripts } = this.tools;
    const { topic, ran } = this, { project } = this.info;
    if (!scripts || !topic || !this.handed || this.info.halted || this.info.state === 'working') return;
    const commands = ran.slice(this.counted).flatMap((s) => (s.kind === 'run' && s.detail ? [s.detail] : []));
    this.counted = ran.length;
    scripts.used(project, commands);
    const was = this.info.reuse;
    if (this.sorting || !this.info.changes?.length || !this.closing || this.t.stages.includes('commit')) return;
    this.sorting = true;
    try {
      if (was?.list.some((h) => h.choice === 'keep')) { this.info.reuse = { ...was, kept: await scripts.kept(project, topic) }; return; }
      const found = madeHere(ran).filter((f) => !was?.seen.includes(f.id) && (f.times >= OFTEN || !was?.seen.includes(few(f.id))));
      if (!found.length || was?.list.length || (was?.readings ?? 0) >= 2) return;
      // what failed isn't tried again: it costs some of the plan
      const { list: all, read } = await scripts.sort(project, topic, this.info.id, found).catch(() => ({ list: [], read: true }));
      // asked about only when it did the same job again and again; the rest goes on the list in the Collection, without a question
      const list = scripts.found ? all.filter((h) => h.times >= OFTEN) : all;
      for (const h of all) if (!list.includes(h)) scripts.found?.(project, this.info.id, h);
      const listed = new Set(all.filter((h) => !list.includes(h)).map((h) => h.id));
      this.info.reuse = { seen: [...(was?.seen ?? []), ...found.map((f) => (listed.has(f.id) ? few(f.id) : f.id))], readings: (was?.readings ?? 0) + Number(read), list };
    } catch { /* it comes back at the next hand-over */ } finally { this.sorting = false; this.touch(); }
  }

  private get handy(): SessionView['handy'] {
    const { reuse } = this.info;
    if (!reuse || this.info.state === 'working' || this.t.stages.includes('commit')) return undefined;
    const list = reuse.list.filter((h) => !h.choice);
    return list.length || reuse.kept ? { list, ...(reuse.kept ? { kept: reuse.kept } : {}) } : undefined;
  }

  /** New work gets a brief at its first words. A try-out and a talk beside the open app never do, and neither does work another agent takes over halfway. */
  private get briefs() { return Boolean(this.tools.notes && !this.info.brief && !this.spiking && !this.info.beside && !this.info.agentId && !(this.info.earlier?.length && this.t.items.some((it) => it.kind === 'work'))); }
  private own(name: string) { return this.tools.notes ? join(this.tools.notes, this.info.id, name) : ''; }
  private takeBrief() {
    if (this.info.brief || !this.tools.notes) return;
    const b = takeBrief(this.own(BRIEF_FILE));
    if (b) this.info.brief = b;
  }
  /** The person changed a line of the brief: the agent goes by theirs from here. */
  correct(to: unknown) {
    const b = corrected(this.info.brief, to);
    if (!b || !this.tools.notes) return;
    if (this.t.stages.includes('commit')) throw Error('This work is committed already. Say in your own words what should be different.');
    this.info.brief = b;
    this.tell(CORRECTED, `brief-${this.now()}.json`, { whatItIsFor: b.for, whatGoodLooksLike: b.good, whatItMustNotBecome: b.not }, withCorrected);
  }

  /** Where the agent writes what it suggests to add. */
  private get wantedFile() { return this.tools.notes ? join(this.tools.notes, this.info.id, WANTED_FILE) : ''; }
  /** Taken once the turn is over, so nothing comes in between the work. */
  private takeWanted() {
    const all = this.info.missing ?? [], w = this.wantedFile && all.length < MOST_WANTED && (!this.wanted || this.wanted.choice) ? this.tools.wanted?.take(this.info.project, this.wantedFile) : null;
    if (w && !all.some((x) => x.id === w.id)) this.info.missing = [...all, w];
  }
  /** What it suggests now, or what came of the last one. */
  get wanted(): Wanted | undefined { const w = this.info.missing?.at(-1); return !w || w.choice === 'no' || this.info.state === 'working' ? undefined : w; }
  settleWanted(id: string, how: Pick<Wanted, 'choice' | 'into'>) {
    this.info.missing = (this.info.missing ?? []).map((w) => (w.id === id ? { ...w, ...how } : w));
    this.touch();
  }

  private get cardsFile() { return this.tools.notes ? join(this.tools.notes, this.info.id, CARDS_FILE) : ''; }
  private takeCards() {
    const all = this.info.cards ?? [], no: string[] = [], more = this.cardsFile && this.tools.cards ? takeCards(this.cardsFile, all, this.tools.cards(this.info.project), (why) => no.push(why)) : [];
    if (no.length) this.info.cardLost = no[0]!; else if (more.length) delete this.info.cardLost;
    // the same card again takes the place of the one that still waits
    if (more.length) this.info.cards = [...all.filter((c) => c.choice || c.button !== 'answer' || !more.some((m) => m.title === c.title)), ...more].slice(-MOST_KEPT_CARDS);
  }
  private get showing() { return this.chatCards.some((c) => !c.choice); }
  private get asksOnCard() { return this.chatCards.some((c) => c.button === 'answer' && !c.choice); }
  /** The ones without an answer. One that went to the board says so until the person goes on, and comes back when this work is committed. */
  private get chatCards(): ChatCard[] {
    const free = this.t.stages.includes('commit') && this.info.state !== 'working';
    return (this.info.cards ?? []).filter((c) => !c.choice || (c.choice === 'yes' && c.button === 'board' && !c.into && (free || c.fresh)));
  }
  /** The person went on: what went to the board is known. A question on a card stays until they answer it or put it away. */
  private passCards() {
    if (this.info.cards) this.info.cards = this.info.cards.map(({ fresh: _fresh, ...c }) => c);
    delete this.info.cardLost;
  }
  /** The answers on a card go to the agent. A question for one step goes first: these words would turn that step down. */
  sayFromCard(said: string) {
    if (this.pending.length) throw Error('Answer the question at the bottom first.');
    this.say(said, [], true);
  }
  /** A card that can't be shown can hold questions, so the person can have them asked in words. */
  askInWords() { const why = this.info.cardLost; if (why) this.sayFromCard(`${LOST}${why}. Ask it in your text now, or write the card again.`); }
  /** What they drew in a real program, with its picture as long as that is there. */
  private drewOf({ id, label }: { id: string; label: string }): Pointed {
    try { return { id, label, picture: `data:image/jpeg;base64,${readFileSync(join(this.tools.notes ?? '', this.info.id, smallOf(id))).toString('base64')}` }; } catch { return { id, label }; }
  }
  /** Something they had done in a real program with Cairvio's bar on it. It stands in the talk, and nothing in it is a yes to anything here. */
  doneElsewhere(words: string, reply: string, pointed?: Pointed) {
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
    return { busy, asks: this.pending.length > 0 || Boolean(kind && kind !== 'stopped') || this.waits || this.asksOnCard || (!busy && Boolean(this.info.unheard)), wonders: !busy && !this.asksNothing, halted: Boolean(this.info.halted), stuck: Boolean(kind && kind !== 'stopped'), ...(what ? { what } : {}) };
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
  settleCard(id: string, how: Pick<ChatCard, 'choice' | 'number' | 'into'>) {
    this.info.cards = (this.info.cards ?? []).map((c) => (c.id === id ? { ...c, ...how, ...(how.choice === 'yes' && c.button === 'board' ? { fresh: true as const } : {}) } : c));
    // it waited for this card alone
    if (how.choice === 'no' && this.info.state === 'needs-you' && !this.asksOnCard && !this.closing && !this.trouble && !this.pending.length) this.becomes('quiet');
    this.touch();
  }

  /** A list that can't be written now never keeps the agent from working. */
  private liked(folder: string) { try { return this.tools.likes?.hint(this.info, `${this.info.title} ${this.t.items.find((it) => it.kind === 'you')?.text ?? ''}`, folder); } catch { return undefined; } }
  /** What the person typed themselves. Only what the boxes for their own words sent counts: a button can carry an idea of an agent. */
  private get typed(): string[] { return this.t.items.flatMap((it) => (it.kind === 'you' && this.info.typed?.includes(markOf(it.text)) ? [it.text] : [])); }

  /** Has the agent put them in the project, as part of this change, or remembers that the person doesn't need them. */
  keepScripts(ids: string[], choice: 'keep' | 'no' | 'clear') {
    const { reuse } = this.info;
    const { scripts, notes } = this.tools;
    const now = this.handy;
    if (!reuse || !now || !scripts || !notes) return;
    if (choice === 'clear') { if (now.kept?.some((k) => k.spills)) this.say(CLEAR); return; }
    const picked = now.list.filter((h) => ids.includes(h.id));
    if (!picked.length) return;
    this.info.reuse = { ...reuse, list: reuse.list.map((h) => (picked.includes(h) ? { ...h, choice } : h)) };
    if (choice === 'no') { scripts.refuse(this.info.project, picked); this.touch(); return; }
    this.tell(KEEP, `keep-${this.now()}.json`, picked.map((h) => ({ name: h.name, does: h.does, ...(h.fills.length ? { differsEachTime: h.fills } : {}), ...(h.risks.length ? { careful: h.risks } : {}), whatItDidHere: join(notes, this.info.id, h.file) })), withKept);
  }

  /** The tests for the change as it is now. */
  private get tests(): TryTest[] {
    const { tries } = this.info;
    return tries && tries.key === this.changeKey() && this.info.state !== 'working' && !this.t.stages.includes('commit') ? tries.tests : [];
  }

  /** The test to do now, with the change it is for: work that goes on meanwhile makes what came of it worthless. */
  test(n: number): { key: string; test: TryTest } | null { const test = this.tests[n]; return test ? { key: this.info.tries!.key, test } : null; }

  /** The step a running test is at; null when nothing runs. */
  tryingAt(now: { test: number; step: number; hidden?: true } | null) { this.tryNow = now; this.touch(); }

  /** Whether this outcome is worth keeping: a test that was stopped halfway takes back nothing that was known. */
  keeps(key: string, n: number, run: TryRun): boolean {
    const was = this.info.tries?.key === key ? this.info.tries.tests[n] : undefined;
    return was !== undefined && (run.state !== 'stuck' || !was.run || was.run.state === 'stuck');
  }

  tried(key: string, n: number, run: TryRun) {
    this.tryNow = null;
    if (this.keeps(key, n, run)) this.info.tries = { key, tests: this.info.tries!.tests.map((t, i) => (i === n ? { ...t, run } : t)) };
    this.touch();
  }

  /** These wait for the person's press: Cairvio may not do them by itself, or the person stopped it. */
  leaves(key: string, which: number[]) {
    if (this.info.tries?.key !== key) return;
    this.info.tries = { key, tests: this.info.tries.tests.map((t, i) => (which.includes(i) && !t.run ? { ...t, waits: true as const } : t)) };
    this.touch();
  }

  /** Sends a test that went wrong to the agent, with what it did and where it stopped. */
  fixTry(n: number) {
    const found = this.test(n);
    if (found?.test.run?.state !== 'bad' || found.test.sent || !this.tools.notes) return;
    const { name, page, steps, run } = found.test;
    this.info.tries = { key: found.key, tests: this.info.tries!.tests.map((t, i) => (i === n ? { ...t, sent: true as const } : t)) };
    this.tell(FIX_TRY, `tried-${this.now()}.json`, { name, startsAt: page, steps: steps.map((s) => s.say), wentWrongAt: steps[run.steps - 1]?.say, why: run.why }, withWrong);
  }

  /** The film of a test, also once its work is committed. */
  filmed(n: number): { key: string; test: TryTest } | null { const { tries } = this.info; const test = tries?.key === this.changeKey() ? tries.tests[n] : undefined; return test ? { key: tries!.key, test } : null; }

  /** Its film turned out to be gone: nobody can see anymore that it went well. */
  unfilmed(n: number) {
    const { tries } = this.info;
    if (!this.filmed(n) || tries!.tests[n]!.run?.state !== 'good') return;
    this.info.tries = { ...tries!, tests: tries!.tests.map((t, i) => (i === n ? { ...t, run: { state: 'stuck' as const, steps: 0, why: NO_FILM } } : t)) };
    this.touch();
  }

  /** The promises that get their "also when" lines now. */
  private adding: SessionInfo['promises'] | null = null;
  /** What this work promises, with what the person changed since. */
  private get promises(): Promised[] { return inForce(this.info.promises ?? { list: [] }, this.info.swaps); }

  /** The promises the person let the code decide about. They stay settled, also when the code changes and is read again. */
  private get settled(): Point[] {
    const { points = [], settled = [] } = this.info.intent ?? {};
    return [...settled, ...points.filter((p) => p.right === 'code')].filter((p) => this.promises.some((x) => x.id === p.promise));
  }
  private get unsettled(): Promised[] { const { settled } = this; return this.promises.filter((p) => !settled.some((x) => x.promise === p.id)); }

  /** Takes the promises from the plan as soon as it is there, so the person sees before their yes what it misses. Null when there is nothing to do. */
  private promise(): Promise<void> | null {
    const { promises } = this.tools;
    if (this.finding) return this.finding;
    const waits = this.waits;
    if (!promises || this.info.halted || this.spiking || this.t.stages.includes('commit') || !(waits || (this.handed && this.planned && this.changeKey()))) return null;
    const { plan } = this;
    const find = async () => {
      const spec = this.topic ? await promises.spec(this.info.project, this.topic).catch(() => '') : '';
      const from = sourceOf(spec, plan);
      // without a plan or a spec, what was promised before still stands
      if (this.info.promises?.from === from || (this.info.promises && !plan && !inSpec(spec).length)) return;
      this.derives = true;
      this.touch();
      const list = inSpec(spec).length ? inSpec(spec) : await promises.read(this.info.project, plan, this.request, this.info.card).catch(() => asWritten(plan));
      // a newer plan came meanwhile, and that one gets its own; the mark in each id keeps proof of an older promise from counting here
      if (plan !== this.plan) return;
      const before = this.info.promises;
      const still = inSpec(spec).length ? [...(before?.still ?? []), ...(before?.list ?? []).flatMap((p) => p.also ?? [])] : [];
      const mine = this.info.promises = { from, list: list.map((p) => ({ ...p, id: `${from.slice(0, 6)}-${p.id}` })), ...(inSpec(spec).length ? { spec: true as const } : {}), ...(still.length ? { still } : {}) };
      if (!promises.also || mine.spec || !this.waits) return;
      // the promises stand there already while this is read
      this.touch();
      // apart from the rest, so a newer plan doesn't have to wait for it
      this.adding = mine;
      void promises.also(this.info.project, plan, this.request, mine.list).catch(() => []).then((also) => {
        // after a yes nothing is added anymore: the person didn't read it
        if (plan === this.plan && this.info.promises === mine && this.waits) this.info.promises = { ...mine, list: withAlso(mine.list, also) };
        if (this.adding === mine) this.adding = null;
        this.touch();
      });
    };
    this.finding = find().finally(() => {
      this.finding = null;
      this.derives = false;
      this.touch();
      if (plan !== this.plan) void this.promise();
    });
    return this.finding;
  }

  private get waits() { return this.t.items.some((it) => it.kind === 'plan' && it.state === 'open'); }

  private get promised(): PromiseView | null {
    if (this.spiking) return null;
    const { intent, changes = [], tries } = this.info;
    const now = this.changeKey();
    const read = this.t.items.findLast((it) => it.kind === 'intent');
    const view = withRuns(promised({
      promises: this.promises, reading: this.reading !== '', finding: this.derives || (this.adding !== null && this.waits), waits: this.waits,
      failed: read?.kind === 'intent' && read.state === 'failed',
      built: changes.length > 0 && !this.waits && (this.info.state !== 'working' || intent !== undefined),
      ...(intent ? { read: { points: [...intent.points, ...(intent.settled ?? [])], current: intent.key === this.readKey() } } : {}),
      still: !this.finished && !this.t.stages.includes('commit'), passed: this.testsPassed, guards: typeof this.guarded === 'object' ? this.guarded : undefined,
      tests: tries && tries.key === now ? tries.tests : [], ...(this.info.mine?.key === now ? { mine: this.info.mine.ids } : {}), asking: this.question?.kind === 'differs' ? this.question.point : undefined,
    }), this.info.examples?.key === this.replayKey() ? this.info.examples.list : []);
    return this.t.stages.includes('commit') ? whenSaved(view) : view;
  }

  /** The person wants something in the plan that they asked for and it doesn't have. */
  missed(id: string) {
    const gap = this.promises.find((p) => p.id === id && p.asked);
    if (gap && this.waits && this.tools.notes) this.tell(MISSED, `missed-${this.now()}.json`, { iAskedFor: gap.say }, withMissed);
  }

  /** The person looked at it in the app. It counts for this code only, and pressing again takes it back. */
  looked(id: string) {
    const key = this.changeKey(), was = this.info.mine?.key === key ? this.info.mine.ids : [], row = this.promised?.rows.find((r) => r.id === id);
    if (!key || this.info.state === 'working' || this.t.stages.includes('commit') || !row || !isPromise(row) || !(row.stage === 'built' || row.mine)) return;
    this.info.mine = { key, ids: was.includes(id) ? was.filter((x) => x !== id) : [...was, id] };
    this.touch();
  }

  get request(): string { return askedFor(this.info.title, this.t.items, this.info.intent?.kept ?? [], this.info.swaps, this.info.brief); }
  told(code: string, story: Story) {
    this.info.stories = Object.fromEntries([...Object.entries(this.info.stories ?? {}).filter(([k]) => k !== code), [code, story]].slice(-3));
    this.touch();
  }

  /** Sends the remarks the person picked to the agent that does the work. */
  fix(picked: number[]) {
    const { second } = this.info;
    const { notes } = this.tools;
    const sent = second?.remarks.flatMap((_, i) => (picked.includes(i) ? [i] : [])) ?? [];
    if (!second || second.sent || !sent.length || !notes || this.t.stages.includes('commit')) return;
    const file = this.note(`remarks-${this.now()}.json`, sent.map((i) => second.remarks[i]));
    if (!file) throw Error('The mistakes could not be written down for the agent');
    this.info.second = { ...second, sent };
    this.t = withSecond(this.t, 'read', this.info.second);
    const went = new Set(sent.map((i) => second.remarks[i]!.what));
    this.dropLater((this.info.later ?? []).flatMap((r, i) => (went.has(r.what) ? [i] : [])));
    this.t = youSaid(this.t, FIX);
    this.send(withRemarks(FIX, file), true);
    this.info.second = { ...this.info.second, repair: 'busy' };
  }

  /** The plan the person said yes to, or the one that waits for it. */
  get plan(): string { const p = this.t.items.findLast((it) => it.kind === 'plan' && it.state !== 'older'); return p?.kind === 'plan' ? p.text : ''; }

  /** Changes one point of the plan, also while the agent works. */
  instead(point: string, to: string) {
    const { notes } = this.tools;
    const [was, now] = [point.trim(), to.trim()];
    if (!notes || !was || !now || !pointsOf(this.plan).includes(was) || this.t.stages.includes('commit')) return;
    this.info.swaps = [...(this.info.swaps ?? []).filter((s) => s.point !== was), { point: was, to: now }];
    this.tell(CHANGED, `instead-${this.now()}.json`, { inThePlan: was, instead: now }, withSwap);
  }

  /** The person's words with a file beside them, for what isn't their own words. */
  private tell(words: string, name: string, about: unknown, how: (text: string, file: string) => string) {
    const folder = join(this.tools.notes!, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, name);
    writeFileSync(file, JSON.stringify(about, null, 2));
    this.t = youSaid(this.t, words);
    this.send(how(words, file), true);
  }

  /** The promises with what must still work, for the agent that is going to build them. Null when nothing stands under them. */
  private musts(): string | null {
    const { promises } = this;
    // an older plan promised something else
    if (!this.tools.notes || this.info.promises?.from !== sourceOf('', this.plan) || !promises.some((p) => p.also)) return null;
    return this.note(`musts-${this.now()}.json`, promises.map((p) => ({ promise: p.say, ...(p.also ? { also: p.also } : {}) })));
  }

  /** Has it built like the drawing the person picked. The button that calls this says yes to an open plan too. */
  drawn(version: string, files: string[], plays = false) {
    if (!this.info.concepts || this.t.stages.includes('commit')) return;
    const waits = this.t.items.some((it) => it.kind === 'plan' && it.state === 'open');
    if (waits && this.info.concepts.by) throw Error('The plan waits for your answer first.');
    // it would be a yes to a plan the person didn't see drawn
    if (waits && this.info.concepts.plan !== this.plan) throw Error('The plan changed after this was drawn. Have it drawn again first.');
    this.info.concepts = { ...this.info.concepts, picked: version };
    const words = plays ? USE_THIS : waits ? LIKE_THIS : `${LIKE_THIS.slice(5, 6).toUpperCase()}${LIKE_THIS.slice(6)}`;
    this.t = youSaid(this.t, words);
    const musts = waits ? this.musts() : null;
    this.send(withDrawing(musts ? withMusts(words, musts) : words, files), true);
  }

  /** Keeps the person's answer to one difference; after the last one, the agent gets them all. */
  private choose(point: Point, key: string | undefined) {
    const { intent } = this.info;
    if (!intent || (key !== 'asked' && key !== 'code')) return;
    const points = intent.points.map((p) => (p === point ? { ...p, right: key } as Point : p));
    this.info.intent = { ...intent, points, kept: [...intent.kept, ...accepted([{ ...point, right: key }])] };
    this.t = withIntent(this.t, 'read', points);
    if (open(points).length || !this.tools.notes) { this.touch(); return; }
    const folder = join(this.tools.notes, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `choices-${this.now()}.json`);
    writeFileSync(file, choices(points, 'the plan'));
    this.t = youSaid(this.t, CHOSE);
    this.send(withChoices(CHOSE, file), true);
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

  private send(text: string, person: boolean) {
    if (this.left) return;
    const rests = this.info.state !== 'working' && !this.pending.length && !this.glancing;
    const midway = person && (this.info.state === 'working' || (this.pending.length > 0 && this.under === 'working')) && !this.glancing && this.run !== null;
    // what was said before a stop is no hand-over of what comes after it
    if (this.trouble) { this.info.halfway = true; this.standing = null; this.lastSaid = ''; }
    else if (this.stillOn && !this.looking && this.changeKey()) this.info.whole = this.changeKey();
    if (person && holdsYes(text)) this.standing = null;
    else if (person && this.closing?.kind === 'reply') {
      this.standing = this.handsOver && !this.halfway ? { said: this.lastSaid, edits: this.t.edits, key: this.changeKey(), stages: this.t.stages.length } : null;
      this.ranSince = false;
    }
    this.unglance();
    if (person && this.info.state === 'working') this.more = true;
    // new words of the person are new work, and that may go back again
    if (person) this.dropLook();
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
    delete this.info.reading;
    delete this.info.stands;
    delete this.info.halted;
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
    this.unheard = { text, person };
    const again = text === this.info.unheard?.text;
    this.opening = person || again ? text : '';
    if (person || again) this.info.unheard = { text, why: { kind: 'stopped' } };
    // what it is in the middle of would end with it: then the new plugins count from the first words after that
    if (this.run && this.run === this.dated && rests && !this.underway.size && !this.run.turn && !this.run.planning && !behind(this.run) && this.info.agentId) this.part(this.run, 2000);
    this.run ??= this.start();
    this.moved = this.now();
    this.push(text, person);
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

  /** Goes on with another model from the next step; without one, with what the agent takes itself. */
  async useModel(value?: string) {
    if (value && !this.tools.models?.list().some((m) => m.value === value)) return;
    if (value) this.info.wants = value; else delete this.info.wants;
    delete this.model; // the agent says which one it is as soon as it goes on
    await this.run?.query?.setModel?.(value);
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
      const { toolbox } = this.tools, [own, ready] = await Promise.all([this.tools.plugins?.(this.cwd).catch(() => undefined), toolbox?.ready(this.info.project).catch(() => undefined)]);
      if (this.run !== run) return;
      if (notes) mkdirSync(notes, { recursive: true });
      const briefs = this.briefs;
      const hint = [(this.tools.listed?.() ?? true) ? CHOSEN : UNPICKED, this.tools.scripts?.hint(this.info.project), notes && this.liked(notes), briefs && briefHint(this.own(BRIEF_FILE)), own?.hint, toolbox && ready && toolboxHint(ready, toolbox.refused(this.info.project), Boolean(toolbox.draw)), this.cardsFile && this.tools.cards && cardsHint(this.cardsFile, this.tools.cards(this.info.project)), this.wantedFile && this.tools.wanted?.hint(this.info.project, this.wantedFile)].filter(Boolean).join('\n\n');
      const extra = this.tools.extra?.(this.info);
      run.mine = { ...extra?.mcpServers, ...(toolbox && ready ? { toolbox: toolServer((a, signal) => this.askTool(run, toolbox, a, signal), toolbox.draw && ((kind, words) => this.drawFor(run, toolbox, kind, words))) } : {}) };
      run.query = this.tools.query({
        prompt: run.inbox,
        options: {
          cwd: this.cwd,
          abortController: run.abort,
          systemPrompt: { type: 'preset', preset: 'claude_code', ...(hint ? { append: hint } : {}) },
          settingSources: ['user', 'project', 'local'],
          includePartialMessages: true,
          canUseTool: (tool, input, o) => this.mayUse(tool, input, o),
          onElicitation: confirming((tool, input, signal) => this.mayUse(tool, input, { signal, toolUseID: '' } as Parameters<CanUseTool>[2])),
          permissionMode: this.tools.asks?.() ? this.agreed.mode : 'auto',
          askWhenAutoModeCannotCheck: true,
          ...(this.info.wants ? { model: this.info.wants } : {}),
          stderr: (d) => { stderr = (stderr + d).slice(-2000); },
          ...(this.info.agentId ? { resume: this.info.agentId } : {}),
          additionalDirectories: [...(notes ? [notes] : []), ...this.agreed.dirs],
          ...this.agreed.settings,
          hooks: { PreToolUse: [{ matcher: 'Write|Edit|MultiEdit', hooks: [async (h) => { const why = h.hook_event_name === 'PreToolUse' ? this.tools.held?.(String((h.tool_input as { file_path?: unknown } | null)?.file_path ?? '')) : null; return why ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } } : {}; }] }], Stop: [{ hooks: [async (h) => { if (this.run === run && h.hook_event_name === 'Stop' && h.session_crons) this.alarms(h.session_crons.length > 0); return {}; }] }] },
          ...(run.mine.toolbox ? { env: patient(this.tools.env ?? process.env) } : this.tools.env ? { env: this.tools.env } : {}),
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
      this.halt(this.failure ?? (OFFLINE.test(why) ? { kind: 'offline' } : { kind: 'stopped', ...(why ? { detail: why } : {}) }));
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
    if (m.type !== 'tool_progress') this.moved = this.now();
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
          this.t = add(this.t, { id: `held-${m.uuid}`, kind: 'say', text: `**Held back.** ${NAMES[this.info.agent ?? 'claude'].full}’s own check didn’t let a step go through${why ? `: ${why}` : '.'}\n\nIf you do want it, say so in your own words.` });
          break;
        }
        if (m.subtype === 'background_tasks_changed') {
          this.behind = new Map(m.tasks.filter((x) => !x.ambient).map((x) => [x.task_id, this.behind.get(x.task_id) ?? { name: x.description, steps: 0, helper: /agent|workflow/.test(x.task_type) }]));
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
          this.tools.models?.keep(all.map((x) => ({ value: x.value, name: x.displayName, about: x.description, ...(x.resolvedModel ? { full: x.resolvedModel } : {}) })));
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
                : { kind: 'stopped', detail: saidBy(m) };
          return; // shown as the question above the chat, not as something the agent said
        }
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
          const began = results.flatMap((b) => { const call = b.type === 'tool_result' && this.running.get(b.tool_use_id); return call && (call.edits || call.ran) ? [call.at] : []; });
          const paths = new Map([...this.running].flatMap(([id, c]) => (/\.(?:png|jpe?g|webp)$/i.test(c.path) && !isPointed(c.path) ? [[id, resolve(this.cwd, c.path)] as const] : [])));
          this.t = applyLine(before, { ...m, message: { content: results } }, this.running);
          if (began.length) { this.stirred = true; this.ranSince = true; }
          for (const b of results) { const path = b.type === 'tool_result' && !b.is_error && before !== this.t ? paths.get(b.tool_use_id) : ''; if (path) this.ownShot = Math.max(this.ownShot, statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0); }
          if (began.length) this.tools.worked?.(this.info, Math.min(...began));
          this.takeBrief();
          void this.prove(before);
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
      const why = m.errors.join('\n');
      this.failure = OFFLINE.test(why) ? { kind: 'offline' } : { kind: 'stopped', ...(why ? { detail: why } : {}) };
    }
    if ((m.is_error || this.failure?.kind === 'stuck') && this.failure) { const { failure } = this; this.failure = null; this.halt(failure); return; }
    this.failure = null;
    this.t = cut(this.t);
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
    const back = standing && !askFrom(this.lastSaid, '') && standing.edits === this.t.edits && standing.key === this.changeKey() && (standing.key || !this.ranSince) && standing.stages === this.t.stages.length;
    if (back) this.lastSaid = standing.said;
    if (back) this.info.stands = { said: standing.said, key: standing.key }; else delete this.info.stands;
    if (!back) this.answered = [];
    this.standing = null;
    this.more = false;
    const left = lookingAt(this.t);
    if (left) this.t = { ...this.t, items: this.t.items.map((it) => (it.kind === 'seen' ? { ...it, looks: it.looks.map((l) => (l.id === left.id ? { ...l, state: 'shown' as const } : l)) } : it)) };
    this.keepLooks();
    const asked = askFrom(this.lastSaid, this.nextId()), offers = asked?.kind === 'reply' ? asked.choices.map((c) => c.key) : [];
    if (offers.includes('done')) delete this.info.halfway;
    if (this.planned && offers.includes('done')) this.info.due = 'commit'; else if (offers.includes('push')) this.info.due = 'push';
    this.closing = this.withCommit(asked);
    this.restored = back && this.closing ? { id: this.closing.id, key: standing.key } : null;
    this.takeCards();
    // a helper that ends doesn't change that it goes on later
    if (this.info.wakeAt) this.later(this.info.wakeAt); else this.becomes(this.closing || this.asksOnCard ? 'needs-you' : 'quiet');
    this.handed = true;
    if (this.info.second?.repair === 'busy') { const { repair: _repair, ...done } = this.info.second; this.info.second = done; }
    this.takeWanted();
    this.takeBrief();
    if (this.tools.notes) this.tools.likes?.heard(this.info, this.typed, join(this.tools.notes, this.info.id));
    void this.placed();
    void this.promise();
    if (!this.info.halted) this.takeLegs();
    // One last look, so the card shows what is there now that the agent stopped.
    if (this.lookAgain) { clearTimeout(this.lookAgain); this.lookAgain = null; }
    void this.look();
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

  /** The agent that can take the work over now: nothing runs, no step waits for an answer, and there is something to go on with. */
  private get free(): Agent | undefined {
    if (this.busy || this.helped.length || this.info.state === 'working' || this.info.state === 'waiting' || this.pending.length || this.checking || !this.tools.notes || !this.t.items.length) return undefined;
    return this.tools.other?.()?.agent;
  }
  /** The person lets the other agent go on, from the message box. */
  giveOver() {
    if (!this.free) throw Error('It is still busy. Stop it first, or wait until it is done.');
    this.handOver();
  }

  /** The other agent takes the work over, in the same session. The first one keeps its own part of the conversation. */
  private handOver() {
    const next = this.tools.other?.();
    const { notes } = this.tools;
    if (!next || !notes) return;
    const { trouble, unheard, run } = this;
    const from = this.info.agent ?? 'claude';
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
    this.running = new Map();
    this.tools = next.tools;
    if (this.info.agentId) this.info.earlier = [...(this.info.earlier ?? []), { agent: from, agentId: this.info.agentId }];
    delete this.info.agentId;
    // the model of the first one means nothing to the other
    if (next.wants) this.info.wants = next.wants; else delete this.info.wants;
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
      whatWasAsked: this.request, sessionFolder: this.t.topics.at(-1) ?? 'none yet', reached: this.t.stages,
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
    if (key === 'hand') { this.handOver(); return; }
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
    if (key === 'sign-in' && await this.tools.signIn()) {
      // The old process still holds the old sign-in.
      const run = this.run;
      this.run = null;
      run?.inbox.close();
      run?.abort.abort();
      this.again();
    }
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
    // its suggestion, its cards, the brief and what it heard are only read here, so writing one down is no question for the person; Codex calls every change an edit
    const file = String(input.file_path);
    // the hook does this for Claude; the others name every file of one change here
    const shut = tool === 'Write' || tool === 'Edit' ? file.split('\n').map((f) => this.tools.held?.(f)).find(Boolean) : null;
    if (shut) return Promise.resolve({ behavior: 'deny', message: shut });
    if ((tool === 'Write' || tool === 'Edit') && this.tools.notes && [WANTED_FILE, HEARD_FILE, BRIEF_FILE, CARDS_FILE, READY_FILE].some((f) => file === this.own(f)) && isPlain(file)) return Promise.resolve({ behavior: 'allow', updatedInput: input });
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
  private askPerson(question: Question, signal: AbortSignal): Promise<PermissionResult> {
    return new Promise((settle) => {
      const p: Pending = { tool: ASK_TOOL, input: {}, settle, answers: {}, question };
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
      if (ask.what !== 'use') return nowMake(ask, this.own(`plugin-${folderOf(ask.name)}`));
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
    const title = { change: 'May it change this file?', run: 'May it run this?', web: 'May it look this up?', read: 'May it read this file?', search: 'May it search here?', helper: 'May it send a helper?', other: `May it use ${s.label}?` }[s.kind];
    const choices: Choice[] = [{ key: 'no', label: 'No' }];
    if (canAlways) choices.push({ key: 'always', label: 'Yes, and don’t ask again' });
    choices.push({ key: 'yes', label: 'Yes', main: true });
    return { kind: 'allow', id, title, detail: s.detail ?? (typeof input.asks === 'string' && isAsking(tool) ? input.asks.slice(0, 600) : typeof input.file_path === 'string' ? input.file_path : tool === 'Skill' ? [input.skill, input.args].filter((x) => typeof x === 'string' && x).join(' ').slice(0, 400) : s.kind === 'other' ? JSON.stringify(input).slice(0, 400) : s.label), ...(why ? { why: why.slice(0, 300) } : {}), choices };
  }

  private settle(p: Pending, keys: string[]) {
    const q = p.question;
    if (q.kind === 'pick') {
      if (!keys.length) return;
      p.answers[q.title] = keys.join(', ');
      if (q.nth < q.of) { p.question = this.questionFor(p.tool, p.input, false, q.nth); this.touch(); return; }
      this.t = youSaid(this.t, Object.values(p.answers).join('\n'));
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
    // only where this agent can't go on at all; anywhere else the person finds the other one in the message box
    const other = this.tools.other?.();
    const hand: Choice[] = other ? [{ key: 'hand', label: `Go on with ${NAMES[other.agent].short}` }] : [];
    switch (t.kind) {
      case 'limit': return {
        kind: 'trouble', id, title: `Your ${short} plan is used up for now`, detail: 'Everything so far is saved.',
        choices: t.resetsAt ? [{ key: 'go-on', label: 'Try now' }, ...hand, { key: 'later', label: `Go on by itself at ${clock(t.resetsAt, this.now())}`, main: true }] : [...hand, { ...go, label: 'Try again' }],
      };
      case 'signin': return { kind: 'trouble', id, title: `${short} needs you to sign in`, detail: `You sign in on ${short}’s own page. This program never sees your password.`, choices: [...(NEWER.includes(this.info.agent ?? 'claude') ? [{ key: 'go-on', label: 'Try again' }] : []), ...hand, { key: 'sign-in', label: 'Sign in', main: true }] };
      case 'hooks': return this.info.agent === 'pi' ? {
        kind: 'trouble', id, title: 'Cairvio’s own part didn’t start in Pi', detail: 'Without it a commit would not wait for your yes, so nothing was started.', choices: [{ ...go, label: 'Try again' }],
      } : NEWER.includes(this.info.agent ?? 'claude') ? {
        kind: 'trouble', id, title: `${full} has no stop points here yet`,
        detail: `Until it does, a commit would not wait for your yes, so nothing was started. Cairvio can put them in ${full}’s own folder on this computer. They only do something in projects that use Cairvio.${t.tried ? ' That didn’t work just now: its settings there can’t be read, or its hooks are switched off. “Is everything set up right?” under How it goes says which.' : ''}`,
        choices: [{ key: 'go-on', label: 'Check again' }, { key: 'hold', label: 'Switch them on', main: true }],
      } : {
        kind: 'trouble', id, title: `${full} doesn’t follow Cairvio’s stop points here yet`,
        detail: `Until you approve them, a commit would not wait for your yes. Only you can do that: open ${full}, type “/hooks”, press Enter and approve what it lists. Then check again. Nothing to approve there? Then one is missing, and “Is everything set up right?” under How it goes says which.`,
        choices: [{ key: 'go-on', label: 'Check again' }, { key: 'terminal', label: `Open ${full}`, main: true }],
      };
      case 'offline': return { kind: 'trouble', id, title: `No connection to ${short}`, detail: `Everything so far is saved.${this.info.agent === 'pi' || this.info.agent === 'opencode' ? ' Does it use a model on this computer? Then turn that on first, under Settings, Agents.' : ''}`, choices: [{ ...go, label: 'Try again' }] };
      case 'stopped': return { kind: 'trouble', id, title: 'It stopped halfway', detail: 'What was finished is still there. It checks that first.', choices: [go] };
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
    this.keepLoose();
    if (this.kept !== this.t.items) { this.kept = this.t.items; this.collect(); }
    this.info.updated = this.now();
    this.tools.changed(this);
  }
}

const styleKey = (v: { kind: string; value: string }) => `style ${v.kind} ${v.value}`;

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
