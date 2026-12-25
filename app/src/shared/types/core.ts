import type { Used } from '../using';
import type { From } from '../found';

export type Stage = 'plan' | 'build' | 'check' | 'commit' | 'push';

export type StepKind = 'app' | 'read' | 'search' | 'change' | 'run' | 'web' | 'helper' | 'other';

/** The pictures of an agent that used the app: one for each step, and how it was at the end. */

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

/** Something a change also moved around the code. `past`: the versions before it, oldest first. */
export type Also =
  | { kind: 'words'; words: { path: string; name: string; was?: string }[] }
  | { kind: 'version'; name: string; before?: string; after: string; past: { version: string; on: string }[] }
  | { kind: 'decision'; path: string; title: string; text: string }
  | { kind: 'page'; path: string; title: string; fresh: boolean; before?: string; after?: string };

/** One step of how a change works: something goes from one part to another. `fresh`: it is only on this side. */

/** One step of how a change works: something goes from one part to another. `fresh`: it is only on this side. */
export interface Move { from: string; to: string; say: string; carries?: string; many?: number; fresh?: true }
/** How a change works, as it went before (empty when there was nothing) and as it goes now. */

/** How a change works, as it went before (empty when there was nothing) and as it goes now. */
export interface Story { parts: string[]; before: Move[]; now: Move[] }

/** Another way to do a point of the plan. */

/** Another way to do a point of the plan. */
export interface Way { what: string; good: string; bad: string }
/** A point of the plan the person changed later. */

/** A point of the plan the person changed later. */
export interface Swap { point: string; to: string }

/** Who does a step of an idea: the person, a screen, the app's own rules, what it keeps, something outside the app, or what comes out. */

/** Who does a step of an idea: the person, a screen, the app's own rules, what it keeps, something outside the app, or what comes out. */
export type Actor = 'you' | 'screen' | 'rule' | 'data' | 'outside' | 'result';
/** `gives`: what goes on to the next one. `where`: the file and line that do it. */

/** `gives`: what goes on to the next one. `where`: the file and line that do it. */
export interface IdeaStep { who: string; kind: Actor; say: string; gives?: string; where?: string }

export interface Option extends Way { chosen?: true }
/** What an agent answers when the person doubts a choice, both sides of it. */

/** What an agent answers when the person doubts a choice, both sides of it. */
export interface Challenge { at: number; doubt: string; keep: string[]; change: string[]; ways: Way[]; advice: string; /** The person looked at it and left it as it is. */ kept?: true }
/** `page`: the page of the project that says so. Left out: an agent saw it in the code. */

/** `page`: the page of the project that says so. Left out: an agent saw it in the code. */
export interface Decision { about: string; options: Option[]; page?: string; where?: string; challenge?: Challenge }
/** Something the app does for a person: the idea, how it goes, and what was decided for it. `old`: its code changed since. */

/** Something the app does for a person: the idea, how it goes, and what was decided for it. `old`: its code changed since. */
export interface Idea { name: string; idea: string; steps: IdeaStep[]; decisions: Decision[]; old?: true; /** For every step but the last, whether the code bears out the line to the next. Null, or left out for all: nobody could look. */ sure?: (boolean | null)[] }
/** `written`: the choices the project wrote down itself. `reading`: an agent is busy with it now. */

/** `written`: the choices the project wrote down itself. `reading`: an agent is busy with it now. */
export interface Ideas { at?: number; ideas: Idea[]; written: { title: string; path: string }[]; reading?: true }

export interface CodeAt { path: string; from: number; text: string }

/** One thing you asked (or a page says), beside what the code does. */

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

/** How to switch a promise off, only ever in a copy. `find` stands once in the file; it is made never or always true, nothing, left out, or gets another number. */
export interface Off { file: string; find: string; how: 'never' | 'always' | 'nothing' | 'out' | 'number'; number?: number }
/** Whether a test notices that its promise is broken. `missed`: it passes all the same; `unknown`: nobody could check it. */

