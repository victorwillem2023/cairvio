import type { CodeMap } from './code-map';
import type { Pull, WorkWay } from './pull-types';
/** What the window shows. The engine makes these; the window only draws them. */
import type { ExamplesApi } from './examples';
import type { PaneOpen, PanesNow } from './pane';
import type { Used } from './using';
import type { ClipHow, ClipNow } from './clip';
import type { Becomes, BecomesNow } from './becomes';
import type { FirstCommit } from './first';
import type { Found, From } from './found';
import type { Scene, Style } from './scene';
import type { LetIn, LetInTo } from './letin';
import type { PhoneOpened, PhoneState } from './phone';
import type { ShareLook } from './share';
import type { ApkLook, ApkShown, ApkState } from './apk';
import type { Play } from './played';

import type { Given, StormApi } from './storm';
import type { CastApi } from './cast';
import type { SoundsApi } from './sounds';
import type { MovesApi } from './moves';
import type { TaleApi } from './tale';
import type { BalanceApi } from './balance';
import type { BrandApi } from './brand';
import type { CompassApi } from './compass';
import type { MapApi } from './partmap';
import type { PathApi } from './path';
import type { Divided } from './divided'; import type { BoardFigure, ChangeFigure, CostsFigure, JobsFigure, StackFigure, TroubleFigure, ViewsFigure } from './figures';

export type Stage = 'plan' | 'build' | 'check' | 'commit' | 'push';

export type StepKind = 'app' | 'read' | 'search' | 'change' | 'run' | 'web' | 'helper' | 'other';

/** The pictures of an agent that used the app: one for each step, and how it was at the end. */
export type UsedNow = Used & { now?: string | undefined; pictures: (string | undefined)[] };
export interface Step {
  id: string;
  kind: StepKind;
  label: string;
  detail?: string;
  state: 'busy' | 'ok' | 'failed';
  /** What the person said when it asked for this step. */
  said?: 'yes' | 'always' | 'no';
  output?: string;
  /** A changed file, as lines that start with + or -. */
  patch?: string;
  /** How many steps a helper took itself, and the last one. */
  inner?: number;
  doing?: string;
  /** The model a helper really runs on. */
  model?: string;
}

export type Trouble =
  | { kind: 'limit'; resetsAt?: number }
  | { kind: 'signin' }
  /** The agent would leave out Cairvio's stop points, because the person hasn't approved them in it. */
  | { kind: 'hooks'; /** Putting them there didn't work. */ tried?: true }
  | { kind: 'offline'; detail?: string }
  | { kind: 'stopped'; detail?: string }
  /** `what`: the check or command that failed the same way three times in a row. */
  | { kind: 'stuck'; what: string };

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
  /** The same for its tests and the versions of its packages. */
  tests?: string;
  /** Every part of the app, and whether this change is in it. */
  map: { name: string; touched: boolean }[];
  areas: Area[];
}

/** Something a change also moved around the code. `past`: the versions before it, oldest first. */
export type Also =
  | { kind: 'words'; words: { path: string; name: string; was?: string }[] }
  | { kind: 'version'; name: string; before?: string; after: string; past: { version: string; on: string }[] }
  | { kind: 'decision'; path: string; title: string; text: string }
  | { kind: 'page'; path: string; title: string; fresh: boolean; before?: string; after?: string };

/** One step of how a change works: something goes from one part to another. `fresh`: it is only on this side. */
export interface Move { from: string; to: string; say: string; carries?: string; many?: number; fresh?: true }
/** How a change works, as it went before (empty when there was nothing) and as it goes now. */
export interface Story { parts: string[]; before: Move[]; now: Move[] }

/** Another way to do a point of the plan. */
export interface Way { what: string; good: string; bad: string }
/** A point of the plan the person changed later. */
export interface Swap { point: string; to: string; at?: number }

/** Who does a step of an idea: the person, a screen, the app's own rules, what it keeps, something outside the app, or what comes out. */
export type Actor = 'you' | 'screen' | 'rule' | 'data' | 'outside' | 'result';
/** `gives`: what goes on to the next one. `where`: the file and line that do it. */
export interface IdeaStep { who: string; kind: Actor; say: string; gives?: string; where?: string }
export interface Option extends Way { chosen?: true }
/** What an agent answers when the person doubts a choice, both sides of it. */
export interface Challenge { at: number; doubt: string; keep: string[]; change: string[]; ways: Way[]; advice: string; /** The person looked at it and left it as it is. */ kept?: true }
/** `page`: the page of the project that says so. Left out: an agent saw it in the code. */
export interface Decision { about: string; options: Option[]; page?: string; where?: string; challenge?: Challenge }
/** Something the app does for a person: the idea, how it goes, and what was decided for it. `old`: its code changed since. */
export interface Idea { name: string; idea: string; steps: IdeaStep[]; decisions: Decision[]; old?: true; /** For every step but the last, whether the code bears out the line to the next. Null, or left out for all: nobody could look. */ sure?: (boolean | null)[] }
/** `written`: the choices the project wrote down itself. `reading`: an agent is busy with it now. */
export interface Ideas { at?: number; ideas: Idea[]; written: { title: string; path: string }[]; reading?: true }
export interface CodeAt { path: string; from: number; text: string; /** The file goes on after this. */ more?: true }

/** One thing you asked (or a page says), beside what the code does. */
export interface Point {
  asked: string;
  does: string;
  state: 'same' | 'differs' | 'missing' | 'extra';
  where?: string;
  /** Which side you said is right. */
  right?: 'asked' | 'code';
  /** The promise it is about, by its id. */
  promise?: string;
  /** A test in the project that checks it, by the name it has there. */
  test?: { name: string; at: string; off?: Off };
}
/** How to switch a promise off, only ever in a copy. `find` stands once in the file; it is made never or always true, nothing, left out, or gets another number. */
export interface Off { file: string; find: string; how: 'never' | 'always' | 'nothing' | 'out' | 'number'; number?: number }
/** Whether a test notices that its promise is broken. `missed`: it passes all the same; `unknown`: nobody could check it. */
export type Guard = { state: 'caught'; /** Not this test but another in the same file. */ other?: true } | { state: 'missed'; /** The agent was asked to make it stronger. */ sent?: true } | { state: 'unknown'; why: string };
/** By the id of the promise. */
export type Guarded = Record<string, Guard>;
/** Something the person will notice in the app once the work is done. `point`: the point of the plan it says; `asked`: the person asked it, and the plan doesn't have it; `test`: the name the spec gives its test. */
/** `also`: when it must still be true, in cases the plan is easily silent about. */
export interface Promised { id: string; say: string; point?: string; asked?: true; test?: string; also?: string[] }
/** `from`: the mark of the plan, the spec or the request they were taken from. */
export interface Promises { from: string; list: Promised[]; /** They stand in a spec, in its own words. */ spec?: true; /** What the person read under the promises of the plan, before a spec took their place. */ still?: string[] }
/** What shows that a promise is kept. `code`: read back by someone who didn't know it was asked. */
export type Shown = { by: 'code'; where: string } | { by: 'test'; name: string; at: string; guard?: Guard } | { by: 'film'; test: number; of: TryTest } | { by: 'ran'; input: string; after: string };
/**
 * One promise and how far it is. `look`: something is wrong, and `says` tells what; `settled`: the person decided it may differ.
 * `gap`: asked, and not in the plan that waits for a yes; `extra`: in the code, and never asked; `watch`: the test that would show it.
 */
export interface PromiseRow { id: string; say: string; stage: 'planned' | 'built' | 'proven' | 'look' | 'settled'; proof: Shown[]; also?: string[]; says?: string; gap?: true; extra?: true; watch?: number; asking?: true; /** Settled because the person said yes to all of the work, not to this. */ saved?: true; /** Nothing could show it, and the person looked at it in the app. */ mine?: true }
/** All promises of a session. `now`: what is being read; `open`: there is something in it for the person to see. */
export interface PromiseView { rows: PromiseRow[]; now?: 'finding' | 'reading'; failed?: true; open: boolean }
/** The code read back by an agent that didn't know the request, and laid beside it. */
export interface Intent {
  /** The change it read. */
  key: string;
  points: Point[];
  /** What you accepted earlier, so it is not asked again. */
  kept: string[];
  /** The promises where you let the code decide, in earlier readings. */
  settled?: Point[];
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
  grow?: Grow;
  proof?: Proof;
  /** Comes later than the rest, because the app has to be built for it. */
  pace?: Pace;
}

