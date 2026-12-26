import type { Since } from './since';
import type { Options, Query, SDKMessage, SDKRateLimitInfo, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Agent, Around, Changes, Effect, Effort, Example, LooseRule, Model, Pace, Point, Promised, Proof, Reach, Remark, Reuse, Reviewer, SessionInfo, SpikeNote, SpikePlace, Spot, TryTest, Wanted, Guarded, Who } from '../shared/types';
import type { Fact } from './reader';
import type { Watched } from './guards';
import type { Pair } from './replay';
import type { PullTools } from './pulls';
import type { Found } from './reuse';
import type { Shown } from './seen';
import type { Line } from './timeline';
import type { Toolbox } from './toolbox';

export type AgentQuery = (p: { prompt: AsyncIterable<SDKUserMessage>; options?: Options }) => Pick<Query, 'interrupt'> & Partial<Pick<Query, 'setPermissionMode' | 'setModel' | 'supportedModels' | 'setMcpServers' | 'applyFlagSettings'>> & { /** Changes the thinking level for later turns. */ setEffort?: (effort?: Effort) => Promise<void>; /** Not in its types yet: takes a message back that it didn't read. */ cancelAsyncMessage?: (id: string) => Promise<boolean> } & AsyncIterable<SDKMessage>;

/** What the other agent looks with. `since`: the change it saw last, and what it said about it then. */
export interface Beside { promises: Promised[]; still: string[]; known: string[]; since?: { tree: string; base?: string; remarks: Remark[] }; signal: AbortSignal }

export interface Tools<S> {
  /** How work gets on main here, and what GitHub says about a pull request. */
  pulls?: PullTools;
  /** Whether the person has a list of who does what. */
  listed?: () => boolean;
  /** Why no agent may write this file now: it is open in a real program. */
  held?: (file: string) => string | null;
  /** What the person took back in a real program since this agent last heard of that. Told once. */
  tookBack?: (session: string) => string | null;
  /** Why this command needs their yes: it does in the real app what the hidden copy of it held back. */
  bypass?: (session: string, command: string) => string | null;
  query: AgentQuery;
  /** Everything the agent says and does, as it comes. */
  heard?: (session: string, m: SDKMessage) => void;
  history: (agentId: string, project: string) => Promise<Line[]>;
  /** Opens the agent in a terminal of the person's own, in the project. */
  terminal?: (info: SessionInfo) => void;
  /** Approves a proposal for the map, or accepts looser rules, after a press of the person. They see first what they say yes to: false when they said no, `none` when there was nothing to accept anymore. */
  approveArch?: (project: string, proposal: number, topic?: string) => Promise<boolean>;
  acceptLoosened?: (project: string, topic?: string) => Promise<boolean | 'none'>;
  /** Starts a card in a session of its own. */
  startCard?: (project: string, card: number) => Promise<void>;
  /** Opens the agent's own sign-in page; true when the person is signed in afterwards. */
  signIn: () => Promise<boolean>;
  changed: (s: S) => void;
  /** More of the text that is being written, and nothing else. Without it that counts as a change. */
  wrote?: (id: string, live: string) => void;
  /** Keeps a copy of a picture or plan this session made. */
  shelve?: (session: string, id: string, src: string) => void;
  /** What a session's folder changed since it left main; null when there is nothing to see. */
  look?: (project: string, topic: string, touches: string[]) => Promise<Changes | null>;
  /** Which files of a change were written after this moment, by whoever it was. */
  since?: (project: string, c: Changes, at: number) => Promise<Since>;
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
  historyOf?: (agent: Agent) => Tools<S>['history'] | undefined;
  /** The other agents on this computer that can take the work over. */
  others?: () => Agent[];
  other?: (agent?: Agent) => { agent: Agent; tools: Tools<S>; /** The model and thinking level the person picked for it. */ wants?: string | undefined; effort?: Effort | undefined } | null;
  /** The sessions beside this one, whether two of them change the same place, and a way to reach one. */
  beside?: { others: (info: SessionInfo) => SessionInfo[]; clash: (project: string, a: Changes, b: Changes) => Promise<string[]>; tell: (id: string, words: string) => void };
  /** Who looks at a change that `built` made, and that look. */
  second?: { by: (project: string, built: Agent) => Reviewer | null; mayLook?: (project: string, built: Agent) => boolean; look: (project: string, changes: Changes, asked: string, by: Reviewer, more: Beside) => Promise<Remark[]>; /** Optional time limit in milliseconds before giving up on a hanging reviewer. */ timeoutMs?: number };
  /** The plan of the agent is used up. */
  spent?: (agent: Agent, until?: number) => void;
  /** What Claude says about how much of the plan is left. */
  room?: (r: SDKRateLimitInfo) => void;
  /** What a person could do in the app to see that the change works. */
  tries?: (project: string, changes: Changes, asked: string, promises: Promised[]) => Promise<TryTest[]>;
  /** Does those tests out of the person's sight. */
  watch?: (s: S) => void;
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
  /** Ideas of the agent itself, only in a game. */
  ideas?: { game: (folder: string, project?: string) => Promise<boolean>; refused: (project: string) => string[] };
  wanted?: { hint: (project: string, file: string) => string; take: (project: string, file: string) => Wanted | null };
  /** Looks up what the person decided in other talks, before this one starts. */
  decided?: (info: SessionInfo) => Promise<void>;
  /** What the person likes: lays what matters for this work in the folder of the session and gives a line about it, and keeps what they said about it there. */
  likes?: { hint: (info: SessionInfo, words: string, folder: string) => string; heard: (info: SessionInfo, typed: string[], folder: string) => void };
  /** Measures what the change did to the shape of the code; null when it touched none of the app. */
  weigh?: (project: string, changes: Changes) => Promise<Effect | null>;
  /** Builds the app and times its pages, when Cairvio says that is due. It can take minutes. */
  pace?: (project: string, changes: Changes, due: Proof['timed'], on: () => boolean) => Promise<Pace | null>;
  /** Runs the final check beside the hand-over, so it is ready when the person is. It costs nothing of the plan, and gives way to other work. */
  ahead?: (project: string, changes: Changes) => Promise<void>;
  /** What the person set aside about the project's code, over all its sessions. Without it no warning is brought up. */
  quiet?: { has: (project: string, spot: Spot) => boolean; keep: (project: string, spot: Spot) => void };
  around?: (project: string, path: string) => Promise<Around | null>;
  /** What a change reaches that main doesn't, the looser rules that still wait for a yes, a terminal to type it in, and a yes to a service that is kept. */
  reach?: { of: (project: string, changes: Changes) => Promise<Omit<Reach, 'key'>>; loose: (project: string, topic: string) => Promise<LooseRule[] | null>; /** Whether what is only for building is in the last release build. */ left?: (project: string, changes: Changes) => Promise<Reach['left']>; type: (project: string, topic: string) => Promise<void>; yes: (project: string, host: string) => void };
  /** The folder with what the person pointed at in their app. The agent may read the part of its own session. */
  notes?: string;
  /** Where the parts of a talk stay that are over, with a folder for each session. */
  talks?: string;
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
  /** The person's list of who does what. */
  who?: (project: string) => Promise<Who[]>;
  /** The models this agent offered last. */
  models?: { list: () => Model[]; keep: (all: Model[]) => void };
  now?: () => number;
}
