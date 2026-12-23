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
  /** The agent would leave out Cairvio's stop points, because the person hasn't approved them in it. */
  | { kind: 'hooks' }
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
  /** A mark of the code in it, without tests and docs; empty when it has none. The same mark means the app does the same. */
  code?: string;
  /** Every part of the app, and whether this change is in it. */
  map: { name: string; touched: boolean }[];
  areas: Area[];
}

/** One thing you asked (or a page says), beside what the code does. */
export interface Point {
  asked: string;
  does: string;
  state: 'same' | 'differs' | 'missing' | 'extra';
  where?: string;
  /** Which side you said is right. */
  right?: 'asked' | 'code';
}
/** The code read back by an agent that didn't know the request, and laid beside it. */
export interface Intent {
  /** The change it read. */
  key: string;
  points: Point[];
  /** What you accepted earlier, so it is not asked again. */
  kept: string[];
}

/** A place in the code, or an area of the app, that Cairvio's numbers point at. `weight`: how bad, among spots of its kind. */
export interface Spot { part: string; kind: 'again' | 'spread' | 'busy' | 'untested' | 'circle'; weight: number; facts: string[] }
/** Cairvio's warning about where a card lands. `first`: it says to look at the design before the card. */
export interface Heed extends Spot { first: boolean; card?: number; around?: Around }
/** A part of the app, with the files in it that count here. */
export interface Neighbour { name: string; files: string[] }
export interface Around { name: string; usedBy: Neighbour[]; uses: Neighbour[] }
/** A value in the change that the project's style doesn't have. `same`: the style has this very value under a name. */
export interface Drifted { file: string; kind: 'colour' | 'font size' | 'corner radius' | 'gap'; value: string; same?: string }

/** What a change did to the shape of the code: only the numbers that moved. */
export interface Effect {
  topic: string;
  /** The change it was measured on. */
  code: string;
  result: 'simpler' | 'tangled' | 'mixed' | 'same';
  moved: { what: string; before: number; after: number; where: string[] }[];
  /** Parts of the app that didn't use each other before. */
  links: { from: string; to: string }[];
  /** The parts it changed, and the parts that use what changed without being changed themselves. */
  parts: string[];
  usedBy: Neighbour[];
}

/** A part of the app as the architecture page shows it. `long`: its very long functions; `tied`: its files that need each other in a circle. */
export interface Part { name: string; files: { path: string; name: string; users: number }[]; long: number; tied: number; fresh?: boolean; /** The big part it is in. */ group?: string }
/** `files`: how many files of `from` use `to`. */
export interface Level { parts: Part[]; links: { from: string; to: string; files: number; fresh?: boolean }[] }
/** The whole app: its big parts, the parts in them, and what uses what on both levels. */
export interface Whole {
  big: Level;
  small: Level;
  /** The linked repos the code uses, and the parts that use them. */
  engines: { name: string; big: Neighbour[]; small: Neighbour[] }[];
  /** The numbers that moved since `since`. Left out when the project is younger. */
  since?: { at: number; moved: Effect['moved'] };
}

/** A repo that belongs with a project, like an engine it is built on. `path`: its folder here; `at`: the version the project asks for; `latest`: a newer one. */
export interface Linked { name: string; repo: string; path?: string; at?: string; latest?: string; root?: boolean }

/** A review Cairvio's numbers ask for. */
export interface Advised {
  id: string;
  do: 'find-map' | 'review-map' | 'review-part' | 'decide';
  kind: Spot['kind'] | 'lost' | 'waiting' | 'bent';
  weight: number;
  title: string;
  facts: string[];
  why: string;
  proposal?: number;
  /** The page to read before deciding. */
  page?: string;
  around?: Around;
}

/** Something a session made. `page`: in the project's docs, at `path`; `link`: on claude.ai. */
export interface Made { id: string; kind: 'picture' | 'plan' | 'page' | 'link'; name: string; path?: string; url?: string }
export interface MadeBy { session: string; title: string; at: number; things: Made[] }