/** One rule that got looser: the old and the new value when Cairvio's line could be read. `id`: how the project's own list knows it. */
export interface LooseRule { id: string; say: string; before?: string; after?: string }
/**
 * What a change reaches that main doesn't. `key`: the code it was read from; `unlisted`: the project's network check stops it, because it isn't on its list;
 * `no`: its licence forbids it here; `away`: the code reads it and git doesn't hold it; `unread`: what nobody could look at this time.
 */
export interface Reach { key: string; hosts: { host: string; parts: string[]; unlisted?: true }[]; data: { folder: string; files: string[]; no?: true; away?: true }[]; rules: LooseRule[]; unread?: 'rules' | 'all'; /** The debug menu is in the build people would get, or nobody could look. */ left?: 'in' | 'unknown' }
export type ReachAsk = ({ what: 'host' } & Reach['hosts'][number]) | ({ what: 'data' } & Reach['data'][number]) | { what: 'rules'; rules: LooseRule[] };

/** Something outside the app that it uses: a service, or data somebody made. */
export interface Source {
  id: string;
  kind: 'web' | 'data';
  name: string;
  tone: 'good' | 'look' | 'no';
  say: string;
  hosts: { host: string; ok: boolean }[];
  files: string[];
  /** The parts of the app that use it. */
  parts: string[];
  /** Whether it may be used in this app. `free`: the app is only for its maker; `none`: the app takes nothing from it. */
  may: 'yes' | 'no' | 'unchecked' | 'free' | 'none';
  licence?: string;
  terms?: string;
  credit?: string;
  can: ('allow' | 'look' | 'out')[];
}
/** A limit with what was really measured. Without `value` nobody measured it. */
export interface Gauge { id: 'weight' | 'speed' | 'size'; value?: number; limit?: number; unit: string; at?: number; note?: string; rows: { name: string; value?: number; limit?: number; was?: number; /** The limit when today becomes the measure. */ next?: number }[]; take?: true; /** The app changed after it was measured. */ stale?: true }
/** Exceptions that were there before a rule. `was`: how many there were, oldest first; no `items`: never counted. */
export interface OldOnes { id: 'layers' | 'sizes' | 'copies' | 'unused'; items?: { id: string; say: string; where: string[] }[]; was: number[]; /** How many Cairvio counted later, when that is fewer than were accepted. */ now?: number }
export interface Allowing {
  /** Without it the project doesn't use Cairvio. */
  on: boolean;
  listed: boolean;
  sources: Source[];
  gauges: Gauge[];
  old: OldOnes[];
  loose: { session: string; title: string; rules: LooseRule[] }[];
  parts: { path: string; name: string; files: number; own: boolean }[];
  /** Why nothing can be saved now. */
  why?: string;
  measuring?: true;
}
/** What the project file becomes when the person says yes: the lines that go and come, and how many others then still wait. */
export interface AllowPlan { file: string; gone: string[]; came: string[]; stamp: string; left: number }

/** Whether a change leaves the code ready to grow. */
export interface Grow {
  /** What it wrote a second time, and what was there. `where` is said to the person, `at` to the agent. */
  again: { kind: 'code' | 'rule'; name: string; like: string; where: string[]; at: string[] }[];
  /** Files that went over the most a file may hold, or grew past it. */
  big: { file: string; at: string; lines: number; most: number; was?: number }[];
  /** Packages the app didn't use before. */
  packages: string[];
}
/** What Cairvio says about the proof of a change. `early`: the project is still a prototype; `timed`: the checks on speed that are due for it. */
export interface Proof { untested: boolean; early: boolean; timed: ('page weight' | 'speed')[] }
/** How fast the pages open. `kb`: what a page downloads before it works; the times are of a slow phone, as Cairvio says them. */
export interface Pace { worse: { say: string; where: string[] }[]; pages: { name: string; kb?: number; most?: number; first?: string; usable?: string; tap?: string; compared?: true }[] }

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
  /** Which code may use which, as the project keeps it. Left out in a picture of an earlier moment. */
  rules?: Rule[];
}
/** `never`: these parts never use those. `only`: this part uses nothing else. `broken`: how often it is broken already, known and allowed. */
export interface Rule { kind: 'never' | 'only'; name: string; from: string[]; to: string[]; broken: number }
/** What happens when one file breaks a rule. `stopped`: Cairvio's check stops it. */
export interface Tried { from: string; file: string; to: string; target: string | null; stopped: boolean }
/** A moment in the life of the code on main. */
export interface Moment { commit: string; at: number }

/** A repo that belongs with a project, like an engine it is built on. `path`: its folder here; `at`: the version the project asks for; `latest`: a newer one. */
export interface Linked { name: string; repo: string; path?: string; at?: string; latest?: string; root?: boolean; /** What the project's own Cairvio calls it: "route" in "route#12". */ key?: string }
/** The cards of one part of a group. */
export interface PartCards { part: Linked & { path: string }; list: CardList }

/**
 * A package with a newer version. `own`: of the person's own repos; `small`: a small step; `big`: one that needs a look first;
 * `inside`: another package brings it along, and it has a known security hole. `closes`: how bad the hole is that this closes.
 */
export interface Update { name: string; from: string; to: string; kind: 'own' | 'small' | 'big' | 'inside'; closes?: 'critical' | 'high' | 'moderate' | 'low'; /** The licence it had and gets, when that changes. */ licence?: [string, string]; page?: string; /** The newest known hole. */ mark?: number }

/**
 * A change in an engine that has to come first, in a session of its own. `before`: the newest version when it started; without one
 * the engine has no versions. `ready`: it is there, and this work hasn't heard it yet. `tip`: where its main stood when the change
 * landed there. `byHand`: the person didn't want to wait longer.
 */
export interface Leg { session: string; repo: string; name: string; before?: string; tip?: string; state: 'busy' | 'ready' | 'taken'; version?: string; byHand?: true }

/** A review Cairvio's numbers ask for. */
export interface Advised {
  id: string;
  do: 'find-map' | 'review-map' | 'review-part' | 'one-home' | 'decide' | 'split' | 'product' | 'screens' | 'debug-menu' | 'agent-menu' | 'first-map';
  kind: Spot['kind'] | 'lost' | 'waiting' | 'bent' | 'twin' | 'part' | 'alike' | 'full' | 'menu' | 'grown';
  weight: number;
  title: string;
  facts: string[];
  why: string;
  proposal?: number;
  /** The page to read before deciding. */
  page?: string;
  around?: Around;
  /** What it costs to leave this part as it is, and what building it again takes. */
  rebuild?: { leave: string; takes: string };
  /** The places it is about, for the agent. */
  spots?: string[];
  /** A part that could leave the app. `other`: the project of the person that holds it too; `door`: the app has to reach it one way first. */
  apart?: { name: string; files: number; other?: string; door?: true };
  /** The nearly equal pieces, to lay beside each other. */
  looks?: Outline[];
  /** What a full screen holds, beside what the others hold. */
  full?: { all: number; fill: number; usual: number; usualFill: number };
}
/** One piece of a screen as its style says it, and the screen it is on. */
export interface Outline { kind: 'button' | 'card' | 'dialog'; on: string; draw: { back?: string; ink?: string; round?: string; line?: string } }

/** The look of the app at a moment its colours or its taste changed on main. `changed`: the names of the colours that are new or different; `taught`: what a pick of the person added. */
export interface Look { commit: string; at: number; name: string; colours: Taste['colours']; changed: string[]; taught: string[] }
/** What is kept about the project and its owner, and used from then on. */
export interface Learned {
  taste: { at: string; pick: string; teaches: string }[];
  /** Lines every agent reads. `when`: only then; `own`: the person or a lesson put it there, where the others may come with Cairvio. */
  rules: { text: string; when: string | null; own: boolean }[];
  weeks: { at: number; made: number; repaired: number }[] | null;
  /** The files that change most in 90 days. */
  busy: { name: string; file: string; times: number }[];
  /** What the person said to leave for later. */
  later: { id: string; name: string; at: number }[];
}