/** Whether a test notices that its promise is broken. `missed`: it passes all the same; `unknown`: nobody could check it. */
export type Guard = { state: 'caught'; /** Not this test but another in the same file. */ other?: true } | { state: 'missed'; /** The agent was asked to make it stronger. */ sent?: true } | { state: 'unknown'; why: string };
/** By the id of the promise. */

/** By the id of the promise. */
export type Guarded = Record<string, Guard>;
/** Something the person will notice in the app once the work is done. `point`: the point of the plan it says; `asked`: the person asked it, and the plan doesn't have it; `test`: the name the spec gives its test. */
/** `also`: when it must still be true, in cases the plan is easily silent about. */

/** Something the person will notice in the app once the work is done. `point`: the point of the plan it says; `asked`: the person asked it, and the plan doesn't have it; `test`: the name the spec gives its test. */
/** `also`: when it must still be true, in cases the plan is easily silent about. */
export interface Promised { id: string; say: string; point?: string; asked?: true; test?: string; also?: string[] }
/** `from`: the mark of the plan, the spec or the request they were taken from. */

/** `from`: the mark of the plan, the spec or the request they were taken from. */
export interface Promises { from: string; list: Promised[]; /** They stand in a spec, in its own words. */ spec?: true; /** What the person read under the promises of the plan, before a spec took their place. */ still?: string[] }
/** What shows that a promise is kept. `code`: read back by someone who didn't know it was asked. */

/** What shows that a promise is kept. `code`: read back by someone who didn't know it was asked. */
export type Shown = { by: 'code'; where: string } | { by: 'test'; name: string; at: string; guard?: Guard } | { by: 'film'; test: number; of: TryTest } | { by: 'ran'; input: string; after: string };
/**
 * One promise and how far it is. `look`: something is wrong, and `says` tells what; `settled`: the person decided it may differ.
 * `gap`: asked, and not in the plan that waits for a yes; `extra`: in the code, and never asked; `watch`: the test that would show it.
 */

/**
 * One promise and how far it is. `look`: something is wrong, and `says` tells what; `settled`: the person decided it may differ.
 * `gap`: asked, and not in the plan that waits for a yes; `extra`: in the code, and never asked; `watch`: the test that would show it.
 */
export interface PromiseRow { id: string; say: string; stage: 'planned' | 'built' | 'proven' | 'look' | 'settled'; proof: Shown[]; also?: string[]; says?: string; gap?: true; extra?: true; watch?: number; asking?: true; /** Settled because the person said yes to all of the work, not to this. */ saved?: true; /** Nothing could show it, and the person looked at it in the app. */ mine?: true }
/** All promises of a session. `now`: what is being read; `open`: there is something in it for the person to see. */

/** All promises of a session. `now`: what is being read; `open`: there is something in it for the person to see. */
export interface PromiseView { rows: PromiseRow[]; now?: 'finding' | 'reading'; failed?: true; open: boolean }
/** The code read back by an agent that didn't know the request, and laid beside it. */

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

/** A place in the code, or an area of the app, that Cairvio's numbers point at. `weight`: how bad, among spots of its kind. */
export interface Spot { part: string; kind: 'again' | 'spread' | 'busy' | 'untested' | 'circle'; weight: number; facts: string[] }
/** Cairvio's warning about where a card lands. `first`: it says to look at the design before the card. */

/** Cairvio's warning about where a card lands. `first`: it says to look at the design before the card. */
export interface Heed extends Spot { first: boolean; card?: number; around?: Around }
/** A part of the app, with the files in it that count here. */

/** A part of the app, with the files in it that count here. */
export interface Neighbour { name: string; files: string[] }

export interface Around { name: string; usedBy: Neighbour[]; uses: Neighbour[] }
/** A value in the change that the project's style doesn't have. `same`: the style has this very value under a name. */

/** A value in the change that the project's style doesn't have. `same`: the style has this very value under a name. */
export interface Drifted { file: string; kind: 'colour' | 'font size' | 'corner radius' | 'gap'; value: string; same?: string }

