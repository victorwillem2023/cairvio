import type { Found } from '../found';
import type { Scene, Style } from '../scene';
import type { Agent, Changes, Check, Drifted, Effect, Heed, Point, ReachAsk, ReviewRound, Stage, Step, Taste, Tone, Trouble, TryTest } from './core';

/** An answer of Cairvio, drawn. */
export type Block =
  | { kind: 'bars'; title: string; rows: { label: string; value: number; says: string }[] }
  | { kind: 'list'; title?: string; rows: { text: string; note?: string; tone: Tone }[] };
/** `raw`: Cairvio's own words, always there to check. */

/** `raw`: Cairvio's own words, always there to check. */
export interface Answer { blocks: Block[]; raw: string }
/** Something Cairvio can tell about the project without changing it. */

/** Something Cairvio can tell about the project without changing it. */
export interface Asking { /** The part of “How it goes” it stands in. */ tab: 'week' | 'safety'; id: string; group: string; title: string; about: string }
/** A part of Cairvio a project can do without. */

/** A part of Cairvio a project can do without. */
export interface Extra { id: string; name: string; about: string; on: boolean }
/** What switching one changes. `why`: it can't be done right now. */

/** What switching one changes. `why`: it can't be done right now. */
export interface ExtraChange { files: string[]; why?: string }

/** What a drawing is for. A screen is shown for a browser and a phone, a scene is 3D and can be turned, a sprite is pixels that move, video and music play; the others are pictures of one size. */

/** What a drawing is for. A screen is shown for a browser and a phone, a scene is 3D and can be turned, a sprite is pixels that move, video and music play; the others are pictures of one size. */
export type Shape = 'screen' | 'post' | 'story' | 'banner' | 'scene' | 'sprite' | 'video' | 'music' | 'own';
/** A kind of drawing the person added: a still page of one size. `holds`: what is always in it. */

/** A kind of drawing the person added: a still page of one size. `holds`: what is always in it. */
export interface OwnKind { id: string; name: string; gives: string; holds: string[]; width: number; height: number }
/** Something an agent missed here and suggests to add. `kind`: a kind of drawing, with its size. `into`: the session that makes it. */

/** Something an agent missed here and suggests to add. `kind`: a kind of drawing, with its size. `into`: the session that makes it. */
export interface Wanted { id: string; make: 'kind' | 'plugin' | 'part' | 'rewrite'; name: string; why: string; gives: string; holds: string[]; width?: number; height?: number; choice?: 'yes' | 'no'; into?: string; }
/** `piece`: a file in the folder of the session that starts a small working version, to try before picking. */

/** `piece`: a file in the folder of the session that starts a small working version, to try before picking. */
export interface ChatOption { name: string; says?: string; picture?: string; piece?: string }
/** `page`: where it runs, closed off. `own`: the code of the project is in it; without that it is only an example. */

/** `page`: where it runs, closed off. `own`: the code of the project is in it; without that it is only an example. */
export interface PieceOpen { page: string; own: boolean }
/** What a card in the chat can be made of. `picture`: the name of a file in the folder of the session. `advise`: the option the agent would take, picked already. */

/** What a card in the chat can be made of. `picture`: the name of a file in the folder of the session. `advise`: the option the agent would take, picked already. */
export type ChatBlock = { is: 'text'; say: string } | { is: 'points'; points: string[] } | { is: 'picture'; picture: string; say: string } | { is: 'choose'; say: string; from: ChatOption[]; many?: true; why?: string; advise?: string } | { is: 'ask'; say: string };
/**
 * A card an agent put together for the chat. `button`: the one thing it does. `number`: its card on the board; `fresh`: it went there and the person said nothing
 * since. `into`: the session that builds it.
 */
/** Where a new system of a game would live: only there, on the shelf for other games as well, or as a skill for the agent. */

/**
 * A card an agent put together for the chat. `button`: the one thing it does. `number`: its card on the board; `fresh`: it went there and the person said nothing
 * since. `into`: the session that builds it.
 */
/** Where a new system of a game would live: only there, on the shelf for other games as well, or as a skill for the agent. */
export type LivesIn = 'game' | 'shelf' | 'skill';