/** Something a session made. `page`: in the project's docs, at `path`; `link`: on claude.ai. */
export interface Made { id: string; kind: 'picture' | 'plan' | 'page' | 'link'; name: string; path?: string; url?: string }
/** A game that is ready to give away: one program, made from the project. */
export interface Exported { name: string; at: number; size: number }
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
export type BuildJob = 'build' | 'design' | 'hard';
export type Job = 'plan' | 'review' | 'small' | BuildJob;
/** Who builds a part of a card. `own`: picked for this card only. `listed`: what the list says. `by`: another agent, which this one can only be asked to hand it to. */
export interface BuildPart { job: BuildJob; model: string; id?: string; own?: true; listed?: string; by?: string }
export interface Who { step: Job; model: string; /** Picked, but it can't be used now. */ off?: true; /** Other models that do a part of this step. */ also?: string[]; /** The name the agent knows it by. */ id?: string; /** With the service it comes from, where the agent has more of them. */ ref?: string; agent?: string; effort?: string }
/** A model a step can be given to. `id`: as its agent knows it. */
export interface Pickable { agent: Agent; id: string; name: string }
/** What the person pays for, or has running here. `large`: the bigger plan of that service. */
export type Paid = 'claude' | 'codex' | 'antigravity';
export type Plans = Partial<Record<Paid | 'local', 'normal' | 'large'>>;
/** A ready list of who does what. `own`: a list the person had before. */
export interface ReadyList { id: string; name: string; about: string; steps: (Pickable & { step: Job })[]; own?: true }
export interface Suits { id: string; why: string }
/** `asked`: the person said what they have. `chosen`: they have a list of their own already. `now`: the preset that is in it. */
export interface ReadyLists { plans: Plans; asked: boolean; chosen: boolean; here: (Paid | 'local')[]; list: ReadyList[]; advised: Suits | null; /** Services the person has, whose models aren't known here yet. */ unknown: Paid[]; now?: string }
/** Who looks at a change. `full`: the one that should do it, but its plan is used up until then. */
export interface Reviewer { agent: Agent; model?: string; id?: string; full?: { agent: Agent; until: number } }

export type Tone = 'good' | 'warn' | 'bad' | 'plain';
/** An answer of Cairvio, drawn. */
export type Block =
  | { kind: 'bars'; title: string; rows: { label: string; value: number; says: string }[] }
  | { kind: 'list'; title?: string; rows: { text: string; note?: string; tone: Tone }[] };
/** `raw`: Cairvio's own words, always there to check. */
export interface Answer { blocks: Block[]; raw: string }
/** Something Cairvio can tell about the project without changing it. */
export interface Asking { /** The part of “How it goes” it stands in. */ tab: 'week' | 'safety'; id: string; group: string; title: string; about: string }
/** A part of Cairvio a project can do without. */
export interface Extra { id: string; name: string; about: string; on: boolean }
/** What switching one changes. `why`: it can't be done right now. */
export interface ExtraChange { files: string[]; why?: string }

/** What a drawing is for. A screen is shown for a browser and a phone, a scene is 3D and can be turned, a sprite is pixels that move, video and music play; the others are pictures of one size. */
export type Shape = 'screen' | 'post' | 'story' | 'banner' | 'scene' | 'sprite' | 'video' | 'music' | 'own';
/** A kind of drawing the person added: a still page of one size. `holds`: what is always in it. */
export interface OwnKind { id: string; name: string; gives: string; holds: string[]; width: number; height: number }
/** Something an agent missed here and suggests to add. `kind`: a kind of drawing, with its size. `into`: the session that makes it. */
export interface Wanted { id: string; make: 'kind' | 'plugin' | 'part' | 'rewrite'; name: string; why: string; gives: string; holds: string[]; width?: number; height?: number; choice?: 'yes' | 'no'; into?: string; }
/** `piece`: a file in the folder of the session that starts a small working version, to try before picking. */
/** What the person picked or typed, by the place of the block, and what they liked in the versions they tried. */
export type ChatGiven = Record<number, string | string[]> & { likes?: string[] };
export interface ChatOption { name: string; says?: string; picture?: string; piece?: string; /** What somebody may like in it, to press while they try it. */ likes?: string[] }
/** `page`: where it runs, closed off. `own`: the code of the project is in it; without that it is only an example. */
export interface PieceOpen { page: string; own: boolean }
/** What a card in the chat can be made of. `picture`: the name of a file in the folder of the session. `advise`: the option the agent would take, picked already. */
export type ChatBlock = { is: 'text'; say: string } | { is: 'points'; points: string[] } | { is: 'picture'; picture: string; say: string } | { is: 'choose'; say: string; from: ChatOption[]; many?: true; why?: string; advise?: string } | { is: 'ask'; say: string } | { is: 'shape'; shape: Divided } | { is: 'board'; board: BoardFigure } | { is: 'change'; change: ChangeFigure } | { is: 'trouble'; trouble: TroubleFigure } | ToldBlock;
/** What only an agent can tell, drawn by the window. */
export type ToldBlock = { is: 'views'; views: ViewsFigure } | { is: 'costs'; costs: CostsFigure } | { is: 'stack'; stack: StackFigure } | { is: 'jobs'; jobs: JobsFigure };
/**
 * A card an agent put together for the chat. `button`: the one thing it does. `number`: its card on the board; `fresh`: it went there and the person said nothing
 * since. `into`: the session that builds it.
 */
/** Where a new system of a game would live: only there, on the shelf for other games as well, or as a skill for the agent. */
export type LivesIn = 'game' | 'shelf' | 'skill';
export interface ChatCard { /** An idea of the agent itself. `why`: what in this game asks for it; `lives`: where the agent would put it. */ idea?: { why: string; lives: LivesIn; /** The session that tries it out. */ tried?: string; /** Built and on main: under this id it stands on "Found in your projects". */ found?: string }; id: string; title: string; blocks: ChatBlock[]; button: 'answer' | 'board' | 'chosen' | /** A drawing, with nothing to answer. */ 'shown'; /** What a fresh agent found when the person doubted the shape on it. */ challenge?: Challenge; kind?: NewCard['kind']; choice?: 'yes' | 'no'; number?: number; fresh?: true; into?: string; /** The person asked for this themselves, so it starts without a press. `on`: what it builds on, 'this' for the work of its own talk, or the title of another card there. */ asked?: { on?: string; /** Asked in the bar on this open game: a copy only has what is committed and on main. */ game?: string }; /** Why it hasn't started yet. */ waits?: CardWait; /** Cairvio made the card on the board for it. */ made?: true; /** The person wanted it in the talk after all. */ kept?: true }
/** What a card that starts by itself waits for: work that isn't on main yet, a free place, or room in the person's plan. */
export interface CardWait { for: 'work' | 'room' | 'plan'; name?: string; /** Until when the plan is nearly used up. */ until?: number; /** Which limit of the plan that is, as Claude calls it. */ limit?: string }
/** One way to draw it. `stamp` changes when the drawing changed without the person's own hand, so the window reads it again. */
export interface Version { id: string; letter: string; name: string; idea: string; stamp: number; /** How many of the person's own changes can be undone. */ back?: number; /** When the person last changed it by hand, and how often. */ hand?: { at: number; times: number } }
/** Something the person wants changed, at the part they clicked. `at`: the way to that part, child by child; in a 3D scene the number of the thing; in a sprite the picture, 1 when it is for every picture of the movement, and the area in pixels; in video and music the track, from and to in seconds, and the clip when it is a whole one. */
export interface Note { id: string; version: string; part: string; at: number[]; text: string; like?: Like }
/**
 * Something the person showed: "make it like this". `file`: its address beside the drawing, or empty when only what was measured is kept. `take`: what to take over from it, in the words
 * they chose from. `measured`: what the program measured in it, in words, such as the colours of a picture.
 */
export interface Like { file: string; name: string; take: string[]; measured: string }
/** Something from a scene that is kept, to use again in any scene. The scene holds only that one thing, or a ball that wears the material. */
export interface KeptPiece { id: string; name: string; what: 'thing' | 'material'; at: number; scene: Scene }
/** `from`: the version it goes on from. */
export interface Round { id: string; /** Cairvio took the look they picked further by itself. */ better?: true; /** When it was asked for. */ at?: number; asked: string; three: boolean; from?: string; versions: Version[]; /** What the person asked for in it, each in their own words. */ said?: Asked[]; /** What was asked, when `asked` says only why the three before it were wrong. */ request?: string }
/** `part`: what they pointed at. `shown`: what to take over from the example they showed, and what was measured in it. */
export interface Asked { text: string; part?: string; shown?: string }
/** What the person likes, over all their projects. It stays on this computer. */
export type LikeKind = 'all' | 'screen' | 'picture' | 'scene' | 'sprite' | 'video' | 'music';
/** `heard`: the session they said it in; left out, they wrote it down themselves. */
export interface LikedLine { id: string; at: number; text: string; about: LikeKind; heard?: string }
/** What came of one drawing: `picked` the ones they went on with, the last one first, `not` the ones they turned down, `said` what they asked for on the way. */
export interface LikedPick { id: string; at: number; project: string; name: string; about: LikeKind; picked: { name: string; idea: string; why?: string }[]; not: { name: string; idea: string; why?: string }[]; said: Asked[] }
export interface Likes { lines: LikedLine[]; picks: LikedPick[] }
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
  /** The version the person went on with last. */
  picked?: string;
  notes: Note[];
  /** The first drawing of a new project: its three versions differ in their look. */
  style?: Style; looks?: true;
  /** The session it was drawn for: three ways its card can look. */
  session?: string;
}