/** How hard a check is: it stops the work, it only says so, or it doesn't look. */
export type Force = 'fail' | 'advise' | 'off';
export type Phase = 'prototype' | 'pilot' | 'production';
/** From which size of card a step is done. */
export type Size = 'always' | 'small' | 'medium' | 'large' | 'never';
/** The project's own rules, as they stand in `.cairvio/levels.json`: only what differs from the phase. */
export interface Rules {
  phase?: Phase;
  checks?: Record<string, Force>;
  process?: Record<string, string>;
  replies?: 'plain' | 'technical' | 'detailed';
  reach?: 'chain' | 'direct';
  cache?: 'picked' | 'all';
}
/** What a phase holds to when the person changes nothing. `reviewAt`: from this size any change gets a fresh review. */
export interface Preset { checks: Record<string, Force>; process: Record<string, Size>; ship: 'reached' | 'all'; reviewAt?: { lines?: number; files?: number } }
export interface Settings {
  rules: Rules;
  presets: Record<Phase, Preset>;
  /** The checks with a level, and the stops nobody can loosen. */
  checks: string[];
  always: string[];
  /** How many old problems the gate knows of for a check. Only new ones count. */
  known: Record<string, number>;
  /** Marks the file the window read, so a change made elsewhere is never overwritten. */
  stamp: string;
  /** Why it can't be saved now. */
  why?: string;
}
/** Who does a step of the work, from the person's own choice of models. */
export interface Who { step: 'plan' | 'design' | 'build' | 'review'; model: string; agent?: string; effort?: string }

export type Tone = 'good' | 'warn' | 'bad' | 'plain';
/** An answer of Cairvio, drawn. */
export type Block =
  | { kind: 'bars'; title: string; rows: { label: string; value: number; says: string }[] }
  | { kind: 'list'; title?: string; rows: { text: string; note?: string; tone: Tone }[] };
/** `raw`: Cairvio's own words, always there to check. */
export interface Answer { blocks: Block[]; raw: string }
/** Something Cairvio can tell about the project without changing it. */
export interface Asking { id: string; group: string; title: string; about: string; command: string }
/** A command of Cairvio or a skill of the agent. `usage`: how it is typed; `skill`: it is said to the agent. */
export interface Command { name: string; about: string; usage: string; skill?: true; /** What to add to it, when it needs something. */ needs?: string }

/** What a drawing is for. A screen is shown for a browser and a phone; the others are pictures of one size. */
export type Shape = 'screen' | 'post' | 'story' | 'banner';
/** One way to draw it. `stamp` changes when the drawing changed without the person's own hand, so the window reads it again. */
export interface Version { id: string; letter: string; name: string; idea: string; stamp: number; /** How many of the person's own changes can be undone. */ back?: number }
/** Something the person wants changed, at the part they clicked. `at`: the way to that part, child by child. */
export interface Note { id: string; version: string; part: string; at: number[]; text: string }
/** `from`: the version it goes on from. */
export interface Round { id: string; asked: string; three: boolean; from?: string; versions: Version[] }
export interface Drawing {
  id: string;
  project: string;
  name: string;
  shape: Shape;
  at: number;
  state: 'drawing' | 'ready' | 'stopped';
  /** What the agent is busy with. */
  doing?: string;
  why?: string;
  rounds: Round[];
  notes: Note[];
  /** The first drawing of a new project: its three versions differ in their look. */
  looks?: true;
}