export interface ChatCard { /** An idea of the agent itself. `why`: what in this game asks for it; `lives`: where the agent would put it. */ idea?: { why: string; lives: LivesIn; /** The session that tries it out. */ tried?: string; /** Built and on main: under this id it stands on "Found in your projects". */ found?: string }; id: string; title: string; blocks: ChatBlock[]; button: 'answer' | 'board'; kind?: NewCard['kind']; choice?: 'yes' | 'no'; number?: number; fresh?: true; into?: string }
/** One way to draw it. `stamp` changes when the drawing changed without the person's own hand, so the window reads it again. */

/** One way to draw it. `stamp` changes when the drawing changed without the person's own hand, so the window reads it again. */
export interface Version { id: string; letter: string; name: string; idea: string; stamp: number; /** How many of the person's own changes can be undone. */ back?: number; /** When the person last changed it by hand, and how often. */ hand?: { at: number; times: number } }
/** Something the person wants changed, at the part they clicked. `at`: the way to that part, child by child; in a 3D scene the number of the thing; in a sprite the picture, 1 when it is for every picture of the movement, and the area in pixels; in video and music the track, from and to in seconds, and the clip when it is a whole one. */

/** Something the person wants changed, at the part they clicked. `at`: the way to that part, child by child; in a 3D scene the number of the thing; in a sprite the picture, 1 when it is for every picture of the movement, and the area in pixels; in video and music the track, from and to in seconds, and the clip when it is a whole one. */
export interface Note { id: string; version: string; part: string; at: number[]; text: string; like?: Like }
/**
 * Something the person showed: "make it like this". `file`: its address beside the drawing, or empty when only what was measured is kept. `take`: what to take over from it, in the words
 * they chose from. `measured`: what the program measured in it, in words, such as the colours of a picture.
 */

/**
 * Something the person showed: "make it like this". `file`: its address beside the drawing, or empty when only what was measured is kept. `take`: what to take over from it, in the words
 * they chose from. `measured`: what the program measured in it, in words, such as the colours of a picture.
 */
export interface Like { file: string; name: string; take: string[]; measured: string }
/** Something from a scene that is kept, to use again in any scene. The scene holds only that one thing, or a ball that wears the material. */

/** Something from a scene that is kept, to use again in any scene. The scene holds only that one thing, or a ball that wears the material. */
export interface KeptPiece { id: string; name: string; what: 'thing' | 'material'; at: number; scene: Scene }
/** `from`: the version it goes on from. */

/** `from`: the version it goes on from. */
export interface Round { id: string; /** When it was asked for. */ at?: number; asked: string; three: boolean; from?: string; versions: Version[]; /** What the person asked for in it, each in their own words. */ said?: Asked[]; /** What was asked, when `asked` says only why the three before it were wrong. */ request?: string }
/** `part`: what they pointed at. `shown`: what to take over from the example they showed, and what was measured in it. */

/** `part`: what they pointed at. `shown`: what to take over from the example they showed, and what was measured in it. */
export interface Asked { text: string; part?: string; shown?: string }
/** What the person likes, over all their projects. It stays on this computer. */

/** What the person likes, over all their projects. It stays on this computer. */
export type LikeKind = 'all' | 'screen' | 'picture' | 'scene' | 'sprite' | 'video' | 'music';
/** `heard`: the session they said it in; left out, they wrote it down themselves. */

/** `heard`: the session they said it in; left out, they wrote it down themselves. */
export interface LikedLine { id: string; at: number; text: string; about: LikeKind; heard?: string }
/** What came of one drawing: `picked` the ones they went on with, the last one first, `not` the ones they turned down, `said` what they asked for on the way. */

/** What came of one drawing: `picked` the ones they went on with, the last one first, `not` the ones they turned down, `said` what they asked for on the way. */
export interface LikedPick { id: string; at: number; project: string; name: string; about: LikeKind; picked: { name: string; idea: string; why?: string }[]; not: { name: string; idea: string; why?: string }[]; said: Asked[] }