/** What a change did to the shape of the code: only the numbers that moved. */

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

/** One rule that got looser: the old and the new value when Cairvio's line could be read. `id`: how the project's own list knows it. */
export interface LooseRule { id: string; say: string; before?: string; after?: string }
/**
 * What a change reaches that main doesn't. `key`: the code it was read from; `unlisted`: the project's network check stops it, because it isn't on its list;
 * `no`: its licence forbids it here; `away`: the code reads it and git doesn't hold it; `unread`: what nobody could look at this time.
 */

/**
 * What a change reaches that main doesn't. `key`: the code it was read from; `unlisted`: the project's network check stops it, because it isn't on its list;
 * `no`: its licence forbids it here; `away`: the code reads it and git doesn't hold it; `unread`: what nobody could look at this time.
 */
export interface Reach { key: string; hosts: { host: string; parts: string[]; unlisted?: true }[]; data: { folder: string; files: string[]; no?: true; away?: true }[]; rules: LooseRule[]; unread?: 'rules' | 'all'; /** The debug menu is in the build people would get, or nobody could look. */ left?: 'in' | 'unknown' }

export type ReachAsk = ({ what: 'host' } & Reach['hosts'][number]) | ({ what: 'data' } & Reach['data'][number]) | { what: 'rules'; rules: LooseRule[] };

/** Something outside the app that it uses: a service, or data somebody made. */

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

/** A limit with what was really measured. Without `value` nobody measured it. */
export interface Gauge { id: 'weight' | 'speed' | 'size'; value?: number; limit?: number; unit: string; at?: number; note?: string; rows: { name: string; value?: number; limit?: number; was?: number; /** The limit when today becomes the measure. */ next?: number }[]; take?: true; /** The app changed after it was measured. */ stale?: true }
/** Exceptions that were there before a rule. `was`: how many there were, oldest first; no `items`: never counted. */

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

/** What the project file becomes when the person says yes: the lines that go and come, and how many others then still wait. */
export interface AllowPlan { file: string; gone: string[]; came: string[]; stamp: string; left: number }

/** Whether a change leaves the code ready to grow. */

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

/** What Cairvio says about the proof of a change. `early`: the project is still a prototype; `timed`: the checks on speed that are due for it. */
export interface Proof { untested: boolean; early: boolean; timed: ('page weight' | 'speed')[] }
/** How fast the pages open. `kb`: what a page downloads before it works; the times are of a slow phone, as Cairvio says them. */

/** How fast the pages open. `kb`: what a page downloads before it works; the times are of a slow phone, as Cairvio says them. */
export interface Pace { worse: { say: string; where: string[] }[]; pages: { name: string; kb?: number; most?: number; first?: string; usable?: string; tap?: string; compared?: true }[] }

/** A part of the app as the architecture page shows it. `long`: its very long functions; `tied`: its files that need each other in a circle. */

/** A part of the app as the architecture page shows it. `long`: its very long functions; `tied`: its files that need each other in a circle. */
export interface Part { name: string; files: { path: string; name: string; users: number }[]; long: number; tied: number; fresh?: boolean; /** The big part it is in. */ group?: string }
/** `files`: how many files of `from` use `to`. */

/** `files`: how many files of `from` use `to`. */
export interface Level { parts: Part[]; links: { from: string; to: string; files: number; fresh?: boolean }[] }
/** The whole app: its big parts, the parts in them, and what uses what on both levels. */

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

/** `never`: these parts never use those. `only`: this part uses nothing else. `broken`: how often it is broken already, known and allowed. */
export interface Rule { kind: 'never' | 'only'; name: string; from: string[]; to: string[]; broken: number }
/** What happens when one file breaks a rule. `stopped`: Cairvio's check stops it. */

/** What happens when one file breaks a rule. `stopped`: Cairvio's check stops it. */
export interface Tried { from: string; file: string; to: string; target: string | null; stopped: boolean }
/** A moment in the life of the code on main. */

