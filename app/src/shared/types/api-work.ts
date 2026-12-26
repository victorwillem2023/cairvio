import type { HearApi } from '../hear';
import type { PhoneTalkApi } from '../phone-talk';
import type { ProgramSaid } from '../offers-tools';
import type { AccountNow } from '../account';
import type { BalanceApi } from '../balance';
import type { Becomes, BecomesNow } from '../becomes';
import type { BrandApi } from '../brand';
import type { CastApi } from '../cast';
import type { ClipHow, ClipNow } from '../clip';
import type { CodeMap } from '../code-map';
import type { CompassApi } from '../compass';
import type { ExamplesApi } from '../examples';
import type { FirstCommit } from '../first';
import type { Found, From } from '../found';
import type { MovesApi } from '../moves';
import type { PaneOpen, PanesNow } from '../pane';
import type { DrawnApi } from '../drawn';
import type { MapInkApi } from '../mapink';
import type { PaintApi } from '../paint';
import type { TeamApi } from '../team';
import type { MapApi } from '../partmap';
import type { PathApi } from '../path';
import type { Style } from '../scene';
import type { SoundsApi } from '../sounds';
import type { EverywhereApi } from '../everywhere';
import type { StormApi } from '../storm';
import type { TaleApi } from '../tale';
import type { Advised, Agent, AllowPlan, Allowing, BuildJob, CardList, CodeAt, Effort, Exported, Ideas, Linked, Look, MadeBy, Moment, OldOnes, PartCards, Phase, Point, Rule, Tried, Update, Whole } from './core';
import type { Advice, Agents, Binned, FindsNow, FreeTool, HabitChoice, HabitsNow, LaidPart, Local, Nearby, PartsNow, Picks, Project, Settled, Shipped, StartTool, StudioNow, StudioRule, SwitchOn, Throwing } from './session';
import type { About, Backup, BothSide, Brief, ChatGiven, Chosen, CodePlace, Doc, Drawing, Feel, Film, Goal, Heard, KeptPiece, LikeKind, Likes, LivesIn, MadeHow, NewCard, Note, OwnKind, PageCheck, PieceOpen, Place, QuickWay, Shape, Start } from './studio';