export interface Likes { lines: LikedLine[]; picks: LikedPick[] }
/** What a new piece of work is for, in three short lines. An agent fills it in; `own`: the lines the person corrected. */

/** What a new piece of work is for, in three short lines. An agent fills it in; `own`: the lines the person corrected. */
export interface Brief { for: string; good: string; not: string; own?: ('for' | 'good' | 'not')[] }

export interface Drawing {
  id: string;
  project: string;
  name: string;
  shape: Shape;
  /** The kind it is, when that is one of the person's own. */
  own?: OwnKind;
  at: number;
  state: 'drawing' | 'ready' | 'stopped';
  /** What the agent is busy with. */
  doing?: string;
  why?: string;
  rounds: Round[];
  notes: Note[];
  /** The first drawing of a new project: its three versions differ in their look. */
  style?: Style; looks?: true;
  /** The session it was drawn for: three ways its card can look. */
  session?: string;
}

/** A drawing that moves, picture by picture. */

/** A drawing that moves, picture by picture. */
export interface Film { width: number; height: number; perSecond: number; pictures: Uint8Array[] }

/** A new project, from the first sentence about it to its first card. */

/** A new project, from the first sentence about it to its first card. */
export type About = 'who' | 'where' | 'offline' | 'first';
/** Something it could do first, with the part of the app that would hold it. */

/** Something it could do first, with the part of the app that would hold it. */
export interface Wish { label: string; part: string; does: string }

export interface FirstCard { title: string; what: string; size: 'Small' | 'Medium' | 'Large'; /** The session that works on it. */ session?: string }
/** The look of the picked drawing, as far as it shows in its colours. */

/** A place online that Cairvio knows by name. `newPage`: where a person makes an empty project there; `cards`: its board can hold the cards. */
export interface Service { value: string; name: string; newPage: string; address: string; cards?: true }
/** Where a project's code goes (no address: only this computer) and where its cards live. */

/** Where a project's code goes (no address: only this computer) and where its cards live. */
export interface CodePlace { address?: string; cards: 'cairvio' | 'github' }
/** The same as it is now. `cards`: null when nobody chose yet. */

/** The same as it is now. `cards`: null when nobody chose yet. */
export interface PlaceNow { code: { value: string; name: string; address?: string }; cards: CodePlace['cards'] | null }
/** A choice about how the app is built that is hard to undo. `ways`: the advice stands first; `parts`: a small drawing, as names in a row. `picked`: the label of a way, the person's own words, or `unsure`. */

/** A choice about how the app is built that is hard to undo. `ways`: the advice stands first; `parts`: a small drawing, as names in a row. `picked`: the label of a way, the person's own words, or `unsure`. */
export interface BigChoice {
  id: string; about: string; ask: string; why: string;
  /** `again`: the sign, later, that this way no longer fits. */
  ways: { label: string; means: string; parts: string[]; again: string }[];
  because: string; undo: string;
  picked?: string;
}
/** The choices Cairvio looked for in a new project. `small`: what it chose itself. `failed`: it couldn't look. */

/** The choices Cairvio looked for in a new project. `small`: what it chose itself. `failed`: it couldn't look. */
export interface Weighed { big: BigChoice[]; small: { about: string; chose: string }[]; busy?: true; failed?: true }
/** The choices on the page of a project. */

/** The choices on the page of a project. */
export interface Chosen { big: { about: string; chose: string; why: string; instead: string[]; again: string; undo: string; by: string }[]; small: { about: string; chose: string }[] }
/** Something the person said or did in the start of a project. `round`: what was drawn for it. */

/** Something the person said or did in the start of a project. `round`: what was drawn for it. */
export interface Did {
  id: string;
  at: number;
  kind: 'words' | 'answer' | 'brief' | 'choice' | 'unfit' | 'asked' | 'others' | 'picked' | 'yes';
  text: string;
  /** The question, the big choice or the line of the brief it changed, and what stood there. */
  about?: string;
  was?: string;
  round?: string;
  version?: string;
  /** It is about the looks, so every later three hear it too. */
  look?: true;
  /** It was asked again together with what came next. */
  joined?: true;
}
/** Something of another project that fits a new one. `app`: where it comes from; `why`: what it would do here; `licence`: only when it has one of someone's. */

