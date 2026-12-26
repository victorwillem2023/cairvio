import type { ApkLook, ApkShown, ApkState } from '../apk';
import type { LetIn, LetInTo } from '../letin';
import type { PhoneOpened, PhoneState } from '../phone';
import type { Play } from '../played';
import type { ProtectApplyOptions, ProtectStatus } from '../protect';
import type { WorkWay } from '../pull-types';
import type { SafetyAction, SafetyResult, SafetyStatus } from '../safety';
import type { ShareLook } from '../share';
import type { Agent, Also, Card, CodeAt, Effort, Job, Learned, Phase, Pickable, Plans, ReadyLists, Rules, Settings, Story, UsedNow, Way, Who } from './core';
import type { Agents, Begin, DiscardResult, Example, Fit, FitChoice, FreeTool, HowOpened, LastWords, NotIn, OpenQuestion, Peek, PlanNote, Plugin, PluginWhere, SessionInfo, SessionView, SpikeRow, TurnNow } from './session';
import type { Answer, AppState, Asking, AtopNow, AtopOpened, CodePlace, Extra, ExtraChange, Inside, Opened, PhoneWay, Place, PlaceNow, Pointed, ProgramNow, Risk, ScanInto, Script, ScriptRun, Service } from './studio';

export interface SessionApi {
  /** The one plugin Cairvio suggests here, if any. */
  fits: {
    get(project: string): Promise<Fit | null>;
    /** `add` switches on exactly what was shown, for this project only. */
    choose(project: string, id: string, choice: FitChoice): Promise<void>;
    /** Whether it suggests by itself. Without a word it only says how that stands. */
    alone(on?: boolean): Promise<boolean>;
    onChange(run: (project: string) => void): () => void;
  };
  /** Each gives the plugins as they are after it. */
  plugins: {
    list(project: string): Promise<Plugin[]>;
    /** The person picks a folder. Null: they picked none. */
    add(project: string): Promise<Plugin[] | null>;
    /** `game`: this project is a game, and these are tools for games. */
    free(project: string): Promise<{ tools: FreeTool[]; game: boolean }>;
    addFree(project: string, name: string): Promise<Plugin[]>;
    /** Gets a program that a free tool needs, with Windows' own installer. Says whether it is there afterwards. */
    get(project: string, tool: string, need: string): Promise<boolean>;
    /** The engine that the game of this session is made in, when it isn't on this computer yet and Cairvio can get it. */
    engine(session: string): Promise<{ project: string; tool: string; need: string; web: string } | null>;
    on(project: string, name: string, print: string, where: PluginWhere): Promise<Plugin[]>;
    off(project: string, name: string): Promise<Plugin[]>;
    remove(project: string, name: string): Promise<Plugin[]>;
  };
  /** Where the code goes and the cards live. */
  places: {
    services(): Promise<Service[]>;
    read(project: string): Promise<PlaceNow>;
    /** Changes it and commits that. Nothing is sent. */
    save(project: string, place: CodePlace, work: WorkWay): Promise<PlaceNow>;
    /** Whether GitHub takes work on main only through a pull request there. */
    asksForPulls(project: string): Promise<boolean>;
  };
  /** Branch protection on this computer and on GitHub/GitLab. */
  protect: {
    status(project: string): Promise<ProtectStatus>;
    apply(project: string, opts?: ProtectApplyOptions): Promise<ProtectStatus>;
  };
  settings: {
    /** Null: the project doesn't use Cairvio. */
    read(project: string): Promise<Settings | null>;
    /** Writes the rules and commits only that file. */
    save(project: string, rules: Rules, stamp: string): Promise<Settings>;
    /** What a phase still asks for. */
    before(project: string, phase: Phase): Promise<string[]>;
    who(project: string): Promise<Who[]>;
    /** What can be picked for a step. */
    pickable(): Promise<Pickable[]>;
    /** Gives a step to a model, in all projects of the person; null is the model of the session. */
    give(project: string, step: Job, to: { agent: Agent; id: string; effort?: Effort | null } | null): Promise<Who[]>;
    /** The lists that fit what the person has. `phase`: when it isn't saved yet. */
    presets(project: string, plans?: Plans, phase?: Phase): Promise<ReadyLists>;
    /** Fills in the list with one of them. */
    usePreset(project: string, id: string, plans?: Plans): Promise<Who[]>;
    /** What can be asked, and one answer. */
    askings(): Promise<Asking[]>;
    ask(project: string, id: string): Promise<Answer>;
    extras(project: string): Promise<Extra[]>;
    /** What switching an extra would change, and nothing changes yet. */
    extraLook(project: string, id: string, on: boolean): Promise<ExtraChange>;
    /** Switches it and commits only that. */
    extraSwitch(project: string, id: string, on: boolean): Promise<Extra[]>;
    learned(project: string): Promise<Learned>;
    /** Brings up again what the person said to leave for later. */
    lookNow(project: string, id: string): Promise<void>;
  };
  /** Owner-only actions offered on the Safety tab of How it goes. */
  safety: {
    status(project: string): Promise<SafetyStatus>;
    run(project: string, action: SafetyAction): Promise<SafetyResult>;
  };
  sessions(): Promise<SessionInfo[]>;
  open(id: string): Promise<SessionView>;
  /** The person looks at something else now. */
  left(id: string): Promise<void>;
  /** Out of the list. What still runs for it stops, and nothing is thrown away. False: it is in the middle of something, so the person says first that they are `sure`. */
  shut(id: string, sure?: boolean): Promise<boolean>;
  /** Back in the list. */
  unshut(id: string): Promise<void>;
  /** Stops the session, removes its worktree and branch, and clears its caches. Refuses dirty/unmerged work until `sure` is true. */
  discard(id: string, sure?: boolean): Promise<DiscardResult>;
  scripts: {
    list(project: string): Promise<Script[]>;
    /** Runs one in the project. `sure`: what can't be undone, as it stood on the page when the person said yes. */
    run(project: string, id: string, typed: string, sure: Risk[]): Promise<void>;
    stop(project: string, id: string): Promise<void>;
    /** Keeps what the agent of a session made, or says it isn't needed; `clear`: has what shouldn't be in it taken out. */
    choose(session: string, ids: string[], choice: 'keep' | 'no' | 'clear'): Promise<void>;
    onRun(cb: (now: { project: string; id: string; run: ScriptRun }) => void): () => void;
  };
  spikes: {
    list(project: string): Promise<SpikeRow[]>;
    /** Tries an idea out in a session of its own. Without a question it is the card's own one. */
    begin(project: string, question: string, card?: Card): Promise<string>;
    /** Starts the real work from what the spike taught. */
    build(session: string): Promise<string>;
    /** Throws the try-out code away. The reason when that didn't work. */
    drop(session: string): Promise<string | null>;
  };
  /** `scans`: what the person's phone sent, to go along with the words. */
  begin(what: Begin, scans?: string[]): Promise<string>;
  /** `typed`: the person wrote every word of it themselves. `plan`: they want to see the plan first. */
  say(id: string, text: string, pointed?: string[], typed?: boolean, plan?: boolean): Promise<void>;
  answer(id: string, question: string, keys: string[]): Promise<void>;
  stop(id: string): Promise<void>;
  /** Whether agents ask before each step, in all sessions. */
  asks(on: boolean): Promise<Agents>;
  /** What the person allowed for good in the folder of a session, as the agent keeps it. */
  always: { list(id: string): Promise<string[]>; takeBack(id: string, rule: string): Promise<string[]> };
  /** Starts the change in an engine that this session needs first. */
  leg(id: string, repo: string, words: string): Promise<string>;
  /** Goes on without waiting longer for that engine's session. */
  legGo(id: string, session: string): Promise<void>;
  /** Lets the other agent check the change. Takes a few minutes, and a little of the plan of that agent. */
  second(id: string): Promise<void>;
  /** Has the agent solve what GitHub says about the pull request. */
  fixPull(id: string): Promise<void>;
  /** Asks GitHub how it stands now. */
  lookPull(id: string): Promise<void>;
  /** Sends the remarks at these places to the agent that does the work. */
  fix(id: string, remarks: number[]): Promise<void>;
  /** Has the picked small things repaired, or takes them off the list. */
  /** Gives the new session when the work was committed already. */
  fixLater(id: string, picked: number[]): Promise<string | null>;
  dropLater(id: string, picked: number[]): Promise<void>;
  terminal(id: string): Promise<void>;
  /** What the change also moved: names, versions, decisions and pages. */
  also(id: string, tree: string): Promise<Also[]>;
  /** Shows a change moving. `ask` false: only when it was told before. Takes a minute, and a little of the plan. */
  story(id: string, tree: string, ask: boolean): Promise<Story | null>;
  /** Other ways to do a point of the plan. Takes a minute, and a little of the plan. */
  ways(id: string, point: string): Promise<Way[]>;
  /** What the person wants differently in the plan that waits, all in one message. `more`: what belongs to none of its points. */
  planReviewed(id: string, plan: string, notes: PlanNote[], more: string): Promise<void>;
  /** Changes that point, also while it builds. */
  instead(id: string, point: string, to: string): Promise<void>;
  /** The code that keeps a promise. */
  promiseCode(id: string, where: string): Promise<CodeAt>;
  /** Asks for a plan that has this in it too. */
  promiseMissed(id: string, promise: string): Promise<void>;
  /** The person looked at it in the app; a second time takes that back. */
  promiseMine(id: string, promise: string): Promise<void>;
  concepts: {
    /** Draws three ways it can look. */
    draw(id: string): Promise<void>;
    /** The drawing its agent asked for stopped before there was one: once more, with the same words. */
    again(id: string): Promise<void>;
    /** Has it built like this one. `made`: of a video or music, the files that were made of it. */
    pick(id: string, version: string, made?: { name: string; bytes: Uint8Array }[]): Promise<void>;
  };
  patch(id: string, tree: string, path: string): Promise<string>;
  picture(id: string, picture: string): Promise<string>;
  /** The pictures of one look at the app after a change; none when they aren't kept anymore. */
  seen(id: string, look: string): Promise<string[]>;
  /** What was said last in a session. Reading it doesn't open the session. */
  lastWords(id: string): Promise<LastWords>;
  /** What an agent saw or tried in the app, with its pictures; null when it isn't kept anymore. */
  used(id: string, which: string): Promise<UsedNow | null>;
  /** Does it once more in the person's own app, where they can follow it; pressed again, it stops. Says why when it couldn't. */
  usedShow(id: string, which: string): Promise<string | null>;
  /** The app that was built, inside the window. One at a time. */
  app: {
    /** The app of a project outside a session: the one that runs already, or the one at this address. */
    show(project: string, at?: string): Promise<Opened>;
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
    /** The person draws on top of the app; what they drew goes with their words. */
    draw(): Promise<Pointed | null>;
    drawn(how: 'done' | 'undo' | 'stop' | 'turn'): Promise<void>;
    faults(): Promise<Pointed | null>;
    /** What the app says about itself now. Null when it says nothing. */
    inside(): Promise<Inside | null>;
    /** Presses one of the app's own switches or jumps. Says what went wrong, if anything. */
    press(nth: number, id: string): Promise<string | null>;
    /** A picture of the app at this moment, with what it says about itself. */
    moment(): Promise<Pointed | null>;
    /** The app itself says something, from a menu of its own. It is a draft until the person sends it. */
    onSaid(cb: (said: { session: string; text: string; pointed?: Pointed }) => void): () => void;
    /** The app of finished work was stopped, so its page went. */
    /** The app that was open is gone. `meant`: it was closed on purpose. */
    onGone(cb: (gone: { session: string; meant: boolean }) => void): () => void;
    /** Does these tests in the app that is open, one after the other. Says why when it can't start now. */
    try(session: string, tests: number[]): Promise<string | null>;
    stopTry(): Promise<void>;
    /** The pictures of a test that ran, one per step. */
    film(session: string, test: number): Promise<string[]>;
    /** Sends a test that went wrong to the agent. */
    fixTry(session: string, test: number): Promise<void>;
    /** Keeps what changed, or has it put back or solved. */
    /** Asks the agent for a stronger test for this promise. */
    stronger(session: string, promise: string): Promise<void>;
    example(session: string, n: number, choice: NonNullable<Example['choice']>): Promise<void>;
    onState(cb: (s: AppState) => void): () => void;
  };
  /** What a game gets beside it, while it is open in the window. */
  game: import('../game').GameApi;
  players: import('../players').PlayersApi;
  /** Whole styles, tried on the app that is open without changing it. */
  style: import('../style').StyleApi;
  /** Opens the page with all proof of a change. Gives back why when it can't. */
  proof(session: string): Promise<string | null>;
  /** Papers, photos and files, from the person's phone or added here. They wait beside the words until the person sends those. */
  scan: {
    /** Lets scans come in here, and says how the phone gets there. */
    open(into: ScanInto): Promise<PhoneWay>;
    /** The code is out of sight, so without a phone the way shuts. */
    close(): Promise<void>;
    /** Adds a file or a picture of this computer. */
    add(into: ScanInto, file: File): Promise<void>;
    /** What waits for this place. */
    list(into: ScanInto): Promise<Pointed[]>;
    /** Leaves one out, and throws it away. */
    drop(id: string): Promise<void>;
    /** The list changed, or a phone came in. "shut": nothing came for long, so the way for the phone is closed. */
    onScan(cb: (what: 'shut' | null) => void): () => void;
  };
  /** Looks at the page behind a link while the person points at it. Null when it can't be shown. */
  peek(link: string): Promise<Peek | null>;
  /** What the agent does in a real program. */
  program: {
    now(session: string): Promise<ProgramNow | null>;
    /** Brings the program to the front, or opens what was made in it. Gives why that didn't work. */
    open(session: string): Promise<string>;
    onNow(cb: (n: ProgramNow | { session: string; gone: true }) => void): () => void;
  };
  /** Changing an app while it is open. */
  /** The game of a session in the real Godot, with Cairvio's bar on top. */
  atop: {
    /** `sure`: the print that came with what runs by itself, when they said yes to that. */
    open(session: string, sure?: string): Promise<AtopOpened>;
    /** Null when this session has no Godot game. */
    now(session: string): Promise<AtopNow | null>;
    save(session: string): Promise<void>;
    onNow(cb: (n: AtopNow) => void): () => void;
  };
  live: {
    /** Whether this project can be opened. */
    can(project: string): Promise<{ open: boolean }>;
    /** Opens the app with an empty talk beside it. */
    begin(project: string): Promise<string>;
    /** What the app beside this talk doesn't show. */
    notIn(session: string): Promise<NotIn>;
  };
  /** Whether the firewall of this computer lets the person's phone in. */
  letin: {
    look(to: LetInTo): Promise<LetIn>;
    /** Lets Cairvio be reached on private networks. Windows asks the person first. */
    open(): Promise<LetIn>;
    /** The same with a rule that stays, or without that again. Windows asks for this too. */
    keep(on: boolean): Promise<LetIn>;
    settings(which: 'network' | 'firewall'): Promise<void>;
  };
  /** The app that is open beside the timeline, on the person's phone. */
  phone: {
    open(session: string): Promise<PhoneOpened>;
    /** Whether there is an Expo app in this session. That can go to a phone without being open here. */
    expo(session: string): Promise<boolean>;
    stop(): Promise<void>;
    clear(): Promise<void>;
    /** Plays a location to the app on the phone, only while it is opened through Cairvio. */
    play(session: string, what: Play): Promise<void>;
    /** The routes (GPX files) in the project. */
    routes(session: string): Promise<string[]>;
    /** Hands what went wrong on the phone to the agent of this session. It comes back to go with the next message when the agent is busy or waits for an answer. */
    solve(session: string, event: string): Promise<Pointed | null>;
    /** Null once it is off again. */
    onState(cb: (s: PhoneState | null) => void): () => void;
  };
  /** The app of a session as one page on claude.ai. */
  share: {
    look(session: string): Promise<ShareLook>;
    /** Asks the agent of this session for the page. */
    make(session: string): Promise<ShareLook>;
    /** Asks it to repair what stops the page. */
    repair(session: string): Promise<ShareLook>;
    /** Opens the page in a window of its own, cut off from the web. */
    show(session: string): Promise<ShareLook>;
    /** The person's yes: opens a Claude window that puts it online. `mark`: the page they said it to. `fresh`: on a new address. */
    put(session: string, mark: string, fresh: boolean): Promise<ShareLook>;
    /** Waits for that window no longer. */
    stop(session: string): Promise<ShareLook>;
    open(session: string): Promise<void>;
  };
  /** An app file for Android of the Expo app in a session. One is made at a time. */
  apk: {
    look(session: string): Promise<ApkLook>;
    /** `key`: what the person said about the key of this app: "new", or the print of the one it is. */
    make(session: string, key?: string): Promise<ApkLook>;
    /** It answers once everything the build started is gone. */
    cancel(): Promise<void>;
    /** Opens the door for the file that was made last, and shuts any other. */
    show(session: string): Promise<ApkShown>;
    shut(): Promise<void>;
    /** Lets the person point at the folder with the Android tools. */
    tools(session: string): Promise<ApkLook>;
    /** Installs Node.js, as when Cairvio starts for the first time. */
    node(session: string): Promise<ApkLook>;
    /** Hands what went wrong to the agent of this session, the way `phone.solve` does. */
    solve(session: string): Promise<Pointed | null>;
    onState(cb: (s: ApkState) => void): () => void;
  };
  onView(cb: (view: SessionView) => void): () => void;
  /** The text that is being written, and nothing else of the session. */
  onLiveText(cb: (now: { id: string; live: string }) => void): () => void;
  onSessions(cb: (list: SessionInfo[]) => void): () => void;
  /** Cairvio's own list can't be written for a while: the file that stays shut, or nothing once it is saved. */
  onUnsaved(cb: (file: string) => void): () => void;
  /** What went wrong before this window opened. */
  opened(): Promise<HowOpened>;
  /** The queue for this computer, over all projects. */
  turns: {
    now(): Promise<TurnNow[]>;
    /** Lets work that waits until the person is away start now. */
    go(id: string): Promise<void>;
    onChange(cb: (all: TurnNow[]) => void): () => void;
  };
  /** Everything that waits for the person, over all projects, what holds up the most work first. */
  openQuestions(): Promise<OpenQuestion[]>;
  /** The person clicked a notice on their desktop. */
  onShow(cb: (id: string) => void): () => void;
}