/** A drawing that moves, picture by picture. */
export interface Film { width: number; height: number; perSecond: number; pictures: Uint8Array[] }

/** A new project, from the first sentence about it to its first card. */
export type About = 'who' | 'where' | 'offline' | 'first';
/** Something it could do first, with the part of the app that would hold it. */
export interface Wish { label: string; part: string; does: string }
export interface FirstCard { title: string; what: string; size: 'Small' | 'Medium' | 'Large'; /** The session that works on it. */ session?: string }
/** The look of the picked drawing, as far as it shows in its colours. */
export interface Taste { name: string; idea: string; colours: { name: string; day: string; night?: string }[] }
/** A place online that Cairvio knows by name. `newPage`: where a person makes an empty project there; `cards`: its board can hold the cards. */
export interface Service { value: string; name: string; newPage: string; address: string; cards?: true }
/** Where a project's code goes (no address: only this computer) and where its cards live. */
export interface CodePlace { address?: string; cards: 'cairvio' | 'github' }
/** The same as it is now. `cards`: null when nobody chose yet. */
export interface PlaceNow { code: { value: string; name: string; address?: string }; cards: CodePlace['cards'] | null; work: WorkWay }
/** A choice about how the app is built that is hard to undo. `ways`: the advice stands first; `parts`: a small drawing, as names in a row. `picked`: the label of a way, the person's own words, or `unsure`. */
export interface BigChoice {
  id: string; about: string; ask: string; why: string;
  /** `again`: the sign, later, that this way no longer fits. */
  ways: { label: string; means: string; parts: string[]; again: string }[];
  because: string; undo: string;
  picked?: string;
}
/** The choices Cairvio looked for in a new project. `small`: what it chose itself. `failed`: it couldn't look. */
export interface Weighed { big: BigChoice[]; small: { about: string; chose: string }[]; busy?: true; failed?: true }
/** The choices on the page of a project. */
export interface Chosen { big: { about: string; chose: string; why: string; instead: string[]; again: string; undo: string; by: string }[]; small: { about: string; chose: string }[] }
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
export interface Again { key: string; name: string; app: string; does: string; why: string; kind: FindKind; licence?: string; use?: boolean; /** It hangs on much of its project, so an agent makes a loose copy first. */ loose?: true; /** The session that makes that copy, until the person kept it or not. */ into?: string; /** `yours`: it asks something, or the copy waits for a yes; `stopped`: nothing comes of it anymore. */ making?: 'working' | 'yours' | 'stopped' }
/** Why someone makes something. What exists already weighs differently for each. */
export type Goal = 'fun' | 'known' | 'earn';
/** Something that exists already. `unopened`: it came by in a search, and its own page wasn't read. */
export interface Rival { name: string; link: string; price: string; near: string; good: string; bad: string; unopened?: true }
/** `rival` or `made`: what it starts from, something another one lacks or something the person made before. `idea`: the whole idea with it. */
export interface Twist { name: string; what: string; why: string; risk: string; idea: string; rival?: string; made?: string }
export interface Worth { say: 'yes' | 'maybe' | 'no'; head: string; why: string }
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
  /** What came along from the ideas board it started from. */
  board?: Omit<Given, 'start'>;
  name: string;
  /** Null: still being thought of. */
  wishes: Wish[] | null;
  brief?: Brief;
  /** The key of a choice, `unsure`, or for the last question the words of the choice itself. */
  answers: Partial<Record<About, string>>;
  /** What fits from their other projects. `settled`: they said which ones it builds on; `unseen`: so many projects were never looked through; `looking`: that goes on now. */
  again?: { found: Again[]; settled?: true; unseen?: number; looking?: true };
  /** Whether it is worth building, once they asked. `busy`: how far the search is; `twist`: which one they took. */
  scout?: { goal: Goal; busy?: { searches: number; pages: number }; failed?: string; found?: Scouted; twist?: number; /** What players of those games say. `took`: the lessons the person takes along, by id. */ players?: { busy?: true; failed?: string; found?: import('./lessons').Learned; took?: string[] } };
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
  /** What the person picked to make it with, and the plugins they said yes to. Left out: their words say it. */
  made?: MadeHow;
  /** It began with a first version, made in one go. */
  quick?: Quick;
}

/** What a new project is made with. The person can change their mind: a first version can be made once more in the other way. */
export type MadeWith = 'code' | 'godot';
/** A plugin the person said yes to before there was a project. `print`: exactly the one they were shown. */
export interface AddFirst { name: string; print: string }
export interface MadeHow { with: MadeWith; add: AddFirst[] }

/** A first version of an app, made in one go without questions. Each one has a talk and a folder of its own. */
export interface QuickVersion { session: string; folder: string; topic: string; /** What had to be different from the ones before it. */ asked?: string; /** Left out in one from before this was kept. */ made?: MadeWith }
/** `said`: the person asked for it; `liked`: they said it is good as it is; `kept`: they never asked for it, and want to keep it. */
export interface QuickKeep { id: string; say: string; from: 'said' | 'liked' | 'kept'; /** The person's own words it comes from. */ quote?: string; /** The person said this is no promise. */ off?: true }
export interface QuickExtra { id: string; say: string; choice?: 'keep' | 'out' }
/** `fix`: the piece of work that repairs it. */
export interface QuickWeak { say: string; why: string; fix: string; size: FirstCard['size'] }
export type QuickWay = 'repair' | 'again';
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

/** Something the other agent saw in a change: `what` in plain words, `why` for whoever opens it. */
export interface Remark { what: string; why: string; where?: string; weight: 'fix' | 'advice' }
/** The other agent's look at the change with this key. `sent`: the remarks that went back to be fixed. */
export interface Second { by: Agent; key: string; remarks: Remark[]; sent?: number[]; /** It couldn't look at all of the work. */ partial?: true; /** The agent is at the mistakes that were sent, or was stopped in the middle of that. */ repair?: 'busy' | 'cut' }
/** What the other agent saw so far. `code`: the change its last look was about; `topics`: per piece of work the change it saw and all it said about it; `repairs`: how often mistakes went back since the person last said something. */
export interface Looked { code: string; topics: Record<string, { tree: string; /** What the work stood on then. */ base?: string; remarks: Remark[] }>; repairs: number }

export interface Picture { id: string; name: string }

/**
 * How the app looked after a change. `page`: the address in the app; `frames`: how many pictures there are, more than one when it moves;
 * `was`: the picture of that page from before. `state`: the agent looks at it, found it right, repaired something after it, or didn't judge it.
 */
export interface Seen { id: string; at: number; page: string; frames: number; was?: string; faults?: number; /** The one before it on the same card, when the agent didn't get this one. */ after?: string; state: 'looking' | 'right' | 'repaired' | 'shown' }

/** Something the person clicked in their app, to say what should change about it. */
export interface Pointed { id: string; label: string; picture?: string; /** A file from the person: their phone sent it, or they added it here. It waits beside the words until they go. */ scan?: true }
/** The way for a phone to Cairvio: the address, and the same as a picture to scan. `code`: what the phone has to say, where it asks for one. */
export interface PhoneWay { url: string; qr?: string; code?: string; /** The phone that came in, like "iPhone". */ phone?: string }
/** Where scans go: a talk, or the words for a new one in a project. */
export type ScanInto = { session: string } | { project: string }

/** Where the window leaves room for the app, in its own pixels. */
export interface Place { x: number; y: number; width: number; height: number; phone: boolean }

/** One of two versions beside each other. `why`: it can't be shown now; `lines`: how much code there is. */
export interface BothSide { session: string; ok: boolean; why?: string; lines: number }

export interface AppState { url: string; loading: boolean; canBack: boolean; errors: number; pointing: boolean; /** The person draws on top of it. */ drawing?: boolean; /** They move the app between two drawings. */ turning?: boolean; /** Earlier views with lines that go along. */ views?: number; /** Its size changed under the lines. */ moved?: boolean; /** The app tells Cairvio what goes on inside it. */ inside?: boolean }
/** How the real program stands that this session's work is open in. `ready`: the bar can be used; `unsaved`: something in it isn't in the files yet. */
export interface AtopNow { session: string; open: boolean; ready: boolean; /** Null: this Godot can't tell. */ unsaved: boolean | null; /** The agent made something for a level, and Godot is closed. */ waits?: true; /** Why it isn't open after all. */ why?: string; /** The level couldn't be saved by itself. `beside`: this one was changed outside Godot too. */ stays?: { why: string; beside?: string }; /** It was saved just now. */ kept?: true }
/** `runs`: what in this game runs by itself as soon as Godot opens it, for the person to say yes to first. */
export type AtopOpened = { ok: true } | { ok: false; runs: string[]; print: string };
/** Something big they asked for in the bar. `offer`: it waits for their yes; `into`: the talk that makes it. */
export interface BarCard { id: string; state: 'offer' | 'waits' | 'busy' | 'plan' | 'asks' | 'ready'; text: string; into?: string }
/**
 * What the agent does in a real program. `window`: a picture of its window; `away`: it has none on the screen now; `unseen`: it runs without one; `many`: there are
 * more, and nothing says which; `other`: what is open there is something else. `at`: when the picture was taken; `made`: the program made it itself; `file`: what can be opened then.
 */