/** Something of another project that fits a new one. `app`: where it comes from; `why`: what it would do here; `licence`: only when it has one of someone's. */
export interface Again { key: string; name: string; app: string; does: string; why: string; kind: FindKind; licence?: string; use?: boolean; /** It hangs on much of its project, so an agent makes a loose copy first. */ loose?: true; /** The session that makes that copy, until the person kept it or not. */ into?: string; /** `yours`: it asks something, or the copy waits for a yes; `stopped`: nothing comes of it anymore. */ making?: 'working' | 'yours' | 'stopped' }
/** Why someone makes something. What exists already weighs differently for each. */

/** Why someone makes something. What exists already weighs differently for each. */
export type Goal = 'fun' | 'known' | 'earn';
/** Something that exists already. `unopened`: it came by in a search, and its own page wasn't read. */

/** Something that exists already. `unopened`: it came by in a search, and its own page wasn't read. */
export interface Rival { name: string; link: string; price: string; near: string; good: string; bad: string; unopened?: true }
/** `rival` or `made`: what it starts from, something another one lacks or something the person made before. `idea`: the whole idea with it. */

/** `rival` or `made`: what it starts from, something another one lacks or something the person made before. `idea`: the whole idea with it. */
export interface Twist { name: string; what: string; why: string; risk: string; idea: string; rival?: string; made?: string }

export interface Worth { say: 'yes' | 'maybe' | 'no'; head: string; why: string }
/** What exists already, and whether the idea is worth it. `words`: the idea as it was then; `gaps`: what wasn't checked; `took`: measured, with `cost` in dollars as if paid per use. */

/** What exists already, and whether the idea is worth it. `words`: the idea as it was then; `gaps`: what wasn't checked; `took`: measured, with `cost` in dollars as if paid per use. */
export interface Scouted {
  at: number; words: string; rivals: Rival[]; crowd: 'quiet' | 'busy' | 'full'; crowdWhy: string; gaps: string[];
  verdicts: Record<Goal, Worth>; twists: Twist[]; dropped: string; test: { do: string; works: string; stop: string };
  took: { ms: number; searches: number; pages: number; cost?: number };
}

export interface Start {
  id: string;
  at: number;
  /** What the person wants to make, in their words. */
  words: string;
  name: string;
  /** Null: still being thought of. */
  wishes: Wish[] | null;
  brief?: Brief;
  /** The key of a choice, `unsure`, or for the last question the words of the choice itself. */
  answers: Partial<Record<About, string>>;
  /** What fits from their other projects. `settled`: they said which ones it builds on; `unseen`: so many projects were never looked through; `looking`: that goes on now. */
  again?: { found: Again[]; settled?: true; unseen?: number; looking?: true };
  /** Whether it is worth building, once they asked. `busy`: how far the search is; `twist`: which one they took. */
  scout?: { goal: Goal; busy?: { searches: number; pages: number }; failed?: string; found?: Scouted; twist?: number };
  /** The choices that are hard to undo, looked for once the questions are answered. */
  weighed?: Weighed;
  /** Where the project is, once it is made. */
  path?: string;
  /** The drawing with the looks in it. */
  drawing?: string;
  /** What the person said about the looks. */
  look?: string;
  /** What they said and did so far, oldest first. */
  past?: Did[];
  /** The look the person picked. `asked`: the rounds with what they then asked to change, on the page of the project. */
  picked?: { version: string; asked?: string[] };
  taste?: Taste;
  cards?: FirstCard[];
  /** What it is doing. */
  doing?: string;
  why?: string;
  /** The first card was started, so from here it is a project like the others. */
  done?: true;
  /** It began with a first version, made in one go. */
  quick?: Quick;
}

/** A first version of an app, made in one go without questions. Each one has a talk and a folder of its own. */

/** A first version of an app, made in one go without questions. Each one has a talk and a folder of its own. */
export interface QuickVersion { session: string; folder: string; topic: string; /** What had to be different from the ones before it. */ asked?: string }
/** `said`: the person asked for it; `liked`: they said it is good as it is; `kept`: they never asked for it, and want to keep it. */