/** A new project, from the first sentence about it to its first card. */
export type About = 'who' | 'where' | 'offline' | 'first';
/** Something it could do first, with the part of the app that would hold it. */
export interface Wish { label: string; part: string; does: string }
export interface FirstCard { title: string; what: string; size: 'Small' | 'Medium' | 'Large'; /** The session that works on it. */ session?: string }
/** The look of the picked drawing, as far as it shows in its colours. */
export interface Taste { name: string; idea: string; colours: { name: string; day: string; night?: string }[] }
export interface Start {
  id: string;
  at: number;
  /** What the person wants to make, in their words. */
  words: string;
  name: string;
  /** Null: still being thought of. */
  wishes: Wish[] | null;
  /** The key of a choice, `unsure`, or for the last question the words of the choice itself. */
  answers: Partial<Record<About, string>>;
  /** Where the project is, once it is made. */
  path?: string;
  /** The drawing with the looks in it. */
  drawing?: string;
  /** The look the person picked, when the drawing had this many rounds. */
  picked?: { version: string; rounds: number };
  taste?: Taste;
  cards?: FirstCard[];
  /** What it is doing. */
  doing?: string;
  why?: string;
  /** The first card was started, so from here it is a project like the others. */
  done?: true;
}

/** A page of the project's docs. */
export interface Doc {
  path: string;
  title: string;
  group: string;
  /** `record`: says what was decided then; `made`: written by a program. Neither can fall behind. */
  kind: 'page' | 'record' | 'made';
  /** How many code files it names. */
  named: number;
  /** The ones that changed after the page was last written. */
  moved: { path: string; name: string }[];
  /** Names in it that don't exist anymore. */
  gone: string[];
  written?: number;
}
/** A page laid beside the code, and when. `old`: that code changed since. */
export interface PageCheck { at: number; points: Point[]; old?: boolean }

export interface Picture { id: string; name: string }

/** Something the person clicked in their app, to say what should change about it. */
export interface Pointed { id: string; label: string; picture?: string }

/** Where the window leaves room for the app, in its own pixels. */
export interface Place { x: number; y: number; width: number; height: number; phone: boolean }

export interface AppState { url: string; loading: boolean; canBack: boolean; errors: number; pointing: boolean }

/** What came of opening the app. `start`: Cairvio can start it for this session. */
export type Opened = { ok: true } | { ok: false; start: boolean; why?: string };

export type Item =
  | { id: string; kind: 'you'; text: string; pointed?: Pointed[] }
  | { id: string; kind: 'say'; text: string }
  | { id: string; kind: 'work'; steps: Step[] }
  | { id: string; kind: 'plan'; text: string; state: 'open' | 'approved' | 'older' }
  | { id: string; kind: 'changes'; changes: Changes }
  | { id: string; kind: 'checks'; checks: Check[]; tries: number }
  | { id: string; kind: 'review'; rounds: ReviewRound[] }
  | { id: string; kind: 'pictures'; pictures: Picture[] }
  | { id: string; kind: 'intent'; state: 'reading' | 'read' | 'failed'; points: Point[] }
  | { id: string; kind: 'effect'; effect: Effect }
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
  /** `why`: the reason in the agent's own words. */
  | { kind: 'allow'; id: string; title: string; detail: string; why?: string; choices: Choice[] }
  | { kind: 'plan'; id: string; title: string; plan: string; choices: Choice[] }
  | { kind: 'differs'; id: string; title: string; point: Point; nth: number; of: number; choices: Choice[] }
  | { kind: 'place'; id: string; title: string; heed: Heed; choices: Choice[] }
  | { kind: 'style'; id: string; title: string; values: Drifted[]; choices: Choice[] }
  | { kind: 'trouble'; id: string; title: string; detail: string; choices: Choice[] };

export type SessionState = 'working' | 'needs-you' | 'waiting' | 'quiet';

/** The programs that can do the work. A session keeps the one it started with. */
export type Agent = 'claude' | 'codex';