/** A moment in the life of the code on main. */
export interface Moment { commit: string; at: number }

/** A repo that belongs with a project, like an engine it is built on. `path`: its folder here; `at`: the version the project asks for; `latest`: a newer one. */

/** A repo that belongs with a project, like an engine it is built on. `path`: its folder here; `at`: the version the project asks for; `latest`: a newer one. */
export interface Linked { name: string; repo: string; path?: string; at?: string; latest?: string; root?: boolean; /** What the project's own Cairvio calls it: "route" in "route#12". */ key?: string }
/** The cards of one part of a group. */

/** The cards of one part of a group. */
export interface PartCards { part: Linked & { path: string }; list: CardList }

/**
 * A package with a newer version. `own`: of the person's own repos; `small`: a small step; `big`: one that needs a look first;
 * `inside`: another package brings it along, and it has a known security hole. `closes`: how bad the hole is that this closes.
 */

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

/**
 * A change in an engine that has to come first, in a session of its own. `before`: the newest version when it started; without one
 * the engine has no versions. `ready`: it is there, and this work hasn't heard it yet. `tip`: where its main stood when the change
 * landed there. `byHand`: the person didn't want to wait longer.
 */
export interface Leg { session: string; repo: string; name: string; before?: string; tip?: string; state: 'busy' | 'ready' | 'taken'; version?: string; byHand?: true }

/** A review Cairvio's numbers ask for. */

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

/** One piece of a screen as its style says it, and the screen it is on. */
export interface Outline { kind: 'button' | 'card' | 'dialog'; on: string; draw: { back?: string; ink?: string; round?: string; line?: string } }

/** The look of the app at a moment its colours or its taste changed on main. `changed`: the names of the colours that are new or different; `taught`: what a pick of the person added. */

/** The look of the app at a moment its colours or its taste changed on main. `changed`: the names of the colours that are new or different; `taught`: what a pick of the person added. */
export interface Look { commit: string; at: number; name: string; colours: Taste['colours']; changed: string[]; taught: string[] }
/** What is kept about the project and its owner, and used from then on. */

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

/** Something a session made. `page`: in the project's docs, at `path`; `link`: on claude.ai. */
export interface Made { id: string; kind: 'picture' | 'plan' | 'page' | 'link'; name: string; path?: string; url?: string }

export interface MadeBy { session: string; title: string; at: number; things: Made[] }

/** How hard a check is: it stops the work, it only says so, or it doesn't look. */

/** How hard a check is: it stops the work, it only says so, or it doesn't look. */
export type Force = 'fail' | 'advise' | 'off';

export type Phase = 'prototype' | 'pilot' | 'production';
/** From which size of card a step is done. */

/** From which size of card a step is done. */
export type Size = 'always' | 'small' | 'medium' | 'large' | 'never';
/** The project's own rules, as they stand in `.cairvio/levels.json`: only what differs from the phase. */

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

/** Who does a step of the work, from the person's own choice of models. */
export type BuildJob = 'build' | 'design' | 'hard';

export type Job = 'plan' | 'review' | 'small' | BuildJob;
/** Who builds a part of a card. `own`: picked for this card only. `listed`: what the list says. `by`: another agent, which this one can only be asked to hand it to. */

/** Who builds a part of a card. `own`: picked for this card only. `listed`: what the list says. `by`: another agent, which this one can only be asked to hand it to. */
export interface BuildPart { job: BuildJob; model: string; id?: string; own?: true; listed?: string; by?: string }

export interface Who { step: Job; model: string; /** Picked, but it can't be used now. */ off?: true; /** Other models that do a part of this step. */ also?: string[]; /** The name the agent knows it by. */ id?: string; /** With the service it comes from, where the agent has more of them. */ ref?: string; agent?: string; effort?: string }
/** A model a step can be given to. `id`: as its agent knows it. */