/** `said`: the person asked for it; `liked`: they said it is good as it is; `kept`: they never asked for it, and want to keep it. */
export interface QuickKeep { id: string; say: string; from: 'said' | 'liked' | 'kept'; /** The person's own words it comes from. */ quote?: string; /** The person said this is no promise. */ off?: true }

export interface QuickExtra { id: string; say: string; choice?: 'keep' | 'out' }
/** `fix`: the piece of work that repairs it. */

/** `fix`: the piece of work that repairs it. */
export interface QuickWeak { say: string; why: string; fix: string; size: FirstCard['size'] }

export type QuickWay = 'repair' | 'again';
/** What has to be known before a version is built on. */

/** What has to be known before a version is built on. */
export interface QuickLook {
  session: string;
  /** The code and the words it was about. */
  key: string;
  /** It is on the screen now; else the person went back to playing. */
  open: boolean;
  busy?: true;
  why?: string;
  /** Nobody read it: the person goes on without. */
  unread?: true;
  keeps: QuickKeep[];
  extras: QuickExtra[];
  weak: QuickWeak[];
  next?: FirstCard;
  advice: QuickWay;
  because: string;
  /** What the person chose instead of the advice. */
  way?: QuickWay;
}

export interface Quick {
  /** The folder the project is made in. */
  parent: string;
  versions: QuickVersion[];
  look?: QuickLook;
  /** The yes was given and is being carried out. Until that is done, only the same can be done again. */
  going?: { session: string; way: QuickWay };
  /** The yes of the person: the version it goes on from, and how. */
  end?: { session: string; way: QuickWay };
}

/** A page of the project's docs. */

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

/** A page laid beside the code, and when. `old`: that code changed since. */
export interface PageCheck { at: number; points: Point[]; old?: boolean }

/** Something the other agent saw in a change: `what` in plain words, `why` for whoever opens it. */

/** Something the other agent saw in a change: `what` in plain words, `why` for whoever opens it. */
export interface Remark { what: string; why: string; where?: string; weight: 'fix' | 'advice' }
/** The other agent's look at the change with this key. `sent`: the remarks that went back to be fixed. */

/** The other agent's look at the change with this key. `sent`: the remarks that went back to be fixed. */
export interface Second { by: Agent; key: string; remarks: Remark[]; sent?: number[]; /** It couldn't look at all of the work. */ partial?: true; /** The agent is at the mistakes that were sent, or was stopped in the middle of that. */ repair?: 'busy' | 'cut' }
/** What the other agent saw so far. `code`: the change its last look was about; `topics`: per piece of work the change it saw and all it said about it; `repairs`: how often mistakes went back since the person last said something. */

/** What the other agent saw so far. `code`: the change its last look was about; `topics`: per piece of work the change it saw and all it said about it; `repairs`: how often mistakes went back since the person last said something. */
export interface Looked { code: string; topics: Record<string, { tree: string; /** What the work stood on then. */ base?: string; remarks: Remark[] }>; repairs: number }

export interface Picture { id: string; name: string }

/**
 * How the app looked after a change. `page`: the address in the app; `frames`: how many pictures there are, more than one when it moves;
 * `was`: the picture of that page from before. `state`: the agent looks at it, found it right, repaired something after it, or didn't judge it.
 */

/**
 * How the app looked after a change. `page`: the address in the app; `frames`: how many pictures there are, more than one when it moves;
 * `was`: the picture of that page from before. `state`: the agent looks at it, found it right, repaired something after it, or didn't judge it.
 */
export interface Seen { id: string; at: number; page: string; frames: number; was?: string; faults?: number; /** The one before it on the same card, when the agent didn't get this one. */ after?: string; state: 'looking' | 'right' | 'repaired' | 'shown' }

/** Something the person clicked in their app, to say what should change about it. */

