import type { Becomes } from '../becomes';
import type { Pull } from '../pull-types';
import type { Agent, BuildJob, BuildPart, Card, CardKey, Changes, Effect, Effort, Guarded, Intent, Leg, Made, PromiseView, Promises, Reach, Reviewer, Stage, Story, Swap, Trouble, TryTest } from './core';
import type { Brief, ChatCard, FindKind, Item, Looked, MadeWith, Outcome, Question, Remark, Reuse, Said, Second, Seen, SessionState, StackPick, StartIn, Tries, Wanted } from './studio';

interface Named { id: string; title: string }
/** What an app that opened from the project doesn't show. */
export interface NotIn { /** Something was committed after it opened. */ old: boolean; /** Work in folders of its own, the newest first. */ work: Named[]; /** The project's folder holds something that isn't committed. `by`: a talk that worked there. */ open?: { by?: Named } }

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
  /** A second reviewer is looking at the work right now, so Save it and Needs you wait for it. */
  reviewing?: true;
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
  /** Explicitly marked to keep its preview dev server running when Cairvio quits. */
  keepRunning?: true;
  /** It makes a first version of an app in one go: the start it belongs to, and which version it is, from 1. */
  first?: { start: string; nth: number; /** How it is made, and whether it is a game. */ made?: MadeWith; by?: StartIn; stack?: StackPick; game?: true; /** The person built on one of them, so from here this is a talk like any other. */ over?: true };
  updated: number;
}
export interface Model { value: string; name: string; about: string; /** The full name it stands for. */ full?: string; efforts?: Effort[] }
/** What was said last in a session, in short. `you`: only words the person typed themselves; `it`: how its last answer begins. */
export interface LastWords { you?: string; it?: string }
/** What stands behind a link: a picture of the page. */
export interface Peek { title: string; picture: string }
/**
 * What came of running an example on the old and the new code. `agreed`: the plan says so; `else`: the plan says something else; `also`: it
 * changed and should have stayed the same; `changed`: it changed, and nobody said to what, `asked` with the words that asked for it; `unknown`: Cairvio couldn't check it, which is never good news.
 */