export interface ProgramNow { session: string; program: string; how: 'window' | 'away' | 'unseen' | 'many' | 'other'; at: number; picture?: string; made?: true; file?: string }
/** What the bar on top of a real program can do. */
export interface BarApi {
  tall(px: number): void; back(): void; draw(): void; undraw(): void; unmark(): void; drawn(line: [number, number][]): void; picture(full: string, thumb: string): void;
  say(words: string): void; stop(): void; undo(): void; job(what: 'stop' | 'put' | 'away'): void; card(what: 'yes' | 'here' | 'later' | 'see' | 'open' | 'swap'): void;
  onCard(cb: (c: BarCard | null) => void): () => void; /** Which version of the game this is, while more than one is open. */ onWhich(cb: (name: string) => void): () => void;
  /** What the agent in the chat makes for this level. */
  onJob(cb: (j: { text: string; state: 'busy' | 'wait' | 'asks' | 'put' } | null) => void): () => void;
  onNow(cb: (n: { selected: string[]; level: string } | null) => void): () => void; onDrawing(cb: (on: boolean) => void): () => void; onMoving(cb: (on: boolean) => void): () => void; onBusy(cb: (on: boolean) => void): () => void;
  onPicture(cb: (p: { picture: string; line: [number, number][] }) => void): () => void;
  /** `again`: words that weren't done, to go back in the box; `see`: there is more about it in the chat. */
  onSaid(cb: (s: { text: string; wrong?: boolean; undo?: boolean; again?: string; see?: boolean; /** The level is saved with it. */ saved?: boolean }) => void): () => void;
}
/** One thing the app says about itself. `under`: the part it belongs to; `many`: how many there are in a list. */
export type InsideFact = { name: string; under?: string } & ({ kind: 'number' | 'many'; value: number } | { kind: 'yes'; value: boolean } | { kind: 'text'; value: string });
/** What the app offers while it is being built: what goes on in it, and its own switches (`on`) and jumps. `bad`: why it couldn't say. */
export interface Inside { state: InsideFact[]; actions: { nth: number; id: string; name: string; on?: boolean }[]; bad?: string }

/** What came of opening the app. `start`: Cairvio can start it for this session. */
export type Opened = { ok: true; /** The person said they use it on a phone. */ phone?: true } | { ok: false; start: boolean; why?: string; /** Cairvio put it to sleep, so it starts again without a press. */ asleep?: true };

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
export interface Asks { n: string; text: string; choices: Choice[] }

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
export interface ToolAsk { what: 'use' | 'skill' | 'code' | 'have'; name: string; app?: string; plugin?: string; print?: string; why: string; gives: string; reach: string[]; needs: string[]; /** Of something from another project: the licence there, null for one Cairvio doesn't know by its words, empty when there is none. */ licence?: string | null; /** Everyone can read the project it would come in. */ open?: true }

export type SessionState = 'working' | 'needs-you' | 'waiting' | 'quiet';

/** The programs that can do the work. A session keeps the one it started with. */
export type Agent = 'claude' | 'codex' | 'opencode' | 'antigravity' | 'pi'; export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** What a script does that can't be undone. `unseen`: Cairvio couldn't read what it does. */
export type Risk = 'deletes' | 'publishes' | 'sends' | 'data' | 'unseen';
/** `busy` until it ended. `changed`: how many files of the project are different since. */
export interface ScriptRun { state: 'busy' | 'ok' | 'failed' | 'stopped'; out: string; changed?: number }
/** A script of the project. `says` and `usage`: its own first words. `takes`: it reads what stands behind it. */
export interface Script { id: string; name: string; says?: string; usage?: string; takes?: true; risks: Risk[]; last?: { at: number; by: 'you' | 'agent' }; run?: ScriptRun }
/** Something the agent made for this work that can be of use again. `file`: what it did, for the agent to read. */
export interface Handy { id: string; name: string; does: string; fills: string[]; times: number; risks: Risk[]; file: string; choice?: 'keep' | 'no' }
export interface Kept { name: string; /** It still holds a key, or a folder of the person's own computer. */ spills?: true }
/** `seen`: what was looked at already; `kept`: what the agent put in the project after a yes. */
export interface Reuse { seen: string[]; readings: number; list: Handy[]; kept?: Kept[] }

/** Where the copy of the sessions and plans goes, when the last one was made, and what went wrong with it. */
export interface Backup { folder?: string; at?: number; why?: string; busy?: boolean; /** This computer's own folder in there. */ as?: string }