/** Something the person clicked in their app, to say what should change about it. */
export interface Pointed { id: string; label: string; picture?: string; /** A file from the person: their phone sent it, or they added it here. It waits beside the words until they go. */ scan?: true }
/** The way for a phone to Cairvio: the address, and the same as a picture to scan. `code`: what the phone has to say, where it asks for one. */

/** The way for a phone to Cairvio: the address, and the same as a picture to scan. `code`: what the phone has to say, where it asks for one. */
export interface PhoneWay { url: string; qr?: string; code?: string; /** The phone that came in, like "iPhone". */ phone?: string }
/** Where scans go: a talk, or the words for a new one in a project. */

/** Where scans go: a talk, or the words for a new one in a project. */
export type ScanInto = { session: string } | { project: string }

/** Where the window leaves room for the app, in its own pixels. */

/** Where the window leaves room for the app, in its own pixels. */
export interface Place { x: number; y: number; width: number; height: number; phone: boolean }

export interface AppState { url: string; loading: boolean; canBack: boolean; errors: number; pointing: boolean; /** The person draws on top of it. */ drawing?: boolean; /** They move the app between two drawings. */ turning?: boolean; /** Earlier views with lines that go along. */ views?: number; /** Its size changed under the lines. */ moved?: boolean; /** The app tells Cairvio what goes on inside it. */ inside?: boolean }
/** How the real program stands that this session's work is open in. `ready`: the bar can be used; `unsaved`: something in it isn't in the files yet. */

/** How the real program stands that this session's work is open in. `ready`: the bar can be used; `unsaved`: something in it isn't in the files yet. */
export interface AtopNow { session: string; open: boolean; ready: boolean; /** Null: this Godot can't tell. */ unsaved: boolean | null; /** The agent made something for a level, and Godot is closed. */ waits?: true; /** Why it isn't open after all. */ why?: string; /** The level couldn't be saved by itself. `beside`: this one was changed outside Godot too. */ stays?: { why: string; beside?: string }; /** It was saved just now. */ kept?: true }
/** `runs`: what in this game runs by itself as soon as Godot opens it, for the person to say yes to first. */

/** `runs`: what in this game runs by itself as soon as Godot opens it, for the person to say yes to first. */
export type AtopOpened = { ok: true } | { ok: false; runs: string[]; print: string };
/** What the bar on top of a real program can do. */

/** What the bar on top of a real program can do. */
export interface BarApi {
  tall(px: number): void; back(): void; draw(): void; undraw(): void; unmark(): void; drawn(line: [number, number][]): void; picture(full: string, thumb: string): void;
  say(words: string): void; stop(): void; undo(): void; job(what: 'stop' | 'put' | 'away'): void;
  /** What the agent in the chat makes for this level. */
  onJob(cb: (j: { text: string; state: 'busy' | 'wait' | 'asks' | 'put' } | null) => void): () => void;
  onNow(cb: (n: { selected: string[]; level: string } | null) => void): () => void; onDrawing(cb: (on: boolean) => void): () => void; onMoving(cb: (on: boolean) => void): () => void; onBusy(cb: (on: boolean) => void): () => void;
  onPicture(cb: (p: { picture: string; line: [number, number][] }) => void): () => void;
  /** `again`: words that weren't done, to go back in the box; `see`: there is more about it in the chat. */
  onSaid(cb: (s: { text: string; wrong?: boolean; undo?: boolean; again?: string; see?: boolean; /** The level is saved with it. */ saved?: boolean }) => void): () => void;
}
/** One thing the app says about itself. `under`: the part it belongs to; `many`: how many there are in a list. */

/** One thing the app says about itself. `under`: the part it belongs to; `many`: how many there are in a list. */
export type InsideFact = { name: string; under?: string } & ({ kind: 'number' | 'many'; value: number } | { kind: 'yes'; value: boolean } | { kind: 'text'; value: string });
/** What the app offers while it is being built: what goes on in it, and its own switches (`on`) and jumps. `bad`: why it couldn't say. */

/** What the app offers while it is being built: what goes on in it, and its own switches (`on`) and jumps. `bad`: why it couldn't say. */
export interface Inside { state: InsideFact[]; actions: { nth: number; id: string; name: string; on?: boolean }[]; bad?: string }