/** A model a step can be given to. `id`: as its agent knows it. */
export interface Pickable { agent: Agent; id: string; name: string }
/** What the person pays for, or has running here. `large`: the bigger plan of that service. */

/** What the person pays for, or has running here. `large`: the bigger plan of that service. */
export type Paid = 'claude' | 'codex' | 'antigravity';

export type Plans = Partial<Record<Paid | 'local', 'normal' | 'large'>>;
/** A ready list of who does what. `own`: a list the person had before. */

/** A ready list of who does what. `own`: a list the person had before. */
export interface ReadyList { id: string; name: string; about: string; steps: (Pickable & { step: Job })[]; own?: true }

export interface Suits { id: string; why: string }
/** `asked`: the person said what they have. `chosen`: they have a list of their own already. `now`: the preset that is in it. */

/** `asked`: the person said what they have. `chosen`: they have a list of their own already. `now`: the preset that is in it. */
export interface ReadyLists { plans: Plans; asked: boolean; chosen: boolean; here: (Paid | 'local')[]; list: ReadyList[]; advised: Suits | null; /** Services the person has, whose models aren't known here yet. */ unknown: Paid[]; now?: string }
/** Who looks at a change. `full`: the one that should do it, but its plan is used up until then. */

/** Who looks at a change. `full`: the one that should do it, but its plan is used up until then. */
export interface Reviewer { agent: Agent; model?: string; id?: string; full?: { agent: Agent; until: number } }

export type Tone = 'good' | 'warn' | 'bad' | 'plain';
/** An answer of Cairvio, drawn. */

/** The look of the picked drawing, as far as it shows in its colours. */
export interface Taste { name: string; idea: string; colours: { name: string; day: string; night?: string }[] }
/** A place online that Cairvio knows by name. `newPage`: where a person makes an empty project there; `cards`: its board can hold the cards. */

/** The programs that can do the work. A session keeps the one it started with. */
export type Agent = 'claude' | 'codex' | 'opencode' | 'antigravity' | 'pi'; export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** What a script does that can't be undone. `unseen`: Cairvio couldn't read what it does. */

/** One thing Cairvio does in the app to try it. `on`: the words a person sees on it, or the name of a key; `text`: what gets filled in. */
export interface TryStep { do: 'press' | 'fill' | 'key' | 'see' | 'gone'; on: string; text?: string; say: string }
/** `bad`: the app didn't do what it should; `stuck`: Cairvio couldn't do a step, which says nothing about the app. */

/** `bad`: the app didn't do what it should; `stuck`: Cairvio couldn't do a step, which says nothing about the app. */
export interface TryRun { state: 'good' | 'bad' | 'stuck'; /** How many steps were done, the last one with it. Each has a picture. */ steps: number; why?: string; /** The folder its pictures are in. */ film?: string; /** What a step works on wasn't on the screen. */ missed?: true; /** Done in an app that remembered nothing. */ clean?: true; /** The app gave no answer, which says nothing about the test. */ silent?: true }
/** Something a person would do in the app to see that the change works. `page`: where it starts. */

/** Something a person would do in the app to see that the change works. `page`: where it starts. */
export interface TryTest { name: string; page: string; steps: TryStep[]; /** The promises it shows, by their id. */ proves?: string[]; run?: TryRun; sent?: true; /** It isn't done without the person: Cairvio may not do it by itself, or they stopped it. */ waits?: true }
/**
 * What came of running an example on the old and the new code. `agreed`: the plan says so; `else`: the plan says something else; `also`: it
 * changed and should have stayed the same; `changed`: it changed, and nobody said to what, `asked` with the words that asked for it; `unknown`: Cairvio couldn't check it, which is never good news.
 */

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

/** A number, or "route#12" for a card of a linked repo. */
export type CardKey = number | string;

/** One question about what the person uses today. `why`: a few words beside the name; `found`: Cairvio saw it in use. */

/** `here`: the cards are on this computer, not on GitHub. */
export type CardList = { ok: true; here?: true; cards: Card[] } | { ok: false; why: string };