export interface SessionInfo {
  id: string;
  /** Left out: Claude Code. */
  agent?: Agent;
  project: string;
  title: string;
  card?: number;
  /** The agent's own id, so the same session opens in a terminal too. */
  agentId?: string;
  state: SessionState;
  stages: Stage[];
  wakeAt?: number;
  /** The last look at what each session folder changed, kept because the folder goes away once the work is on main. */
  changes?: Changes[];
  /** What came of reading the code back, kept because it costs a little of the plan to read again. */
  intent?: Intent;
  /** What each change did to the shape of the code, kept because the change can be gone from git later. */
  effects?: Effect[];
  /** What it made, without the bytes: those stay in the agent's own saved session. */
  made?: Made[];
  /** Its handed-over work is being read back. */
  reading?: true;
  /** Said, and never heard by the agent, with why: it couldn't start yet. Kept because the agent saves only what it heard. */
  unheard?: { text: string; why: Trouble };
  /** The warnings about a place or the style that the person answered here. */
  heeded?: string[];
  updated: number;
}

export interface SessionView extends SessionInfo {
  items: Item[];
  /** Text that is still being written. */
  live: string;
  question: Question | null;
  /** The address where the agent put its work to try, and which hand-over that was. */
  app?: { url?: string; turn: number };
  model?: string;
  account?: 'plan' | 'key';
}

export interface Card {
  number: number;
  title: string;
  labels: string[];
  summary: string;
  /** Its column on the board. */
  column?: string;
  /** The cards its text says it depends on, done or not. */
  needs?: number[];
}

/** What Cairvio says about what comes first. */
export interface Advice {
  goal?: { name: string; done: number; total: number };
  /** The cards that can be started, best first. `after`: the card, or the session without one, that changes the same files. */
  order: { number: number; reasons: string[]; equal?: boolean; after?: number | string }[];
  /** The cards that fit beside the work that is running, best first. Left out when Cairvio didn't say. */
  start?: (number | string)[];
  /** Bugs of high value outside the goal. */
  urgent: number[];
  /** Cards that can start because what they waited for is done. */
  unlocked: number[];
  /** Which cards a card waits for. */
  waits: Record<number, number[]>;
  /** The other repo a card waits for. */
  elsewhere: Record<number, string>;
  places?: { taken: number; of: number };
}

export type CardList = { ok: true; cards: Card[] } | { ok: false; why: string };

export interface Project {
  path: string;
  name: string;
  /** The project has Cairvio's stop points switched on, for at least one of the agents. */
  cairvio: boolean;
  /** The agent that has none here while the other one does. */
  without?: Agent;
}

/** Which agents are on this computer, and the one the person picked last. */
export interface Agents { here: Agent[]; pick: Agent }

export type Begin = { project: string; card: Card } | { project: string; text: string };