/** What came of opening the app. `start`: Cairvio can start it for this session. */

/** What came of opening the app. `start`: Cairvio can start it for this session. */
export type Opened = { ok: true } | { ok: false; start: boolean; why?: string; /** Cairvio put it to sleep, so it starts again without a press. */ asleep?: true };

export type Item =
  | { id: string; kind: 'you'; text: string; /** What stands there instead, when a button sent words that are for the agent. */ shown?: string; pointed?: Pointed[];
    /** Said while the agent worked: it waits for the end of a step, was read, or was taken back by Stop before the agent had it. */ heard?: 'waits' | 'read' | 'back' }
  | { id: string; kind: 'say'; text: string }
  /** Cairvio's own answer to "still busy?". */
  | { id: string; kind: 'busy'; text: string }
  /** What they said in a real program with Cairvio's bar on it, and what was done there. The agent didn't hear it, so it is no yes to anything here. */
  | { id: string; kind: 'elsewhere'; text: string; reply: string; pointed?: Pointed[] }
  | { id: string; kind: 'work'; steps: Step[] }
  | { id: string; kind: 'plan'; text: string; state: 'open' | 'approved' | 'older' }
  | { id: string; kind: 'changes'; changes: Changes }
  | { id: string; kind: 'checks'; checks: Check[]; tries: number }
  | { id: string; kind: 'review'; rounds: ReviewRound[] }
  | { id: string; kind: 'pictures'; pictures: Picture[] }
  /** What Cairvio saw in the app after the changes, the newest last. */
  | { id: string; kind: 'seen'; looks: Seen[] }
  | { id: string; kind: 'intent'; state: 'reading' | 'read' | 'failed'; points: Point[] }
  | { id: string; kind: 'effect'; effect: Effect }
  | { id: string; kind: 'second'; by: Agent; state: 'reading' | 'read' | 'failed'; remarks: Remark[]; sent?: number[]; partial?: true }
  | { id: string; kind: 'stage'; stage: Stage }
  | { id: string; kind: 'trouble'; trouble: Trouble; by?: Agent }
  | { id: string; kind: 'hands'; from: Agent; to: Agent }
  | { id: string; kind: 'came'; name: string; version?: string; byHand?: true }
  /** Cairvio sent the work back by itself, because the change made this worse. */
  | { id: string; kind: 'back'; facts: string[]; /** Because of mistakes, and not to tidy up. */ repair?: true };

export interface Choice {
  key: string;
  label: string;
  hint?: string;
  main?: boolean;
}

/** One of several questions, answered on its own. `n`: its number in the agent's words, empty for a line after the numbers. */

/** One of several questions, answered on its own. `n`: its number in the agent's words, empty for a line after the numbers. */
export interface Asks { n: string; text: string; choices: Choice[] }

/** The one question above the chat. */

/** The one question above the chat. */
export type Question =
  | { kind: 'reply'; id: string; title: string; choices: Choice[]; /** More than one question. */ each?: Asks[]; /** The title and the choices are all the agent asked, and no line of it is left out. */ whole?: true }
  | { kind: 'pick'; id: string; title: string; choices: Choice[]; many: boolean; nth: number; of: number }
  /** `why`: the reason in the agent's own words. */
  | { kind: 'allow'; id: string; title: string; detail: string; why?: string; choices: Choice[] }
  | { kind: 'plan'; id: string; title: string; plan: string; choices: Choice[] }
  | { kind: 'differs'; id: string; title: string; point: Point; nth: number; of: number; choices: Choice[] }
  | { kind: 'place'; id: string; title: string; heed: Heed; choices: Choice[] }
  /** Another session changes the same place in these files. */
  | { kind: 'clash'; id: string; title: string; other: { id: string; title: string }; files: string[]; choices: Choice[] }
  | { kind: 'style'; id: string; title: string; values: Drifted[]; choices: Choice[] }
  | { kind: 'reach'; id: string; title: string; ask: ReachAsk; choices: Choice[] }
  /** The agent misses a skill or a tool in the middle of its work. */
  | { kind: 'tool'; id: string; title: string; ask: ToolAsk; choices: Choice[] }
  | { kind: 'trouble'; id: string; title: string; detail: string; choices: Choice[] };