export interface SessionInfo {
  /** Its agent set itself an alarm or watches something, which only goes on while its program runs. */
  alarm?: true;
  /** Since when it is out of the list: the person closed it, or it was finished. Opening it brings it back. */
  closed?: number;
  /** It changed files after its last commit, or without one. */
  loose?: true;
  /** Its code changed after the first commit, so what showed the work before that says nothing about the newest code. */
  since?: true;
  /** A command that can have changed files ran since then. */
  ran?: true;
  /** The repos it can have changed files in, by their folders. The project itself is one of them, and '?' stands for one nobody can tell, such as after it went on in a terminal. */
  places?: string[];
  /** Something came while the person looked at something else. */
  unread?: true;
  id: string;
  /** Left out: Claude Code. */
  agent?: Agent;
  project: string;
  title: string;
  /** What buttons sent that is written for the agent, so it is shown in everyday words. Left out: made before this was kept. */
  pressed?: string[];
  /** What the person answered when it asked for a step, by that step. */
  answered?: Record<string, 'yes' | 'always' | 'no'>;
  /** Marks of what the person typed themselves, so only that can count as something they like. */
  typed?: string[];
  /** What they typed last, in short. Empty: it can't be quoted as theirs. Left out: from before this was kept. */
  said?: string;
  card?: number;
  /** The agent's own id, so the same session opens in a terminal too. */
  agentId?: string;
  /** The agents that worked on it before, first one first, with the sessions they keep themselves. */
  earlier?: { agent: Agent; agentId: string }[];
  /** How much the agent's own session held at its last request, in tokens, and when that was. Left out: it doesn't say. */
  holds?: { tokens: number; at: number };
  /** The notes for a fresh session of the same agent, until it has read them. */
  onward?: string;
  /** What the person chose when the agent asked with a list. The agent's own talk keeps the question, and a fresh one doesn't. */
  picked?: { asked: string; said: string; at?: number }[];
  /** The engines that have to change first for this work. */
  legs?: Leg[];
  /** The model the person picked. Left out: what the agent takes itself. */
  wants?: string;
  /** How hard it thinks, when the person picked that. */
  effort?: Effort;
  /** They picked that model for this chat themselves, so the card is built on it too, unless they pick one for this card itself after that. */
  byHand?: true;
  /** The chat went on with the model that builds the card. `from`: what it had picked before, for what comes after the commit. */
  moved?: { from?: string };
  /** The kinds of work it builds, from its first change until the person speaks after the commit. */
  kinds?: BuildJob[];
  /** The mark of the plan that was committed last, and that nothing was said since. */
  built?: string;
  over?: true;
  /** The models the person picked for parts of this card only. */
  parts?: Partial<Record<BuildJob, string>>;
  /** The checks that stayed red, and after how many tries of the code and of the creative side. */
  failed?: { names: string[]; by: Record<string, number> };
  /** The session that waits for this one. */
  waiting?: string;
  /** Its last commit: the mark git gave it, 'main' when Cairvio put it there as one commit, or '?' when git didn't say. */
  landed?: string;
  /** The pull request of this work. */
  pull?: Pull;
  state: SessionState;
  stages: Stage[];
  wakeAt?: number;
  /** The last look at what each session folder changed, kept because the folder goes away once the work is on main. */
  changes?: Changes[];
  /** What came of reading the code back, kept because it costs a little of the plan to read again. */
  intent?: Intent;
  /** The other agent's last look at the change. */
  second?: Second;
  /** What the other agent has to remember for its next look. */
  looked?: Looked;
  /** Small things it saw, that hold nothing up. */
  later?: Remark[];
  /** The person pressed Stop and said nothing since: no look and no repair starts by itself. */
  halted?: true;
  /** What each change did to the shape of the code, kept because the change can be gone from git later. */
  effects?: Effect[];
  /** What the change reaches that main doesn't, as it was read last. */
  reach?: Reach;
  /** What it made, without the bytes: those stay in the agent's own saved session. */
  made?: Made[];
  /** What the person changed in the plan after their yes. */
  swaps?: Swap[];
  /** The drawing with three ways it can look, the plan it was drawn from, and the version the person picked. */
  concepts?: { drawing: string; plan?: string; picked?: string; /** The agent asked for it, for something this work needs. */ by?: 'agent'; /** With these words, to try it again when it came to nothing. */ asked?: string };
  /** How its last changes work, by the mark of their code: kept because it costs a little of the plan to tell again. */
  stories?: Record<string, Story>;
  /** Its handed-over work is being read back. */
  reading?: true;
  /** Said, and never heard by the agent, with why: it couldn't start yet. Kept because the agent saves only what it heard. */
  unheard?: { text: string; why: Trouble };
  /** A hand-over that still stands though the talk went on, and the code it was about. `answered`: its questions that got an answer from a button; without it, words answered them all. */
  stands?: { said: string; key: string; answered?: string[] };
  /** What the agent offered to do with the finished work. It stays on offer until that is done. */
  due?: 'commit' | 'push';
  /** It broke off halfway and still stands like that. */
  broken?: true;
  /** It was stopped after its last hand-over. That stays so while the talk goes on, until the agent hands over again or the code is as it was then (`whole`) or checked. */
  halfway?: true;
  whole?: string;
  /** What was said while the agent worked. Its own saved talk doesn't give those words back. `after`: the line they came after; `reply`: what Cairvio said to them itself. */
  midway?: { text: string; after: string; reply?: string; /** Said in a real program. */ elsewhere?: true; /** What they drew there. Its small picture stands in the notes of this session. */ drew?: { id: string; label: string } }[];
  /** The warnings about a place or the style that the person answered here. */
  heeded?: string[];
  /** The code the last checks and the last review were about. */
  proven?: { checks?: string; review?: string };
  /** What to try in the app, and what came of it. */
  tries?: Tries;
  /** The promises the person looked at by themselves, and the code that was about. */
  mine?: { key: string; ids: string[] };
  /** The same input on the old and the new code. */
  examples?: Examples;
  /** What came of breaking the promises in a copy. `key`: the code and the reading it was about. */
  guards?: { key: string; list: Guarded };
  /** The scripts it made that can be of use again. */
  reuse?: Reuse;
  /** What it suggested to add to Cairvio, the newest last. */
  missing?: Wanted[];
  /** The cards the agent made for the chat. */
  cards?: ChatCard[];
  /** Why its newest card couldn't be shown, in words for the agent. */
  cardLost?: string;
  /** What this work is for, when it makes something new. */
  brief?: Brief;
  /** The small choices the agent made by itself, the newest last. */
  decided?: Decided[];
  /** What this work will give the person, taken from the plan and their own words. */
  promises?: Promises;
  /** It only tries an idea out. */
  spike?: Spike;
  /** Cairvio had the agent tidy this work up once. */
  tidied?: true;
  /** The last pictures of the app after its changes. The pictures themselves stand in the program's own folder. */
  seen?: Seen[];
  /** Its work is handed over, and Cairvio is taking a picture of it. */
  glancing?: true;
  /** The app is open beside it from the start: the folder that app runs from, and its branch. */
  beside?: { folder: string; topic: string };
  /** It makes a first version of an app in one go: the start it belongs to, and which version it is, from 1. */
  first?: { start: string; nth: number; /** How it is made, and whether it is a game. */ made?: MadeWith; game?: true; /** The person built on one of them, so from here this is a talk like any other. */ over?: true };
  updated: number;
}

export interface Model { value: string; name: string; about: string; /** The full name it stands for. */ full?: string; efforts?: Effort[] }

/** What was said last in a session, in short. `you`: only words the person typed themselves; `it`: how its last answer begins. */
export interface LastWords { you?: string; it?: string }

/** What stands behind a link: a picture of the page. */
export interface Peek { title: string; picture: string }

/** One thing Cairvio does in the app to try it. `on`: the words a person sees on it, or the name of a key; `text`: what gets filled in. */
export interface TryStep { do: 'press' | 'fill' | 'key' | 'see' | 'gone'; on: string; text?: string; say: string }
/** `bad`: the app didn't do what it should; `stuck`: Cairvio couldn't do a step, which says nothing about the app. */
export interface TryRun { state: 'good' | 'bad' | 'stuck'; /** How many steps were done, the last one with it. Each has a picture. */ steps: number; why?: string; /** The folder its pictures are in. */ film?: string; /** What a step works on wasn't on the screen. */ missed?: true; /** Done in an app that remembered nothing. */ clean?: true; /** The app gave no answer, which says nothing about the test. */ silent?: true }
/** Something a person would do in the app to see that the change works. `page`: where it starts. */
export interface TryTest { name: string; page: string; steps: TryStep[]; /** The promises it shows, by their id. */ proves?: string[]; run?: TryRun; sent?: true; /** It isn't done without the person: Cairvio may not do it by itself, or they stopped it. */ waits?: true }
/**
 * What came of running an example on the old and the new code. `agreed`: the plan says so; `else`: the plan says something else; `also`: it
 * changed and should have stayed the same; `changed`: it changed, and nobody said to what, `asked` with the words that asked for it; `unknown`: Cairvio couldn't check it, which is never good news.
 */
export interface Ran { is: 'agreed' | 'else' | 'same' | 'also' | 'changed' | /** It wasn't there before, and nobody said what it should give. */ 'new' | 'unknown'; asked?: string; before?: Outcome; after?: Outcome; why?: string; /** All that came out of both runs, in short. */ mark?: string }
/** What a person reads of a result. `count`: when it is a number of things small enough to draw. */
export interface Outcome { say: string; count?: number }
/** One real run of one function. `input`: what goes in, in plain words; `expect`: what has to come out, taken from `agreed`: the words of the plan or the person; `asked`: their words that ask for another result, without saying which. */
export interface Example {
  input: string; topic: string; file: string; fn: string; /** The arguments, as JSON. */ args: string;
  /** The bit of the result it is about, and what that counts, like "routes". */
  look?: string; of?: string;
  /** Where the input is beside a limit. */
  limit?: 'under' | 'on' | 'over';
  promise?: string; same?: true; expect?: { value: unknown; agreed: string }; asked?: string;
  ran?: Ran; choice?: 'keep' | 'undo' | 'fix';
}
/** `key`: the code they ran on. `cannot`: why there are none. */
export interface Examples { key: string; list: Example[]; cannot?: 'language' | 'screens' | 'failed'; /** The plan they were picked for. */ plan: string }
/** `key`: the change they are for. */
export interface Tries { key: string; tests: TryTest[] }
/** One way that was tried, beside the others. `picked`: the one the note would take. */
export interface SpikeWay { name: string; picked?: true }
/** What a spike taught, read from its own note. `part`: how long a number is beside the longest one in its row. */
export interface SpikeNote {
  page: string;
  at: number;
  question: string;
  answer: string;
  advice?: 'build' | 'change' | 'drop';
  ways: SpikeWay[];
  rows: { label: string; cells: { says: string; part?: number }[] }[];
  /** What building it would take. */
  size?: 'small' | 'medium' | 'large';
  covers: string[];
}
/** The folder a try-out had, and when it was made: a later one can get the same name. */
export interface SpikePlace { path: string; made: number }
/** An idea that is tried before it is built. Its code is thrown away; what it taught stays. `folder`: that code is still there. */
/** `card`: the card it tries something for. That card's own session comes later. */
export interface Spike { question: string; card?: number; note?: SpikeNote; /** `gone`: its code went away without a press here. */ end?: 'built' | 'dropped' | 'gone'; /** The session that builds it. */ into?: string; folder?: true; topic?: string; place?: SpikePlace }
/** One idea that was tried, now or earlier. */
export interface SpikeRow { topic: string; question: string; answer?: string; at: number; page?: string; session?: string; state: 'trying' | 'decide' | 'building' | 'built' | 'build' | 'change' | 'drop' | 'known' }

/** `look`: needs the person's eye; `note`: good to know, and no reason to wait. */
export interface VerdictLine { id: 'asked' | 'checks' | 'shape' | 'grow' | 'fast' | 'tests' | 'guards' | 'tried' | 'ran' | 'reach' | 'review' | 'second'; tone: 'good' | 'look' | 'note' | 'busy'; say: string; more?: string; /** Why something couldn't be looked at, each reason once. */ whys?: string[] }
/** Can the person say yes to this change? `look`: how many lines need their eye. */
export interface Verdict { state: 'busy' | 'good' | 'look'; look: number; lines: VerdictLine[]; /** The checks ran on older code. */ stale?: true }
/** What the agent does now. `since`: when that began; `moved`: when something last came in. */
export interface Doing { what: string; since: number; moved: number; helpers?: { name: string; steps: number; what?: string }[] }

