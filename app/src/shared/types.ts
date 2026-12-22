/** What the window shows. The engine makes these; the window only draws them. */

export type Stage = 'plan' | 'build' | 'check' | 'commit' | 'push';

export type StepKind = 'read' | 'search' | 'change' | 'run' | 'web' | 'helper' | 'other';

export interface Step {
  id: string;
  kind: StepKind;
  label: string;
  detail?: string;
  state: 'busy' | 'ok' | 'failed';
  output?: string;
  /** A changed file, as lines that start with + or -. */
  patch?: string;
  /** How many steps a helper took itself. */
  inner?: number;
}

export type Trouble =
  | { kind: 'limit'; resetsAt?: number }
  | { kind: 'signin' }
  | { kind: 'offline' }
  | { kind: 'stopped'; detail?: string };

export interface Check {
  name: string;
  label: string;
  state: 'ok' | 'failed' | 'advice' | 'off';
  seconds?: number;
  note?: string;
}

export interface Finding { label: string; action: 'block' | 'owner' | 'advice'; where: string; why: string }
export interface ReviewRound { result: 'ready' | 'repair' | 'owner' | 'skipped'; findings: Finding[] }

export interface ChangedFile {
  path: string;
  /** The project's own name for it, or its file name in words. */
  name: string;
  kind: 'new' | 'changed' | 'gone';
  added: number;
  removed: number;
  /** The approved plan did not name it. */
  unplanned?: boolean;
}
export interface Area { path: string; name: string; files: ChangedFile[] }
export interface Changes {
  topic: string;
  base: string;
  tree: string;
  /** Every part of the app, and whether this change is in it. */
  map: { name: string; touched: boolean }[];
  areas: Area[];
}

export interface Picture { id: string; name: string }

export type Item =
  | { id: string; kind: 'you'; text: string }
  | { id: string; kind: 'say'; text: string }
  | { id: string; kind: 'work'; steps: Step[] }
  | { id: string; kind: 'plan'; text: string; state: 'open' | 'approved' | 'older' }
  | { id: string; kind: 'changes'; changes: Changes }
  | { id: string; kind: 'checks'; checks: Check[]; tries: number }
  | { id: string; kind: 'review'; rounds: ReviewRound[] }
  | { id: string; kind: 'pictures'; pictures: Picture[] }
  | { id: string; kind: 'stage'; stage: Stage }
  | { id: string; kind: 'trouble'; trouble: Trouble };

export interface Choice {
  key: string;
  label: string;
  hint?: string;
  main?: boolean;
}

/** The one question above the chat. */
export type Question =
  | { kind: 'reply'; id: string; title: string; choices: Choice[] }
  | { kind: 'pick'; id: string; title: string; choices: Choice[]; many: boolean; nth: number; of: number }
  | { kind: 'allow'; id: string; title: string; detail: string; choices: Choice[] }
  | { kind: 'plan'; id: string; title: string; plan: string; choices: Choice[] }
  | { kind: 'trouble'; id: string; title: string; detail: string; choices: Choice[] };

export type SessionState = 'working' | 'needs-you' | 'waiting' | 'quiet';

export interface SessionInfo {
  id: string;
  project: string;
  title: string;
  card?: number;
  /** Claude Code's own id, so the same session opens in a terminal too. */
  agentId?: string;
  state: SessionState;
  stages: Stage[];
  wakeAt?: number;
  /** The last look at what each session folder changed, kept because the folder goes away once the work is on main. */
  changes?: Changes[];
  updated: number;
}

export interface SessionView extends SessionInfo {
  items: Item[];
  /** Text that is still being written. */
  live: string;
  question: Question | null;
  model?: string;
  account?: 'plan' | 'key';
}

export interface Card {
  number: number;
  title: string;
  labels: string[];
  summary: string;
}

export type CardList = { ok: true; cards: Card[] } | { ok: false; why: string };

export interface Project {
  path: string;
  name: string;
  /** The project has Cairvio's stop points switched on. */
  cairvio: boolean;
}

export type Begin = { project: string; card: Card } | { project: string; text: string };

export interface Api {
  projects(): Promise<Project[]>;
  addProject(): Promise<Project | null>;
  cards(project: string): Promise<CardList>;
  sessions(): Promise<SessionInfo[]>;
  open(id: string): Promise<SessionView>;
  begin(what: Begin): Promise<string>;
  say(id: string, text: string): Promise<void>;
  answer(id: string, question: string, keys: string[]): Promise<void>;
  stop(id: string): Promise<void>;
  terminal(id: string): Promise<void>;
  patch(id: string, tree: string, path: string): Promise<string>;
  picture(id: string, picture: string): Promise<string>;
  onView(cb: (view: SessionView) => void): () => void;
  onSessions(cb: (list: SessionInfo[]) => void): () => void;
}