export interface Api {
  projects(): Promise<Project[]>;
  addProject(): Promise<Project | null>;
  agents(): Promise<Agents>;
  pickAgent(agent: Agent): Promise<Agents>;
  cards(project: string): Promise<CardList>;
  advice(project: string): Promise<Advice | null>;
  /** The review the project needs most now, if any. Asking takes a few seconds. */
  review: {
    next(project: string): Promise<Advised | null>;
    /** Starts it: a new session, or a terminal when only the person may decide. */
    start(project: string, id: string): Promise<string | null>;
    /** Quiet until it gets clearly worse. */
    later(project: string, id: string): Promise<Advised | null>;
  };
  linked: {
    /** The project and the repos it is built on. Empty when it stands alone. */
    list(project: string): Promise<Linked[]>;
    /** Opens one of them as a project. */
    open(project: string, repo: string): Promise<Project>;
    /** Starts a session that moves the project to the newest version of one. */
    update(project: string, repo: string): Promise<string>;
  };
  /** How the app hangs together on main now, beside a month ago. */
  whole(project: string): Promise<Whole>;
  docs: {
    list(project: string): Promise<Doc[]>;
    read(project: string, path: string): Promise<{ text: string; check?: PageCheck }>;
    /** Lays the page beside the code. Takes a few minutes, and a little of the person's plan. */
    compare(project: string, path: string): Promise<PageCheck>;
    /** Starts a session that makes the page and the code agree again, the way the person chose. */
    settle(project: string, path: string, points: Point[]): Promise<string>;
  };
  /** What the sessions made, and one of those things itself. */
  made: { list(project: string): Promise<MadeBy[]>; open(session: string, id: string): Promise<string> };
  studio: {
    list(project: string): Promise<Drawing[]>;
    /** Asks for three first versions. */
    make(project: string, shape: Shape, words: string): Promise<string>;
    /** Goes on from a version, with the words and the notes on it: one changed version, or three new ones. */
    again(id: string, version: string, words: string, three: boolean): Promise<void>;
    stop(id: string): Promise<void>;
    drop(id: string): Promise<void>;
    note(id: string, note: Omit<Note, 'id'>): Promise<void>;
    unnote(id: string, note: string): Promise<void>;
    /** Keeps what the person changed by hand. */
    edit(id: string, version: string, html: string): Promise<void>;
    undo(id: string, version: string): Promise<void>;
    /** Saves it as a picture, where the person says, the way they see it now. */
    save(id: string, version: string, how: { phone: boolean; dark: boolean }): Promise<boolean>;
    /** Starts a session that builds it. */
    build(id: string, version: string): Promise<string>;
    onChange(cb: (d: Drawing) => void): () => void;
  };
  starting: {
    list(): Promise<Start[]>;
    begin(words: string): Promise<string>;
    /** `null` takes the answer back. */
    answer(id: string, q: About, answer: string | null): Promise<void>;
    /** The folder new projects go in. `pick`: the person chooses another one. */
    where(pick: boolean): Promise<string>;
    /** Makes the project in a new folder, and starts drawing its looks. */
    make(id: string, name: string): Promise<void>;
    /** Three other looks, or the first three when that stopped halfway. */
    looks(id: string): Promise<void>;
    pick(id: string, version: string): Promise<void>;
    /** Keeps the look in the project and plans the first cards. */
    agree(id: string): Promise<void>;
    /** Starts a session on one of the first cards. */
    build(id: string, card: number): Promise<string>;
    /** Forgets a project that wasn't made yet. */
    drop(id: string): Promise<void>;
    onChange(cb: (all: Start[]) => void): () => void;
  };
  settings: {
    /** Null: the project doesn't use Cairvio. */
    read(project: string): Promise<Settings | null>;
    /** Writes the rules and commits only that file. */
    save(project: string, rules: Rules, stamp: string): Promise<Settings>;
    /** What a phase still asks for. */
    before(project: string, phase: Phase): Promise<string[]>;
    who(project: string): Promise<Who[]>;
    /** What can be asked, and one answer. */
    askings(): Promise<Asking[]>;
    ask(project: string, id: string): Promise<Answer>;
    commands(): Promise<Command[]>;
  };
  sessions(): Promise<SessionInfo[]>;
  open(id: string): Promise<SessionView>;
  begin(what: Begin): Promise<string>;
  say(id: string, text: string, pointed?: string[]): Promise<void>;
  answer(id: string, question: string, keys: string[]): Promise<void>;
  stop(id: string): Promise<void>;
  terminal(id: string): Promise<void>;
  patch(id: string, tree: string, path: string): Promise<string>;
  picture(id: string, picture: string): Promise<string>;
  /** The app that was built, inside the window. One at a time. */
  app: {
    /** `at`: a page of it, when the person pressed a link to that page. */
    open(session: string, at?: string): Promise<Opened>;
    start(session: string, at?: string): Promise<Opened>;
    close(): Promise<void>;
    put(place: Place | null): Promise<void>;
    cover(on: boolean): Promise<void>;
    back(): Promise<void>;
    reload(): Promise<void>;
    /** Waits for a click in the app; called again, it stops waiting. */
    point(): Promise<Pointed | null>;
    faults(): Promise<Pointed | null>;
    onState(cb: (s: AppState) => void): () => void;
  };
  onView(cb: (view: SessionView) => void): () => void;
  onSessions(cb: (list: SessionInfo[]) => void): () => void;
  /** The person clicked a notice on their desktop. */
  onShow(cb: (id: string) => void): () => void;
}