/** Where the agent is in this round, by what it really ran. `at`: the step it is at now, also between two commands; `checks` and `review`: done on the code as it is now. */
export interface Lap { at?: 'build' | 'checks' | 'review' | 'yes'; checks: boolean; review: boolean }
export interface SessionView extends Omit<SessionInfo, 'parts'> {
  /** Where the agent is now, and what still counts for the code as it is. */
  round?: Lap;
  doing?: Doing;
  /** Finished work goes through a pull request in this project. */
  throughPull?: true;
  /** Who builds what in this card. */
  builds?: BuildPart[];
  items: Item[];
  /** Text that is still being written. */
  live: string;
  question: Question | null;
  /** The app is being looked at after a change, by Cairvio or by the agent. */
  looks?: true;
  /** The address where the agent put its work to try, and which hand-over that was. */
  app?: { url?: string; turn: number };
  model?: string;
  account?: 'plan' | 'key';
  /** It asks before each step: the person chose that, or the agent gave no auto mode for this account or model. */
  asks?: 'chosen' | 'agent';
  models?: Model[];
  /** The agents that can take it over now. */
  hands?: Agent[];
  /** The one that can check this change now. */
  other?: Reviewer;
  /** Work that is handed over and not committed yet. */
  verdict?: Verdict;
  /** The tests for the change as it is now. `now`: the one that runs, and the step it is at. */
  /** It is committed, and a try-out or the comparison with the request showed that it works. */
  wasShown?: true;
  trying?: { tests: TryTest[]; now?: { test: number; step: number; /** Out of the person's sight. */ hidden?: true } };
  promised?: PromiseView;
  /** What the change does with real input, as the code is now. */
  replayed?: Examples | 'busy';
  /** Scripts to keep for later, and the ones that were kept. */
  handy?: Pick<Reuse, 'list' | 'kept'>;
  /** The agent's cards to show now. */
  chatCards?: ChatCard[];
  /** One thing it suggests to add, or that was added after a yes. */
  wanted?: Wanted;
}

export interface Card {
  number: number;
  title: string;
  labels: string[];
  summary: string;
  /** The part of a group it belongs to. */
  part?: { name: string; path: string; repo: string; /** The one on top doesn't plan for it: its Cairvio doesn't name this part. */ loose?: true };
  /** What it goes by on the board of a group, when it isn't a card of the project on top: "route#12". */
  key?: string;
  /** Its column on the board. */
  column?: string;
  /** The cards its text says it depends on, done or not. */
  needs?: CardKey[];
}
/** A number, or "route#12" for a card of a linked repo. */
export type CardKey = number | string;

/** One question about what the person uses today. `why`: a few words beside the name; `found`: Cairvio saw it in use. */
export interface UseChoices<S> { choices: { value: string; name: string; why?: string; found?: true }[]; suggested: S }
/** What Cairvio found in a project before it is switched on, and what it suggests. */
export interface Uses { /** The agents this window runs itself: always switched on, so their commits wait for a yes. */ own?: string[]; code: { value: string; name: string; repo?: string }; cards: UseChoices<string>; agents: UseChoices<string[]>; checks: UseChoices<string> }
/** What the person picked. */
export interface Picks { cards: string; agents: string[]; checks: string }

/** A part of an app, kept on this computer to use in every other one. `plugin`: it came with that plugin, and isn't the person's own. */
export interface ShelfPart {
  name: string; title: string; description: string; version: string; license: string; from: string; plugin?: string;
  /** Other parts it brings along; packages an app needs for it. */
  needs: string[]; packages: string[]; files: string[];
  /** A picture, or a small page that shows it. */
  shows?: { picture: string } | { page: string };
  /** It is a whole system or a way of working: how it works, what it was made for, and where a project can add something of its own. */
  system?: { guide: string; madeFor: string; slots: { title: string; adds: string }[] };
  /** It is a script, or pictures, models or sound, or an effect or a material for a game in Godot. Left out: a piece of an app. */
  kind?: 'script' | 'media' | 'effect' | 'material';
  /** The apps on this computer that have it, and in which version. `old`: the one on the shelf is newer. */
  apps: { project: string; name: string; version: string; old?: true }[];
}
/** A copy an agent laid ready. `print`: what the person saw, which their yes is for; `why`: it can't go on the shelf like this. */
export interface LaidPart { id: string; session: string; print: string; why?: string; part?: Omit<ShelfPart, 'apps' | 'plugin'>; /** The version it follows on the shelf. */ after?: string }
export interface PartsNow { shelf: ShelfPart[]; laid: LaidPart[]; /** This project is a game in Godot. */ godot?: true }

export type FindKind = 'part' | 'system' | 'script' | 'media';
/** Something in a project that could be of use in another one. Cairvio found it, and the person didn't choose it yet. `used`: where it is used there; `from`: the file that says what a script did, when it isn't in the project itself; `into`: the session that makes a loose copy of it, after a press on Save. */
export interface Find { id: string; project: string; kind: FindKind; name: string; does: string; files: string[]; used: string[]; from?: string; into?: string; /** It is a package of the owner: another project only has to name it. */ pack?: { name: string; from: string }; /** What a person could see of its work, when the app doesn't show that well by itself. */ shows?: string }
/** `app`: the name of its project; `making`: how the session that copies it stands. */
export interface FindRow extends Find { app: string; making?: SessionState }
/** `scan`: the look that goes on now, or what came of the last one. */
export interface FindsNow { finds: FindRow[]; /** It looks by itself after finished work. */ alone?: boolean; scan?: { now?: string; done: number; of: number; found: number; missed: string[] } }

/** One of the person's own plugins. `print`: the fingerprint of what they are shown, which a yes is for; `changed`: it was on, and is something else now. */
export interface Plugin {
  name: string; version: string; description: string; state: 'on' | 'off' | 'changed'; everywhere: boolean; print: string; why?: string;
  /** Used in this project, or added from it and waiting for a yes. `elsewhere`: in how many other projects it is on. */
  here: boolean; elsewhere: number;
  /** The folder around this project that the yes was for. */
  within?: string;
  /** Whether it can be switched on for this project alone: not in a folder without git. */
  project: boolean;
  skills: { name: string; description: string }[]; tools: { name: string }[]; parts: { id: string; title: string; description: string }[];
  /** What it can do, in plain lines; what is in it and never started; what is wrong in it. */
  reach: string[]; unused: string[]; problems: string[];
  /** When it is worth suggesting, as it says itself. */
  when?: PluginWhen | null;
  /** A page of Cairvio that it switches on. */
  page?: string;
}
export interface PluginWhen { says: string; words: string[]; files: string[]; not: string[]; notFiles: string[]; game?: true }

/** A plugin Cairvio suggests for a project. `session`: the work it came after; `needs`: what isn't on this computer yet; `untried` and `first`: what to know before a yes, and what the first time asks. */
export interface Fit { id: string; project: string; name: string; title: string; does: string; why: string; reach: string[]; print: string; needs: { name: string; web: string }[]; by?: string; untried?: string; first?: string; session?: string }
export type FitChoice = 'add' | 'later' | 'never';

/** Something the person typed to correct an agent, with the work it was in. */
export interface Said { text: string; session: string; project: string; title: string; at: number }
/** What they said again and again, as a rule. `all`: for all their projects. Nothing holds to it before their press. */
export interface HabitIdea { id: string; rule: string; project: string; session?: string; all: boolean; said: Said[] }
export interface HabitRule extends HabitIdea { on: boolean; at: number }
export type HabitChoice = 'yes' | 'later' | 'never';
/** `never`: what they said never to. */
export interface HabitsNow { on: boolean; rules: HabitRule[]; never: string[]; open?: HabitIdea }

/** Where a yes counts: in this project, in all of them, or in this one and no longer in all. */
export type PluginWhere = 'here' | 'all' | 'only';

/** A free tool that comes with Cairvio as a plugin, to add. `untried`, `first`, `also`: what the person should know about it, in whole sentences. */
export interface FreeTool {
  name: string; title: string; use: string; does: string; by: string; web?: string; untried?: string; first?: string; also?: string;
  /** `least`: the oldest version that will do. Nothing looks at which one is here. `winget`: Windows' own installer knows it by this name. */
  needs: { name: string; least?: string; web: string; winget?: string; here: boolean }[];
  /** `older`: one that differs from this is here, an earlier version or a changed copy; `other`: the person has a plugin of their own with this name. */
  added: 'yes' | 'older' | 'other' | 'no';
  /** What comes with this Cairvio: its fingerprint, what it can do, and when it is worth suggesting. */
  print?: string; reach?: string[]; when?: PluginWhen | null;
}