/** `use`: a plugin that is there, with what it can do; `skill` or `code`: a new one to make. `why`: the agent's own words. `needs`: programs that aren't on this computer. `have`: something from another project, `app`. */

/** `use`: a plugin that is there, with what it can do; `skill` or `code`: a new one to make. `why`: the agent's own words. `needs`: programs that aren't on this computer. `have`: something from another project, `app`. */
export interface ToolAsk { what: 'use' | 'skill' | 'code' | 'have'; name: string; app?: string; plugin?: string; print?: string; why: string; gives: string; reach: string[]; needs: string[]; /** Of something from another project: the licence there, null for one Cairvio doesn't know by its words, empty when there is none. */ licence?: string | null; /** Everyone can read the project it would come in. */ open?: true }

export type SessionState = 'working' | 'needs-you' | 'waiting' | 'quiet';

/** The programs that can do the work. A session keeps the one it started with. */

/** What a script does that can't be undone. `unseen`: Cairvio couldn't read what it does. */
export type Risk = 'deletes' | 'publishes' | 'sends' | 'data' | 'unseen';
/** `busy` until it ended. `changed`: how many files of the project are different since. */

/** `busy` until it ended. `changed`: how many files of the project are different since. */
export interface ScriptRun { state: 'busy' | 'ok' | 'failed' | 'stopped'; out: string; changed?: number }
/** A script of the project. `says` and `usage`: its own first words. `takes`: it reads what stands behind it. */

/** A script of the project. `says` and `usage`: its own first words. `takes`: it reads what stands behind it. */
export interface Script { id: string; name: string; says?: string; usage?: string; takes?: true; risks: Risk[]; last?: { at: number; by: 'you' | 'agent' }; run?: ScriptRun }
/** Something the agent made for this work that can be of use again. `file`: what it did, for the agent to read. */

/** Something the agent made for this work that can be of use again. `file`: what it did, for the agent to read. */
export interface Handy { id: string; name: string; does: string; fills: string[]; times: number; risks: Risk[]; file: string; choice?: 'keep' | 'no' }

export interface Kept { name: string; /** It still holds a key, or a folder of the person's own computer. */ spills?: true }
/** `seen`: what was looked at already; `kept`: what the agent put in the project after a yes. */

/** `seen`: what was looked at already; `kept`: what the agent put in the project after a yes. */
export interface Reuse { seen: string[]; readings: number; list: Handy[]; kept?: Kept[] }

/** Where the copy of the sessions and plans goes, when the last one was made, and what went wrong with it. */

/** Where the copy of the sessions and plans goes, when the last one was made, and what went wrong with it. */
export interface Backup { folder?: string; at?: number; why?: string; busy?: boolean; /** This computer's own folder in there. */ as?: string }

/** What a person reads of a result. `count`: when it is a number of things small enough to draw. */
export interface Outcome { say: string; count?: number }
/** One real run of one function. `input`: what goes in, in plain words; `expect`: what has to come out, taken from `agreed`: the words of the plan or the person; `asked`: their words that ask for another result, without saying which. */

/** `key`: the change they are for. */
export interface Tries { key: string; tests: TryTest[] }
/** One way that was tried, beside the others. `picked`: the one the note would take. */

export type FindKind = 'part' | 'system' | 'script' | 'media';
/** Something in a project that could be of use in another one. Cairvio found it, and the person didn't choose it yet. `used`: where it is used there; `from`: the file that says what a script did, when it isn't in the project itself; `into`: the session that makes a loose copy of it, after a press on Save. */

/** Something the person typed to correct an agent, with the work it was in. */
export interface Said { text: string; session: string; project: string; title: string; at: number }
/** What they said again and again, as a rule. `all`: for all their projects. Nothing holds to it before their press. */

/** A card the person writes themselves. */
export interface NewCard { title: string; kind: 'feature' | 'bug' }

/** `here`: the cards are on this computer, not on GitHub. */