export interface WorkApi {
  projects(): Promise<Project[]>;
  /** `path`: one that was found; without it the person picks a folder. */
  addProject(path?: string): Promise<Project | null>;
  bin: {
    list(): Promise<Binned[]>;
    look(project: string): Promise<Throwing>;
    /** `files`: its folder goes after thirty days, and otherwise only Cairvio's own files in it. */
    put(project: string, files: boolean): Promise<void>;
    back(project: string): Promise<void>;
    /** Doesn't wait for the thirty days. */
    now(project: string): Promise<void>;
    onChange(cb: (all: Binned[]) => void): () => void;
  };
  /** The folders on this computer with git in them that aren't open here yet. */
  nearby(): Promise<{ found: Nearby[]; /** False when the time was up first. */ all: boolean }>;
  agents(): Promise<Agents>;
  pickAgent(agent: Agent): Promise<Agents>;
  /** Puts Cairvio's stop points for this agent on the computer. */
  holdAgent(agent: Agent): Promise<Agents>;
  /** The models on this computer, how they are doing, and turning one on or off. `start`: one of its `starts`. */
  local: { list(): Promise<Local[]>; start(url: string, start: string): Promise<Local[]>; stop(url: string): Promise<Local[]> };
  /** The model of an agent, for new work and the open sessions that didn't get one of their own; null is the one it takes itself. */
  wantModel(agent: Agent, model: string | null): Promise<Agents>; wantEffort(agent: Agent, effort: Effort | null): Promise<Agents>;
  /** The model of one session, from its next step. */
  useModel(id: string, model: string | null): Promise<void>; useEffort(id: string, effort: Effort | null): Promise<void>;
  /** Another model for one part of this card; null for what is in the list. */
  usePart(id: string, job: BuildJob, model: string | null): Promise<void>;
  /** Another agent takes a session over, when the one at work rests. */
  handOver(id: string, agent?: Agent): Promise<void>;
  cards(project: string): Promise<CardList>;
  /** Only on the board on this computer; gives the cards back with the new one. */
  addCard(project: string, card: NewCard): Promise<CardList>;
  advice(project: string): Promise<Advice | null>;
  /** The first commit of a project that has none. Null: it has one. */
  first: { look(project: string): Promise<FirstCommit | null>; make(project: string): Promise<void> };
  switchOn: { look(project: string, picks?: Picks): Promise<SwitchOn>; /** Adds it and commits only that. */ go(project: string, phase: Phase, picks?: Picks): Promise<void> };
  shipped: {
    list(project: string): Promise<Shipped[]>;
    /** Starts a session that undoes it as a new change. `later`: also what was built on top of it. */
    back(project: string, id: string, later: boolean): Promise<string>;
  };
  /** The review the project needs most now, if any. Asking takes a few seconds. */
  review: {
    next(project: string): Promise<Advised | null>;
    /** Starts it: a new session, or a terminal when only the person may decide. `other`: the second thing a card about a part offers. */
    start(project: string, id: string, other?: boolean): Promise<string | null>;
    /** Puts building that part again with the cards. Gives the next review, if any, and the cards as they are now. With cards on GitHub an agent adds it, in the session it gives. */
    card(project: string, id: string): Promise<{ next: Advised | null; cards: CardList } | { session: string }>;
    /** Has the Studio draw other ways for it, and gives the drawing. */
    draw(project: string, id: string): Promise<string>;
    /** Quiet until it gets clearly worse. */
    later(project: string, id: string): Promise<Advised | null>;
  };
  /** Newer versions of the packages the project uses. */
  packages: {
    list(project: string): Promise<Update[]>;
    /** Starts a session that brings these in, with the tests and the person's yes like any work. */
    start(project: string, names: string[], kind: Update['kind']): Promise<string>;
    /** Quiet until there is something newer. `only`: just these, as they were shown. Left out: all of them. */
    later(project: string, only?: Pick<Update, 'name' | 'kind'>[]): Promise<void>;
  };
  linked: {
    /** The project and the repos it is built on. Empty when it stands alone. `under`: the one on top the person came from. */
    list(project: string, under?: string): Promise<Linked[]>;
    /** The projects in the window that are a part of another one there: its folder, and that of the one on top. */
    groups(): Promise<Record<string, string>>;
    /** The cards of the project and of all its parts that are on this computer. */
    cards(project: string, under?: string): Promise<PartCards[]>;
    /** Opens one of them as a project. */
    open(project: string, repo: string, under?: string): Promise<Project>;
    /** Starts a session that moves the project to the newest version of one. */
    update(project: string, repo: string): Promise<string>;
  };
  /** How the app hangs together on main now, beside a month ago. */
  /** `moment`: how it was then, beside the moment `before` it. */
  whole(project: string, moment?: string, before?: string): Promise<Whole>;
  /** Moments of the code on main, from the first to now. */
  moments(project: string): Promise<Moment[]>;
  /** Lets one file break a rule, in the picture only. Null when there is nothing to try it with. */
  tryRule(project: string, name: string, kind: Rule['kind']): Promise<Tried | null>;
  ideas: {
    list(project: string): Promise<Ideas>;
    /** Has the ideas read from the code. It uses some of the person's plan. */
    read(project: string): Promise<Ideas>;
    code(project: string, where: string): Promise<CodeAt>;
    challenge(project: string, idea: string, about: string, doubt: string): Promise<Ideas>;
    keep(project: string, idea: string, about: string): Promise<Ideas>;
    /** Starts a session that changes the choice, and gives its id. */
    change(project: string, idea: string, about: string, to: string): Promise<string>;
  };
  codeMap: {
    /** The project with the repos it is built on: every part, every file, and which uses which. */
    get(project: string): Promise<CodeMap>;
    /** The first lines of a file in one of those repos. */
    file(project: string, folder: string, path: string): Promise<CodeAt>;
  };
  /** The name, the logo and the way the project talks. */
  brand: BrandApi;
  /** What the project is, in three lines. */
  compass: CompassApi;
  /** The path from idea to finished, on the page of the project. */
  path: PathApi;
  /** The parts of the project, on a map that grows with it. */
  map: MapApi;
  mapInk: MapInkApi;
  /** What was made, with its steps. */
  drawn: DrawnApi;
  /** Paint on the 3D models of a project. */
  paint: PaintApi;
  /** The agents of a project that can be called. */
  team: TeamApi;
  /** The story of a game, on the page that the Story plugin brings. */
  tale: TaleApi;
  cast: CastApi;
  moves: MovesApi;
  /** The sounds of a game, on the page that the Music plugin brings. */
  sounds: SoundsApi;
  /** The numbers of a game and the AI players that try them, on the page that the Balance plugin brings. */
  balance: BalanceApi;
  /** The pages that the plugins of this project bring. */
  pages: { list(project: string): Promise<string[]>; onChange(cb: () => void): () => void };
  /** The board to brainstorm on. */
  storm: StormApi;
  /** The person's projects on all their computers. */
  everywhere: EverywhereApi;
  allow: {
    get(project: string): Promise<Allowing>;
    /** What allowing one source writes, or with null everything that waits. It writes nothing yet. */
    plan(project: string, source: string | null): Promise<AllowPlan>;
    yes(project: string, source: string | null, stamp: string): Promise<Allowing>;
    /** Starts a session about a source, and gives its id. */
    source(project: string, source: string, what: 'look' | 'out'): Promise<string>;
    clean(project: string, kind: OldOnes['id'], id: string): Promise<string>;
    rename(project: string, path: string, name: string): Promise<Allowing>;
    /** Builds the app and times its pages. It can take minutes. */
    measure(project: string): Promise<Allowing>;
    take(project: string, what: 'speed' | 'unused'): Promise<Allowing>;
  };
  docs: {
    list(project: string): Promise<Doc[]>;
    read(project: string, path: string): Promise<{ text: string; check?: PageCheck }>;
    /** Lays the page beside the code. Takes a few minutes, and a little of the person's plan. */
    compare(project: string, path: string): Promise<PageCheck>;
    /** Starts a session that makes the page and the code agree again, the way the person chose. */
    settle(project: string, path: string, points: Point[]): Promise<string>;
  };
  /** What the sessions made, and one of those things itself. */
  made: { looks(project: string): Promise<Look[]>; list(project: string): Promise<MadeBy[]>; open(session: string, id: string): Promise<string>; /** The games that start with a double click. */ games(project: string): Promise<Exported[]>; /** Shows one in its folder on this computer. */ show(project: string, name: string): Promise<void> };
  /** What an agent suggests to add. Nothing is made before a yes. */
  wanted: { choose(session: string, id: string, choice: 'yes' | 'no'): Promise<void> };
  /** The cards an agent made for the chat. Only a press of the person does something. `given`: what they picked and typed, by the place of the block. */
  chatCard: { /** A key of the stage was pressed while a version had the keys: `Escape`, `1`, `2` or `3`. */ onKey(run: (key: string) => void): () => void; picture(session: string, id: string, name: string): Promise<string | null>; /** Puts a working version together, with the real parts of the project. */ piece(session: string, id: string, name: string): Promise<PieceOpen>; answer(session: string, id: string, given: ChatGiven): Promise<void>; /** `lives`: for an idea, where the person wants it. */ board(session: string, id: string, lives?: LivesIn): Promise<void>; /** Tries an idea in a session of its own. */ try(session: string, id: string): Promise<string | null>; later(session: string, id: string): Promise<void>; /** Has the agent ask in words what stood on a card that can't be shown. */ words(session: string): Promise<void>; /** Gives the session that builds it. */ start(session: string, id: string): Promise<string | null>; /** Takes a card that starts by itself back into the talk it came from. */ keep(session: string, id: string): Promise<void> };
  /** The shape an agent chose for the code, on its card. */
  chosen: { /** A fresh agent weighs what bothers the person. */ challenge(session: string, id: string, doubt: string): Promise<void>; keep(session: string, id: string): Promise<void>; /** Tells the agent which shape they want instead. */ other(session: string, id: string, to: string): Promise<void> };
  /** Tells the agent what the person changed in the brief. */
  brief: { correct(session: string, brief: Brief): Promise<void> };
  /** Has the agent take another way for a small choice it made. */
  decided: { change(session: string, id: string, to: string): Promise<void> };
  /** What the person likes. Each of them gives the list as it is then. */
  likes: {
    list(): Promise<Likes>;
    add(text: string): Promise<Likes>;
    change(id: string, text: string, about: LikeKind): Promise<Likes>;
    /** Why they picked or turned down the drawing with this name. */
    why(id: string, name: string, why: string): Promise<Likes>;
    /** Throws one away; with `said` only that thing they asked for. */
    drop(id: string, said?: string): Promise<Likes>;
  };
  studio: {
    list(project: string): Promise<Drawing[]>;
    /** Whether it is a game, or a repo it is built on is: that decides what Studio offers first. */
    game(project: string): Promise<boolean>;
    /** Asks for three first versions. */
    /** `style`: of a 3D scene; left out, the agent takes the one that fits the app. `own`: the id of one of the person's own kinds. */
    make(project: string, shape: Shape, words: string, style?: Style, own?: string): Promise<string>;
    /** Ready-made models that fit these words. */
    models(words: string, from?: From, what?: Found['what']): Promise<Found[]>;
    /** Puts a picture the person shows beside a drawing, and gives back its address there. */
    show(id: string, jpg: Uint8Array): Promise<string>;
    /** What was kept from scenes, the newest first. */
    kept(): Promise<KeptPiece[]>;
    /** Keeps one thing of a scene, by its number, or one material, by the name it has in there. */
    keep(scene: string, what: KeptPiece['what'], key: string): Promise<KeptPiece[]>;
    unkeep(id: string): Promise<KeptPiece[]>;
    kinds(): Promise<OwnKind[]>;
    dropKind(id: string): Promise<OwnKind[]>;
    /** Goes on from a version, with the words and the notes on it: one changed version, or three new ones. */
    again(id: string, version: string, words: string, three: boolean): Promise<void>;
    /** None of these three: three others, with what was wrong when the person says so. */
    others(id: string, why: string): Promise<void>;
    /** Draws what stopped halfway again. */
    redo(id: string): Promise<void>;
    stop(id: string): Promise<void>;
    drop(id: string): Promise<void>;
    note(id: string, note: Omit<Note, 'id'>): Promise<void>;
    unnote(id: string, note: string): Promise<void>;
    /** The file of a version, for a kind that is plain data and is shown by the window itself. */
    read(id: string, version: string): Promise<string>;
    /** Keeps what the person changed by hand. `stamp`: the one of the version it was made on, so it never lands on a newer one. */
    edit(id: string, version: string, html: string, stamp?: number): Promise<void>;
    undo(id: string, version: string): Promise<void>;
    /** Copies the screen of the running app that is open now, to change it here. */
    copy(project: string): Promise<string>;
    /** A picture of the person's own, to put in a drawing. Null when they chose none. */
    photo(id: string): Promise<string | null>;
    /** Plays what moves and gives every picture of it. */
    film(id: string, version: string, how: { phone: boolean; dark: boolean }): Promise<Film>;
    /** Saves a film or a sound where the person says. */
    keepFilm(id: string, bytes: Uint8Array, kind: 'mp4' | 'webm' | 'wav', version?: string): Promise<boolean>;
    /** The pictures of a video, one after the other. Nothing is left to do after `to` is 0. */
    frames(id: string, version: string, from: number, to: number, perSecond: number): Promise<Uint8Array[]>;
    /** Puts a picture, film or sound of the person's own beside a drawing, and gives its address there. */
    bring(id: string, bytes: Uint8Array, name: string): Promise<string>;
    /** How far the film is, from 0 to 1. */
    onFilm(cb: (done: number) => void): () => void;
    /** Saves it as a picture, where the person says, the way they see it now. */
    /** Gives the file and its folder back, or null when nothing was saved. */
    save(id: string, version: string, how: { phone: boolean; dark: boolean; /** Where a 3D scene is looked at from. */ view?: string }): Promise<string | null>;
    /** Starts a session that builds it. `made`: the film and sound files of a video or music. */
    build(id: string, version: string, made?: { name: string; bytes: Uint8Array }[]): Promise<string>;
    /** Makes the look of a drawing the style of the app, as a session with a plan first. */
    taste(id: string, version: string): Promise<string>;
    onChange(cb: (d: Drawing) => void): () => void;
  };
  /** Two versions beside each other, both running, both steered by the same keys. */
  both: {
    open(sessions: string[]): Promise<BothSide[]>;
    put(places: (Place | null)[]): Promise<void>;
    again(): Promise<void>;
    close(): Promise<void>;
    onKey(run: (key: string) => void): () => void;
  };
  choices: {
    /** The big and small choices on the page of a project. */
    of(project: string): Promise<Chosen>;
    /** Starts a session that writes them down, or with a name one that looks at that choice again. */
    look(project: string, about?: string): Promise<string>;
    /** What the person decided in the talks about a project, the newest first. */
    decided(project: string): Promise<Settled[]>;
    /** Whether this project shares them with the team, and a session that starts that. */
    shared(project: string): Promise<boolean>;
    share(project: string): Promise<string>;
    /** Starts a session about one of those, to decide it again. */
    again(project: string, session: string, about: string): Promise<string>;
  };
  examples: ExamplesApi;
  starting: {
    list(): Promise<Start[]>;
    /** Reads what an idea is, with a small AI. Null when that can't be done now: then the words are guessed by. */
    understand(words: string): Promise<Heard | null>;
    /** `board`: the ideas board it starts from; `kind`: the person said themselves whether it is a game. */
    begin(words: string, board?: string, made?: MadeHow, kind?: 'game' | 'app'): Promise<string>;
    /** Makes a first version in one go, without questions. */
    quick(words: string, board?: string, made?: MadeHow, kind?: 'game' | 'app'): Promise<string>;
    /** The programs a game can be made with, and whether they are on this computer. No project is needed for it. */
    tools(): Promise<FreeTool[]>;
    /** The engines and languages that plugins on this computer can start a project in. */
    starts(): Promise<StartTool[]>;
    /** What a game is made with, and the programs beside it. Null for anything else. */
    madeWith(project: string): Promise<{ with: string; along: string[] } | null>;
    /** Gets one of those programs, after the person's press. */
    get(tool: string, need: string): Promise<boolean>;
    /** Makes this version once more in the other way, beside it. Gives its session. */
    other(id: string, session: string, made: MadeHow): Promise<string>;
    /** Takes over what changed on its ideas board. */
    board(id: string, words: string): Promise<void>;
    /** Goes on with one that stopped before there was a version. */
    quickOn(id: string): Promise<void>;
    /** Makes another version beside the ones there are. Gives its session. */
    another(id: string, asked: string, from: string): Promise<string>;
    /** Looks at a version before it is built on, or shows what was found when nothing changed since. */
    buildOn(id: string, session: string): Promise<void>;
    /** Goes on without a look that didn't work: nothing is promised then, and nothing is known to be weak. */
    unlooked(id: string): Promise<void>;
    /** Back to playing with it. */
    playOn(id: string): Promise<void>;
    /** `choice` for something nobody asked for: keep it or take it out. For a promise: `off` when it is none. `null` takes it back. */
    settle(id: string, item: string, choice: 'keep' | 'out' | 'off' | null): Promise<void>;
    way(id: string, way: QuickWay): Promise<void>;
    /** The yes: saves the version as the start of the project, or as its example. */
    goOn(id: string): Promise<void>;
    /** `null` takes the answer back. */
    answer(id: string, q: About, answer: string | null): Promise<void>;
    /** Sets or resets what the project is built with before it is made. */
    stack(id: string, made: MadeHow | null): Promise<void>;
    /** Answers a big choice: a way, own words or `unsure`. `null` takes it back. */
    choose(id: string, choice: string, answer: string | null): Promise<void>;
    /** What sort of design they want. `null` asks it again. With looks there already, three others are drawn. */
    feel(id: string, feel: Feel | null): Promise<void>;
    /** Goes on without looking for big choices. */
    unweighed(id: string): Promise<void>;
    /** What it builds on from the other projects, by key. `null` opens that again. */
    again(id: string, keys: string[] | null): Promise<void>;
    /** Looks through the projects nobody looked at yet, for what fits here. */
    lookBack(id: string): Promise<void>;
    /** Looks at what exists already. With an answer there it only changes why they make it, unless `anew`. */
    scout(id: string, goal: Goal, anew?: boolean): Promise<void>;
    scoutStop(id: string): Promise<void>;
    /** Takes one of the twists along in the idea, by its place. `null` takes it out. */
    twist(id: string, n: number | null): Promise<void>;
    /** Reads on Steam what players say about the games that come close. */
    players(id: string): Promise<void>;
    playersStop(id: string): Promise<void>;
    /** Takes a lesson of theirs along, or leaves it. */
    lesson(id: string, lesson: string, on: boolean): Promise<void>;
    /** The folder new projects go in. `pick`: the person chooses another one. */
    where(pick: boolean): Promise<string>;
    /** Words of the person along the way: about the idea, about the looks, or about the look they picked. */
    say(id: string, text: string): Promise<void>;
    /** Makes the project in a new folder, and starts drawing its looks. */
    make(id: string, name: string, place: CodePlace, made?: MadeHow): Promise<void>;
    /** Three other looks, or the first three when that stopped halfway. */
    looks(id: string, why?: string): Promise<void>;
    /** Goes on with what stopped because nobody was signed in. */
    redo(id: string): Promise<void>;
    brief(id: string, brief: Brief): Promise<void>;
    pick(id: string, version: string): Promise<void>;
    /** Keeps the look in the project and plans the first cards. */
    agree(id: string): Promise<void>;
    /** Starts a session on one of the first cards. */
    build(id: string, card: number): Promise<string>;
    /** Forgets a project that wasn't made yet. */
    drop(id: string): Promise<void>;
    onChange(cb: (all: Start[]) => void): () => void;
  };
  backup: {
    read(): Promise<Backup>;
    choose(): Promise<Backup>;
    off(): Promise<Backup>;
    now(): Promise<Backup>;
    /** Asks which one, adds what is missing here and opens the program again. */
    back(): Promise<void>;
    onChange(run: (b: Backup) => void): () => void;
  },
  parts: {
    list(project: string): Promise<PartsNow>;
    /** Only what waits for a yes, to look again every so often. */
    laid(project: string): Promise<LaidPart[]>;
    /** Starts a session that puts a part in this app, or brings in its newer version. Gives the session. */
    use(project: string, name: string, where: string): Promise<string>;
    /** Starts a session that makes a loose copy of a part of this app, or of a whole system. */
    make(project: string, words: string, system?: boolean): Promise<string>;
    /** Starts a session that takes an effect or a material out of this game, or makes a new one (`fresh`). */
    effect(project: string, words: string, fresh: boolean): Promise<string>;
    /** What Godot shows of an effect or a material: on the shelf by its name, or one that waits by its id. */
    clip(project: string, of: { name: string } | { id: string }, how: ClipHow): Promise<ClipNow>;
    /** These give everything as it is after it. */
    keep(project: string, id: string, print: string): Promise<PartsNow>;
    no(project: string, id: string): Promise<PartsNow>;
    drop(project: string, name: string): Promise<PartsNow>;
    /** Puts one of their own in the folder of their studio. */
    share(project: string, name: string): Promise<PartsNow>;
    /** Asks for that folder, or stops using it on this computer. */
    studio(project: string, off?: boolean): Promise<PartsNow>;
  };
  /** What counts for everyone in their studio. */
  studioRules: {
    now(project: string): Promise<StudioNow>;
    set(project: string, rule: StudioRule): Promise<StudioNow>;
  };
  /** What Cairvio found in the projects that could be of use again. */
  /** Windows on the parts of a project. */
  panes: {
    list(project: string): Promise<PanesNow>;
    /** `change`: which one is compared; the newest without it. */
    open(project: string, name: string, change?: string): Promise<PaneOpen>;
    /** The window that came along with a part on the shelf. */
    part(name: string): Promise<PaneOpen>;
    /** Starts a session that makes one. */
    make(project: string, words: string): Promise<string>;
    /** The answer to a suggestion. A yes gives the session that makes it. */
    idea(project: string, find: string, yes: boolean): Promise<string | null>;
    drop(project: string, name: string): Promise<PanesNow>;
    onChange(run: (project: string) => void): () => void;
  };
  finds: {
    list(): Promise<FindsNow>;
    /** Looks through every project that changed since the last time. */
    scan(): Promise<void>;
    stop(): Promise<void>;
    /** Whether it looks by itself after finished work. */
    alone(on: boolean): Promise<FindsNow>;
    /** Starts a session in its own project that makes a loose copy. */
    save(id: string): Promise<FindsNow>;
    /** It isn't brought up again. */
    no(id: string): Promise<FindsNow>;
    onChange(run: (now: FindsNow) => void): () => void;
  };
  /** The person talks, and it becomes words on this computer. */
  hear: HearApi;
  /** The person's phone as the microphone. */
  phoneTalk: PhoneTalkApi;
  /** What the plugins and programs that are on in a project can do. `list` starts their tools and asks them; `close` stops them again. */
  offers: { list(project: string): Promise<ProgramSaid[]>; run(project: string, owner: string, name: string, fields: Record<string, unknown>): Promise<{ say: string }>; close(project: string): Promise<void> };
  /** Whether Claude knows the person on this computer. */
  account: {
    now(): Promise<AccountNow>;
    /** Opens the page to sign in on, and says whether they did. */
    signIn(): Promise<boolean>;
    onChange(run: (now: AccountNow) => void): () => void;
  };
  /** What a session makes of the words it began with. */
  becomes: {
    get(session: string): Promise<BecomesNow | null>;
    /** Tells its agent to make it something else. */
    pick(session: string, kind: Becomes): Promise<void>;
    onChange(run: (session: string) => void): () => void;
  };
  /** Floating Working together list on external programs connected to the open project. */
  overlay: {
    get(): Promise<boolean>;
    set(on: boolean): Promise<boolean>;
    project(path: string | null): Promise<void>;
    onCall(cb: (call: { project: string; role: string }) => void): () => void;
  };
  /** What the person corrects again and again, and the rules they made of it. */
  habits: {
    list(): Promise<HabitsNow>;
    /** Off throws away what was counted. The rules stay. */
    on(on: boolean): Promise<HabitsNow>;
    choose(id: string, choice: HabitChoice, all: boolean): Promise<HabitsNow>;
    rule(id: string, on: boolean): Promise<HabitsNow>;
    drop(id: string): Promise<HabitsNow>;
    /** A “never” is taken back, so it may be offered again. */
    again(rule: string): Promise<HabitsNow>;
    onChange(run: () => void): () => void;
  };
}