/** What switching Cairvio on would add. `why`: the reason it can't be done now; `uses`: left out by a Cairvio that can't look yet; `missing`: what its checks still need. */
export interface SwitchOn { files: { path: string; there: boolean }[]; why?: string; missing?: string[]; uses?: Uses }

/** Something that went to main. `onTop`: what changed the same files since, first one first; `online`: GitHub has it too. */
export interface Shipped { id: string; at: number; name: string; files: number; online: boolean; onTop: string[] }

/** What Cairvio says about what comes first. */
export interface Advice {
  goal?: { name: string; done: number; total: number };
  /** The cards that can be started, best first. `after`: the card, or the session without one, that changes the same files. */
  order: { number: CardKey; reasons: string[]; equal?: boolean; after?: number | string }[];
  /** The cards that fit beside the work that is running, best first. Left out when Cairvio didn't say. */
  start?: (number | string)[];
  /** Of those, one for each piece of work that can run next to the others. A card nothing could compare with the others isn't in it. */
  beside?: CardKey[];
  /** Bugs of high value outside the goal. */
  urgent: CardKey[];
  /** Cards that can start because what they waited for is done. */
  unlocked: CardKey[];
  /** Which cards a card waits for. */
  waits: Record<CardKey, CardKey[]>;
  /** The other repo a card waits for. */
  elsewhere: Record<CardKey, string>;
  places?: { taken: number; of: number };
}

/** A card the person writes themselves. */
export interface NewCard { title: string; kind: 'feature' | 'bug' }

/** `here`: the cards are on this computer, not on GitHub. */
export type CardList = { ok: true; here?: true; cards: Card[] } | { ok: false; why: string };

export interface Project {
  path: string;
  name: string;
  /** The project has Cairvio's stop points switched on, for at least one of the agents. */
  cairvio: boolean;
  /** The agents that have none here while another one does. */
  without?: Agent[];
}

/** A folder with git in it. `at`: when it last got a commit or another branch. */
export interface Nearby { path: string; name: string; at: number }

/** Which agents are on this computer, and the one the person picked last. */
export interface Agents { here: Agent[]; pick: Agent; /** They ask before each step. */ asks: boolean; /** The models each one offered last, and the one the person picked. */ models: Partial<Record<Agent, Model[]>>; wants: Partial<Record<Agent, string>>; efforts?: Partial<Record<Agent, Effort>>; /** What can't be picked, and why: it isn't on this computer, or is too old for Cairvio. */ missing: { agent: Agent; why: 'gone' | 'old' }[] }

/** A model that runs on this computer. `held`: it was started here, so it can be stopped here too. */
export interface Local {
  id: string; name: string; url: string;
  /** How each agent that knows it calls it. */
  refs: Partial<Record<Agent, string>>;
  state: 'off' | 'loading' | 'ready' | 'idle' | 'other'; percent?: number;
  /** What is odd about how much it can take in. */
  note?: string;
  /** The ways to start Basalt that were found for it, by what they read. */
  starts: { id: string; name: string }[]; start?: string;
  mine?: true; busy?: true; why?: string;
}

/** `title`: what the session is called, when that isn't what was said. */
export type Begin = { project: string; card: Card } | { project: string; text: string; title?: string; /** The person wrote every word of it themselves. */ typed?: boolean; /** Three small versions to feel first. */ ways?: true; /** What they picked beside the box. */ becomes?: Becomes };

/** What throwing a project away would do, read before the person chooses. */
export interface Throwing {
  /** Cairvio made it, so its folder goes along unless the person says otherwise. */
  made: boolean;
  /** Cairvio has files of its own in it. */
  linked: boolean;
  /** Why its folder has to stay. Left out: it can go. */
  stays?: string;
  /** Whether git knows a copy of everything somewhere else. `none`: this is the only one. */
  online: 'all' | 'part' | 'none';
  /** The folders of sessions, that go along with it. */
  sessions: number;
  /** Folders of sessions from when the project had another name. They stay. */
  apart?: string[];
  /** Other whole projects in its folder, that go along. */
  whole?: string[];
}
/** A project in the bin. */
export interface Binned { path: string; name: string; at: number; /** When it goes. */ until: number; /** Its folder goes to the computer's own bin then. Otherwise only Cairvio's own files go out of it. */ files: boolean; why?: string; /** Its folder isn't there. */ away?: true }

export interface Api {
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
    /** Quiet until there is something newer. `holes`: only those that close a security hole, or only the others. */
    later(project: string, holes?: boolean): Promise<void>;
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
    /** Starts a session about one of those, to decide it again. */
    again(project: string, session: string, about: string): Promise<string>;
  };
  examples: ExamplesApi;
  starting: {
    list(): Promise<Start[]>;
    /** `board`: the ideas board it starts from. */
    begin(words: string, board?: string, made?: MadeHow): Promise<string>;
    /** Makes a first version in one go, without questions. */
    quick(words: string, board?: string, made?: MadeHow): Promise<string>;
    /** The programs a game can be made with, and whether they are on this computer. No project is needed for it. */
    tools(): Promise<FreeTool[]>;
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
    /** Answers a big choice: a way, own words or `unsure`. `null` takes it back. */
    choose(id: string, choice: string, answer: string | null): Promise<void>;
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
    make(id: string, name: string, place: CodePlace): Promise<void>;
    /** Three other looks, or the first three when that stopped halfway. */
    looks(id: string, why?: string): Promise<void>;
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
  /** What a session makes of the words it began with. */
  becomes: {
    get(session: string): Promise<BecomesNow | null>;
    /** Tells its agent to make it something else. */
    pick(session: string, kind: Becomes): Promise<void>;
    onChange(run: (session: string) => void): () => void;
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
  sessions(): Promise<SessionInfo[]>;
  open(id: string): Promise<SessionView>;
  /** The person looks at something else now. */
  left(id: string): Promise<void>;
  /** Out of the list. What still runs for it stops, and nothing is thrown away. False: it is in the middle of something, so the person says first that they are `sure`. */
  shut(id: string, sure?: boolean): Promise<boolean>;
  /** Back in the list. */
  unshut(id: string): Promise<void>;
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
  /** `typed`: the person wrote every word of it themselves. */
  say(id: string, text: string, pointed?: string[], typed?: boolean): Promise<void>;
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
  game: import('./game').GameApi;
  /** Whole styles, tried on the app that is open without changing it. */
  style: import('./style').StyleApi;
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
    /** What this project can do: be opened, and become a program again. */
    can(project: string): Promise<{ open: boolean }>;
    /** Opens the app with an empty talk beside it. */
    begin(project: string): Promise<string>;
    /** The same for Cairvio itself, with a picture of what the person sees now. Null when they chose no folder. */
    own(): Promise<string | null>;
    /** What waits to go along with the first words. */
    waiting(session: string): Promise<Pointed[]>;
    /** Whether what is made here can become a program, and what came of that. Null: it is ready. */
    makes(session: string): Promise<boolean>;
    make(session: string): Promise<string | null>;
    /** Closes this program and opens the installer of the new one. */
    install(session: string): Promise<void>;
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

/** `stopped`: the window stopped and came back, with the talk that was open. `damaged`: the list couldn't be read, or was gone without `kept`; `from` is when the copy in its place was made. */
export interface HowOpened { stopped?: { talk: string | null }; damaged?: { kept: string | null; from: number | null } }
/** Work that has this computer, or waits for it. `you`: it waits until the person is away. `since`: when it started that. `screen`: it opens windows or uses the graphics card. */
export interface TurnNow { id: string; what: string; where: string; screen: boolean; since: number; state: 'busy' | 'waits' | 'you' }
/** A session that waits for the person. `question`: null when it asks on a card or can't be read. `holds`: the work that can't go on before it. */
export interface OpenQuestion { id: string; title: string; where: string; question: Question | null; holds: string[]; since: number }
/** A small choice an agent made without asking. `to`: what the person wants instead. */
export interface Decided { id: string; about: string; chose: string; instead: string[]; why?: string; to?: string; /** When they said that. */ toAt?: number }
/** What the person decided in a talk, read from that talk. `was`: what it was before. `made`: its work is saved; `left`: that talk was closed before it was. `moved`: the files of that work changed on main since. */
export interface Settled { about: string; chose: string; was?: string; at: number; session: string; talk: string; state: 'made' | 'busy' | 'left'; moved?: true }