export interface Ran { is: 'agreed' | 'else' | 'same' | 'also' | 'changed' | /** It wasn't there before, and nobody said what it should give. */ 'new' | 'unknown'; asked?: string; before?: Outcome; after?: Outcome; why?: string; /** All that came out of both runs, in short. */ mark?: string }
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
/** One question about what the person uses today. `why`: a few words beside the name; `found`: Cairvio saw it in use. */
export interface UseChoices<S> { choices: { value: string; name: string; why?: string; found?: true }[]; suggested: S }
/** What Cairvio found in a project before it is switched on, and what it suggests. */
export interface Uses { /** The agents this window runs itself: always switched on, so their commits wait for a yes. */ own?: string[]; code: { value: string; name: string; repo?: string }; cards: UseChoices<string>; agents: UseChoices<string[]>; checks: UseChoices<string> }
/** What the person picked. */
export interface Picks { cards: string; agents: string[]; checks: string }
/** A part of an app, kept on this computer to use in every other one. `plugin`: it came with that plugin, and isn't the person's own. */
export interface ShelfPart {
  name: string; title: string; description: string; version: string; license: string; from: string; plugin?: string; /** The studio shared it. */ studio?: true;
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
export interface LaidPart { id: string; session: string; print: string; why?: string; part?: Omit<ShelfPart, 'apps' | 'plugin' | 'studio'>; /** The version it follows on the shelf. */ after?: string }
export interface PartsNow { shelf: ShelfPart[]; laid: LaidPart[]; /** This project is a game in Godot. */ godot?: true; /** The folder where a studio keeps its parts together, and whether it could be reached. */ studio?: { folder: string; there: boolean } }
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
  /** The folder of Cairvio's own copy of this plugin. */
  dir?: string;
}
/** The rules of a studio. `only`: only the plugins that are `chosen` work; `other`: the studio chose another version than the one here. `there`: its folder could be reached. */
export interface StudioNow { folder: string | null; there: boolean; offline: boolean; only: boolean; plugins: { name: string; title: string; chosen: boolean; other?: true }[] }
export type StudioRule = { offline: boolean } | { only: boolean } | { plugin: string; on: boolean };
export interface PluginWhen { says: string; words: string[]; files: string[]; not: string[]; notFiles: string[]; game?: true }
/** A plugin Cairvio suggests for a project. `session`: the work it came after; `needs`: what isn't on this computer yet; `untried` and `first`: what to know before a yes, and what the first time asks. */
export interface Fit { id: string; project: string; name: string; title: string; does: string; why: string; reach: string[]; print: string; needs: { name: string; web: string }[]; by?: string; untried?: string; first?: string; session?: string }
export type FitChoice = 'add' | 'later' | 'never';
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
/** An engine or language that a plugin can start a project in. `ours`: it comes with Cairvio; `words`: what people call it. */
export interface StartTool extends Omit<StartIn, 'plugin'>, Pick<FreeTool, 'name' | 'use' | 'does' | 'by' | 'web'> { needs: Omit<FreeTool['needs'][number], 'winget'>[]; words: string[]; ours: boolean; reach: string[] }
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
export interface Project {
  path: string;
  name: string;
  /** The project has Cairvio's stop points switched on, for at least one of the agents. */
  cairvio: boolean;
  /** The agents that have none here while another one does. */
  without?: Agent[];
  /** The project's session orchestrator, when one is configured (such as "orca"). */
  orchestrator?: string;
}
/** A folder with git in it. `at`: when it last got a commit or another branch. */
export interface Nearby { path: string; name: string; at: number; /** Which project online it is, when it has a place there. */ key?: string }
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
export type Begin = { project: string; card: Card } | { project: string; text: string; title?: string; /** The person wrote every word of it themselves. */ typed?: boolean; /** Three small versions to feel first. */ ways?: true; /** What they picked beside the box. */ becomes?: Becomes; /** They want to see the plan first. */ plan?: true };
/** What the person wants at one point of a plan. */
export interface PlanNote { point: string; want: string }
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
/** `stopped`: the window stopped and came back, with the talk that was open. `damaged`: the list couldn't be read, or was gone without `kept`; `from` is when the copy in its place was made. */
export interface HowOpened { stopped?: { talk: string | null }; damaged?: { kept: string | null; from: number | null } }
/** Work that has this computer, or waits for it. `you`: it waits until the person is away. `since`: when it started that. `screen`: it opens windows or uses the graphics card. */
export interface TurnNow { id: string; what: string; where: string; screen: boolean; since: number; state: 'busy' | 'waits' | 'you' }
/** A session that waits for the person. `question`: null when it asks on a card or can't be read. `holds`: the work that can't go on before it. */
export interface OpenQuestion { id: string; title: string; where: string; question: Question | null; holds: string[]; since: number }
/** A small choice an agent made without asking. `to`: what the person wants instead. */
export interface Decided { id: string; about: string; chose: string; instead: string[]; why?: string; to?: string; /** When they said that. */ toAt?: number }
/** What discarding a session would permanently remove, checked before deletion. */
export interface DiscardLook { folder: string | null; topic: string | null; loose: string[]; unmerged: string[]; hasChanges: boolean }
/** Outcome of discarding a session: deleted, or paused for owner confirmation with what would be lost. */
export type DiscardResult = { discarded: true } | ({ discarded: false } & DiscardLook);
/** What the person decided in a talk, read from that talk. `was`: what it was before. `made`: its work is saved; `left`: that talk was closed before it was. `moved`: the files of that work changed on main since. `by`: somebody of the team decided it, and it was read from the project. */
export interface Settled { about: string; chose: string; was?: string; at: number; session: string; talk: string; state: 'made' | 'busy' | 'left'; moved?: true; by?: string }
