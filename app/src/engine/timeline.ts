import { editsByCommand } from './by-command';
import { changesFiles, filesOf, keptBehind, looksAt, outcome, type Afar } from './afar';
import { isAside, isText } from './beside-work';
import { onCard } from './chatcards';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { basename } from 'node:path/posix';
import type { Changes, Check, Drifted, Effect, Heed, Item, Lap, Picture, Point, Pointed, ReviewRound, Second, Seen, Stage, Step } from '../shared/types';
import { agreed, asksToBuild, offeredIn, withoutAsk, type Offered } from './ask';
import { stripActions } from './actions';
import { readDrift, readHeed } from './health';
import { checksOf, showsPart, gatePassed, isRemembered, readReview, UNFINISHED } from './report';
import { openLine, servedAt } from './live';
import { isAtBar, isPlanFirst, isPointed, withoutPointed } from './pointed';
import { notSignedIn } from './signed-out';
import { isLook, judgedIt, lookedIn } from './seen';
import { counted, type Fails } from './fails';
import { doingNow } from './midway';
import { isSpike } from './spike';
import { onlyLooks, onlySaves, pathsIn, readCommand, UNSURE, wentTo, stepFor, type Command } from './steps';
import { repairIn } from './second';
import { tidiedIn } from './verdict';
import { usedIn } from '../shared/using';

export interface Timeline {
  /** The card this session is for. */
  card?: number;
  items: Item[];
  live: string;
  stages: Stage[];
  /** Where the last commit went, see SessionInfo. */
  landed?: string;
  /** Its pull request, and how often the agent sent work to it. */
  pull?: { url: string; turn: number };
  /** The sessions this work runs in: each has its own folder and branch. */
  topics: string[];
  /** The person wants to see the plan first, and said no yes to one yet. Then a plan has its card also halfway the work. */
  wantsPlan?: boolean;
  /** Choices offered by the currently open plan, read from its buttons and numbered ways. */
  planChoices?: Offered;
  /** What the approved plan said it would touch. */
  touches: string[];
  /** What Cairvio warned about when the agent read the card, and the values the last checks found outside the style. */
  heed: Heed | null;
  drifted: Drifted[];
  /** Nothing was edited since the checks passed, as far as the agent's own steps tell. `reviewed`: since the last review. */
  fresh: boolean;
  /** The project it works in. */
  home?: string;
  /** Something was changed since the last run of the checks. */
  mended?: boolean;
  /** Its checks run where it doesn't see them. What they found is read once it is there. */
  afar?: Afar;
  /** The last checks ran out of sight, and began then: what changed since isn't in them. */
  asOf?: number;
  /** How many edits there were. */
  edits: number;
  /** Files changed since its last commit. */
  loose?: boolean;
  /** Its code changed after a commit. */
  since?: true;
  /** The step it is at, by the last thing it ran that belongs to one. Empty once that ended well. */
  at?: Lap['at'];
  /** A command that can have changed files ran since its last commit. */
  ran?: boolean;
  /** Where it can have changed files: paths as the agent wrote them, '.' for the folder it began in and '?' for one that can't be read. Commits don't take these away: git says whether they held all of it. */
  places?: string[];
  /** Where it went meanwhile, and so where its next commands can run. */
  went?: string[];
  /** Loose and ran from before a try-out began: its code goes away, and the work from before it doesn't. */
  before?: { loose: boolean; ran: boolean };
  reviewed: boolean;
  /** What failed the same way, and how often in a row. Words of the person start the count again. */
  fails: Fails;
  /** Where the work can be tried, and how often the agent handed it over. */
  app: { url?: string; turn: number };
  /** The pictures themselves, by id. The timeline holds only their names, because it is sent to the window often. */
  album: Map<string, string>;
}

export const empty = (card?: number): Timeline => ({ ...(card ? { card } : {}), items: [], live: '', stages: [], topics: [], touches: [], heed: null, drifted: [], edits: 0, fresh: false, reviewed: false, fails: {}, app: { turn: 0 }, album: new Map() });

interface Block { type: string; [key: string]: unknown }
/** What the timeline reads from a message, live or from a saved session. */
export type Line = Pick<Extract<SDKMessage, { type: 'user' | 'assistant' }>, 'type'> & {
  uuid?: string;
  message: unknown;
  parent_tool_use_id: string | null;
};

const MAX_OUTPUT = 4000;
/** Tools that become a question above the chat instead of a step. */
const EDITS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const SHELLS = new Set(['Bash', 'PowerShell', 'Monitor']);
/** Tools that surely change no file. Any other one can, such as one of a plugin. */
const READS = new Set(['Read', 'LS', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Skill', 'ToolSearch', 'TodoRead', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskGet', 'TaskList', 'TaskOutput', 'TaskStop', 'BashOutput', 'KillShell', 'AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup', 'question', 'todowrite', 'todoread']);
/** Helpers that can only read. What another one did is not in a saved talk. */
const READERS = new Set(['Explore', 'Plan']);
/** All words a tool was given, how deep they stand in it. */
const wordsIn = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' ? Object.values(v).map(wordsIn).join('\n') : '');
const canChange = (tool: string, input: Record<string, unknown>) => {
  if (SHELLS.has(tool)) return typeof input.command !== 'string' || !onlyLooks(input.command);
  return !READS.has(tool) && !EDITS.has(tool) && !((tool === 'Agent' || tool === 'Task') && READERS.has(String(input.subagent_type)));
};
const QUESTIONS = new Set(['AskUserQuestion', 'ExitPlanMode']);

const blocksOf = (message: unknown): Block[] => {
  const content = (message as { content?: unknown } | null)?.content;
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return Array.isArray(content) ? (content as Block[]) : [];
};

const textOf = (content: unknown): string =>
  typeof content === 'string' ? content : blocksOf({ content }).filter((b) => b.type === 'text').map((b) => String(b.text ?? '')).join('\n');

/** What a person typed, out of a saved session; null for lines Claude Code wrote itself. */
export function typed(text: string): string | null {
  const name = /<command-name>\/?([\w:-]+)<\/command-name>/.exec(text)?.[1];
  if (name) return withoutPointed(`/${name} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? ''}`).trim();
  if (/^\s*(?:<[a-z][\w-]*[\s>]|Caveat: The messages below|This session is being continued|\[Request interrupted)/.test(text)) return null;
  return withoutPointed(text).trim() || null;
}

const newId = (() => { let n = 0; return (p: string) => `${p}${++n}`; })();

export function add(t: Timeline, item: Item): Timeline {
  return { ...t, live: '', items: [...t.items, item] };
}

const answered = (t: Timeline, state: 'approved' | 'older'): Timeline => {
  const at = t.items.findLastIndex((it) => it.kind === 'plan' && it.state === 'open');
  return at < 0 ? t : { ...t, planChoices: undefined, ...(t.wantsPlan ? { wantsPlan: false } : {}), items: t.items.with(at, { ...(t.items[at] as Extract<Item, { kind: 'plan' }>), state }) };
};

/** The agent changes something while a plan the person asked for still stands open: what they said last decides whether that was their yes. */
function settled(t: Timeline): Timeline {
  const at = t.wantsPlan ? t.items.findLastIndex((it) => it.kind === 'plan' && it.state === 'open') : -1;
  if (at < 0) return t;
  const said = t.items.slice(at).findLast((it) => it.kind === 'you');
  return answered(t, said?.kind === 'you' && agreed(said.text, true, t.planChoices ?? (t.items[at] as Extract<Item, { kind: 'plan' }>).text) ? 'approved' : 'older');
}

/** A plain yes (or a real offered choice) right after the plan is the yes to that plan. */
export const youSaid = (t: Timeline, text: string, pointed: Pointed[] = []) => add({ ...(((last) => (last?.kind === 'plan' && last.state === 'open' && agreed(text, false, t.planChoices ?? last.text) ? answered(t, 'approved') : t))(t.items.findLast((it) => it.kind === 'say' || it.kind === 'plan'))), fails: {}, at: undefined }, { id: newId('y'), kind: 'you', text, ...(pointed.length ? { pointed } : {}) });

/** Cairvio sent it back by itself. */
export const sentBack = (t: Timeline, facts: string[], repair = false) => add({ ...t, at: 'build' }, { id: newId('b'), kind: 'back', facts, ...(repair ? { repair: true as const } : {}) });

function withStep(t: Timeline, step: Step): Timeline {
  const last = t.items.at(-1);
  if (last?.kind !== 'work') return add(t, { id: newId('w'), kind: 'work', steps: [step] });
  return { ...t, live: '', items: [...t.items.slice(0, -1), { ...last, steps: [...last.steps, step] }] };
}

function patch(t: Timeline, id: string, change: (s: Step) => Step): Timeline {
  return {
    ...t,
    items: t.items.map((it) => (it.kind === 'work' && it.steps.some((s) => s.id === id)
      ? { ...it, steps: it.steps.map((s) => (s.id === id ? change(s) : s)) } : it)),
  };
}

/** Stands under what they asked in a real program, when this agent makes it. */
export const PASSED = 'You asked this in Godot, so it goes in your open level there.';
/** Something new was asked: in the talk, or of this agent from a real program. */
export const isAsked = (it: Item) => it.kind === 'you' || (it.kind === 'elsewhere' && it.reply === PASSED);

/** A card that keeps one place while the work goes round: it is renewed there until the person says something. */
function renew<K extends Item['kind']>(t: Timeline, kind: K, make: (old: Extract<Item, { kind: K }> | null) => Item, same: (it: Extract<Item, { kind: K }>) => boolean = () => true): Timeline {
  for (let i = t.items.length - 1; i >= 0 && !(kind === 'pictures' ? isAsked(t.items[i]!) : t.items[i]!.kind === 'you'); i--) {
    const it = t.items[i]!;
    if (it.kind === kind && same(it as Extract<Item, { kind: K }>)) return { ...t, items: t.items.with(i, { ...make(it as Extract<Item, { kind: K }>), id: it.id }) };
  }
  return add(t, make(null));
}

const withChecks = (t: Timeline, checks: Check[]) => renew(t, 'checks', (old) => ({ id: newId('c'), kind: 'checks', checks, tries: (old?.tries ?? 0) + 1 }));
const lastChecks = (t: Timeline): Check[] => { const it = t.items.findLast((x) => x.kind === 'checks'); return it?.kind === 'checks' ? it.checks : []; };
const withRound = (t: Timeline, round: ReviewRound) => renew(t, 'review', (old) => ({ id: newId('r'), kind: 'review', rounds: [...(old?.rounds ?? []), round] }));

export function withChanges(t: Timeline, changes: Changes): Timeline {
  const last = t.items.findLast((it) => it.kind === 'changes' && it.changes.topic === changes.topic);
  if (last?.kind === 'changes' && last.changes.tree === changes.tree && last.changes.base === changes.base) return t;
  const live = t.live, at = last ? t.items.indexOf(last) : -1, after = t.items.slice(at + 1);
  // One piece of work has one card. What the person said meanwhile stands above it then, and the card isn't there twice.
  if (last?.kind === 'changes' && after.some((it) => it.kind === 'you') && !after.some((it) => it.kind === 'stage' && it.stage === 'commit')) return { ...add({ ...t, items: t.items.toSpliced(at, 1) }, { ...last, changes }), live };
  return { ...renew(t, 'changes', () => ({ id: newId('d'), kind: 'changes', changes }), (it) => it.changes.topic === changes.topic), live };
}

/** The code beside the request. It has one place until the person says something, like the other cards. */
export function withIntent(t: Timeline, state: Extract<Item, { kind: 'intent' }>['state'], points: Point[] = []): Timeline {
  const here = t.items.findLastIndex((it) => it.kind === 'you');
  const items = t.items.filter((it, i) => i > here || !isReading(it));
  return { ...renew({ ...t, items }, 'intent', () => ({ id: newId('i'), kind: 'intent', state, points })), live: t.live };
}
/** Right under what changed, because it is about that. A newer one for the same work takes its place. */
export function withEffect(t: Timeline, effect: Effect | null, topic: string): Timeline {
  const items = t.items.filter((it) => it.kind !== 'effect' || it.effect.topic !== topic);
  const at = items.findLastIndex((it) => it.kind === 'changes' && it.changes.topic === topic);
  return effect && at >= 0 ? { ...t, items: items.toSpliced(at + 1, 0, { id: newId('e'), kind: 'effect', effect }) } : { ...t, items };
}
const isReading = (it: Item) => it.kind === 'intent' && it.state === 'reading';
/** The change it was reading is not the change anymore. */
export const withoutReading = (t: Timeline): Timeline => ({ ...t, items: t.items.filter((it) => !isReading(it)) });

/** What the other agent thinks of the change. Null takes away a look that no longer fits it. */
export function withSecond(t: Timeline, state: Extract<Item, { kind: 'second' }>['state'] | null, look: Omit<Second, 'key'>): Timeline {
  if (!state) return { ...t, items: t.items.filter((it) => it.kind !== 'second' || it.state === 'read') };
  const at = t.items.findLast((it) => it.kind === 'second' && it.state !== 'read') ?? (look.sent ? t.items.findLast((it) => it.kind === 'second' && !it.sent) : undefined);
  // remarks nothing was done with go once there are newer ones: what the person ticks there would be taken from the new list
  const items = t.items.filter((it) => it.kind !== 'second' || it === at || (it.state === 'read' && (it.sent || state !== 'read')));
  const card = { kind: 'second' as const, state, by: look.by, remarks: look.remarks, ...(look.sent ? { sent: look.sent } : {}), ...(look.partial ? { partial: true as const } : {}) };
  // a look that ends stays where it began, also when the person said something meanwhile
  if (at) return { ...t, items: items.map((it) => (it === at ? { id: at.id, ...card } : it)) };
  return { ...renew({ ...t, items }, 'second', () => ({ id: newId('o'), ...card })), live: t.live };
}

/** Takes the card away when the agent undid everything on it. */
export function withoutChanges(t: Timeline, topic: string): Timeline {
  const at = t.items.findLastIndex((it) => it.kind === 'changes' && it.changes.topic === topic);
  return at < 0 ? t : { ...t, items: t.items.toSpliced(at, 1) };
}

/** How a picture is called in the talk, after its file. */
export const pictureName = (path: string) => basename(path.replaceAll('\\', '/')).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') || 'Picture';
function withPictures(t: Timeline, blocks: Block[], path: string): Timeline {
  const pictures: Picture[] = [];
  for (const b of blocks) {
    const source = b.source as { type?: string; media_type?: string; data?: string } | undefined;
    if (b.type !== 'image' || source?.type !== 'base64' || !source.data || !/^image\/(?:png|jpeg|webp|gif|svg\+xml)$/.test(source.media_type ?? '')) continue;
    const id = newId('p');
    t.album.set(id, `data:${source.media_type};base64,${source.data}`);
    pictures.push({ id, name: pictureName(path) });
  }
  if (!pictures.length) return t;
  // earlier tries of the same picture come along, so they stand together
  const from = t.items.findLastIndex((it) => it.kind === 'stage' && it.stage === 'commit'), here = t.items.findLastIndex(isAsked);
  const tries: Picture[] = [];
  const items = t.items.flatMap((it, i): Item[] => {
    if (it.kind !== 'pictures' || i < from || i > here) return [it];
    const again = it.pictures.filter((p) => p.name !== 'Picture' && pictures.some((x) => x.name === p.name)), rest = it.pictures.filter((p) => !again.includes(p));
    tries.push(...again);
    return rest.length ? [again.length ? { ...it, pictures: rest } : it] : [];
  });
  return renew({ ...t, items }, 'pictures', (old) => ({ id: newId('g'), kind: 'pictures', pictures: [...tries, ...(old?.pictures ?? []), ...pictures] }));
}

/**
 * A picture of the app after a change. The pictures of one round stand on one card, right above the agent's last words, so what it hands
 * over stays the last thing the person reads.
 */
export function withSeen(t: Timeline, look: Seen): Timeline {
  const at = t.items.findLastIndex((it) => it.kind === 'seen'), old = at > t.items.findLastIndex((it) => it.kind === 'you') ? t.items[at] as Extract<Item, { kind: 'seen' }> : null;
  // it was sent this one, and changed something since: that is what made a new picture
  const looks = [...(old?.looks ?? []).filter((l) => l.id !== look.id).map((l) => (l.state === 'looking' ? { ...l, state: 'repaired' as const } : l)), look];
  const items = t.items.filter((it) => it !== old), said = items.findLastIndex((it) => it.kind === 'say' || it.kind === 'plan');
  const last = said > items.findLastIndex((it) => it.kind === 'you') ? items.splice(said, 1) : [];
  return { ...t, items: [...items, { id: old?.id ?? newId('l'), kind: 'seen', looks }, ...last] };
}
/** The picture the agent has now, and didn't answer yet. */
export const lookingAt = (t: Timeline): Seen | undefined => { const it = t.items.findLast((x) => x.kind === 'seen' || x.kind === 'you'); return it?.kind === 'seen' ? it.looks.findLast((l) => l.state === 'looking') : undefined; };

function reach(t: Timeline, stage: Stage): Timeline {
  if (t.stages.includes(stage)) return stage === 'plan' || stage === 'build' ? settled(t) : t;
  let next: Timeline = { ...t, stages: [...t.stages, stage] };
  // The plan and the checks have a card of their own that says it.
  const plan = t.items.findLastIndex((it) => it.kind === 'plan' && it.state !== 'older');
  if (plan >= 0) {
    // Without a card nothing saves the plan, and the work just starts. A plan the person never said yes to isn't called approved.
    const said = t.items.slice(plan).findLast((it) => it.kind === 'you' && !onCard(it.text));
    next = answered(next, said?.kind === 'you' && agreed(said.text, stage === 'plan' || stage === 'build', t.planChoices ?? (t.items[plan] as Extract<Item, { kind: 'plan' }>).text) ? 'approved' : 'older');
    if (stage === 'plan') return next;
  }
  if (stage === 'check' && t.items.some((it) => it.kind === 'checks')) return next;
  return add(next, { id: newId('s'), kind: 'stage', stage });
}

function said(t: Timeline, text: string): Timeline {
  const look = lookingAt(t), judged = look && judgedIt(text);
  if (judged) return withSeen({ ...t, live: '' }, { ...look, state: judged === 'right' ? 'right' : 'shown' });
  const url = openLine(text);
  if (url) t = { ...t, app: { url, turn: t.app.turn + 1 } };
  const asks = t.stages.length && !t.wantsPlan ? null : asksToBuild(text);
  // a small question doesn't push away the plan that waits
  if (!asks || (!asks.sure && t.items.some((it) => it.kind === 'plan' && it.state === 'open'))) return add(t, { id: newId('a'), kind: 'say', text: stripActions(text) });
  // halfway the work the plan before it still says what was agreed
  const items = t.items.map((it) => (it.kind === 'plan' && !(t.stages.length && it.state === 'approved') ? { ...it, state: 'older' as const } : it));
  return add({ ...t, items, planChoices: offeredIn(text) }, { id: newId('a'), kind: 'plan', text: withoutAsk(text), state: 'open' });
}

/** Calls still running, by id, so a stage counts only once its command worked. Helpers' calls are in here too. */
interface Call { command: Command | null; path: string; ran: string; edits?: boolean; /** Its command changes files, such as `sed -i`. */ byCommand?: boolean; /** It can have changed files. */ acts?: boolean; /** The paths an unknown tool was given. */ paths: string[]; /** All words of a call that changes nothing by itself. */ words: string; /** The folder it surely ran in. */ cwd?: string; /** It moves the agent to a folder of its own, or back. */ moves?: 'in' | 'out'; /** Something ran before it that wasn't committed. */ after: boolean; /** When it began. */ at: number }
export type Running = Map<string, Call>;

/** Cairvio's own commit first brings main in and runs the checks, and one of those can still stop it. Behind a pipe, or in the background, it ends well all the same, so then its own words decide. */
const IN = /^(?:On local main\b|Merged "[^"]+" into |"[^"]+" was already on |(?:Pull|Merge) request: https:|Git(?:Hub|Lab) runs the checks on it; |After checks and required reviews pass, |Proof page: on the pull request|The proof page stays on this computer|No proof page for this change)/m;
const stopped = (ran: string, output: string) => FINISH.test(ran) && !IN.test(output) && (/[|;&\n]/.test(ran.replace(/"[^"]*"|'[^']*'|\d?>&\d|&&/g, '').trim()) || /\brunning in (?:the )?background\b/i.test(output));
const FINISH = /\bsession(?:\.mjs)?\b[^&|;]*?\s--finish\b/;

/** What a finished command proves. A gate piped through another command ends well even when a check failed, so its own last line decides. */
function proved(command: Command, ran: string, output: string, failed: boolean): Stage | null {
  if (command.stage === 'check') return gatePassed(output) ? 'check' : null;
  if (failed || (command.stage === 'push' && /Nothing to push|^Merge not confirmed/m.test(output))) return null;
  return command.stage === 'commit' && stopped(ran, output) ? null : command.stage;
}

/** Where a commit went. Cairvio makes one new commit of all the work, on its main, or first on a pull request that still has to be merged. */
function landedAt(command: Command, output: string): string | null {
  if (/^(?:On local main\b|Merged "[^"]+" into |"[^"]+" was already on )/m.test(output)) return 'main';
  if (command.stage !== 'commit' && command.stage !== 'push') return null;
  // one command can commit and push; a push alone says nothing about a new commit
  return [...output.matchAll(/^\[[^\]\n]*\b([0-9a-f]{7,40})\] /gm)].at(-1)?.[1] ?? (command.stage === 'commit' ? '?' : null);
}

const at = (t: Timeline, places: string[]): Timeline => (places.every((p) => t.places?.includes(p)) ? t : { ...t, places: [...new Set([...(t.places ?? []), ...places])] });

/** The step a call belongs to. What it only reads or writes beside the project says nothing about that. */
const stepOf = (t: Timeline, { command, edits, path, byCommand }: Call): Lap['at'] => (edits ? (isPointed(path) || isAside(path, t.home, t.topics) ? undefined : 'build') : command?.stage === 'commit' ? 'yes' : command?.gate ? 'checks' : command?.review ? 'review' : byCommand ? 'build' : undefined);
/** A page of text changes nothing in how the app works, and a try-out goes away again. */
const isSince = (t: Timeline, path: string) => t.stages.includes('commit') && !isText(path) && !isSpike(t.topics.at(-1));

/** What a call can change counts from its start: a program that stops halfway never says how it ended. */
function begun(t: Timeline, call: Call): Timeline {
  const step = stepOf(t, call);
  if (step) t = { ...t, at: step };
  if (call.command?.gate) t = { ...t, afar: { names: filesOf(call.ran), at: call.at, ...(/\s--only\b/.test(call.ran) ? { only: true as const } : {}) } };
  if (call.edits) return isPointed(call.path) ? t : at(settled(t), [call.path || '.']);
  const { places, went } = call.ran ? wentTo(call.ran, call.cwd ? [call.cwd] : t.went) : { places: ['.', ...(t.went ?? []), ...call.paths], went: t.went };
  // each command of Codex says where it ran
  if (!call.cwd && went !== t.went) t = { ...t, went };
  if (!call.acts) return t;
  t = { ...t, ran: true };
  return call.ran && onlySaves(call.ran) ? t : at(t, places);
}

/** Code changed, so checks that still run are about older code. */
const mended = (t: Timeline): Timeline => ({ ...t, mended: true, ...(t.afar ? { afar: { ...t.afar, stale: true as const } } : {}) });

/** Checks that passed on these files before say nothing while the last run found something and nothing was changed since. */
const unsure = (t: Timeline, output: string) => isRemembered(output) && !t.mended && lastChecks(t).some((c) => c.state === 'failed' && c.name !== UNFINISHED);

/** What a run of the checks said. */
function gated(t: Timeline, output: string, part: boolean): { t: Timeline; passed: boolean } {
  const none = unsure(t, output), passed = gatePassed(output) && !none, checks = none ? [] : checksOf(output, lastChecks(t), part);
  if (checks.length) t = { ...withChecks(t, checks), drifted: readDrift(output), fresh: passed, mended: false };
  // The last run counts: checks that passed before a new edit prove nothing about it.
  return { t: passed || t.stages.includes('commit') ? t : { ...t, stages: t.stages.filter((s) => s !== 'check') }, passed };
}
/** Checks that ran out of sight are over: from here on they count like any other run. */
export function heardAfar(t: Timeline, output: string): Timeline {
  const { afar, ...rest } = t;
  if (!afar || afar.stale) return rest;
  const now = gated({ ...rest, fails: counted(rest.fails, { command: { gate: true }, ran: '' }, output, false) }, output, !afar.only);
  const next = { ...now.t, asOf: afar.at, ...(now.t.at === 'checks' ? { at: now.passed ? undefined : 'build' as const } : {}) };
  return now.passed ? reach(next, 'check') : next;
}
/** Nothing runs anymore, and nobody could read what the checks found. */
export function lostAfar({ afar, ...t }: Timeline): Timeline { return afar && t.at === 'checks' ? { ...t, at: 'build' } : t; }

function finished(t: Timeline, call: Call, content: unknown, failed: boolean, running: Running): Timeline {
  // what the person pointed at stands beside their own words already
  const blocks = blocksOf({ content });
  // and what it saw or did in the app stands with that step, picture and all
  if (!isPointed(call.path) && !blocks.some((b) => b.type === 'text' && usedIn(String(b.text)))) t = withPictures(t, blocks, call.path);
  // how it stood before this one; a commit beside it can have ended meanwhile
  const before = { loose: Boolean(t.loose), ran: call.after && Boolean(t.ran) };
  if (call.acts) t = { ...t, ran: true };
  if (call.moves) { const to = call.moves === 'in' ? pathsIn(textOf(content)).filter((p) => /worktrees/.test(p)) : []; t = { ...t, went: call.moves === 'in' && !to.length ? [UNSURE] : to }; if (call.moves === 'in') t = at(t, t.went!); }
  if (call.ran) t = { ...t, fails: counted(t.fails, call, textOf(content), failed), ...(call.byCommand && !failed ? { edits: t.edits + 1 } : {}) };
  // what it writes beside the project changes nothing in it
  if (call.edits && !failed && !isPointed(call.path)) t = { ...(isAside(call.path, t.home, t.topics) ? t : mended(t)), edits: t.edits + 1, ...(isAside(call.path, t.home, t.topics) ? {} : { loose: true, ...(isSince(t, call.path) ? { since: true as const } : {}), fresh: false, reviewed: false }) };
  const { command } = call;
  if (t.afar && !command?.gate && call.words && looksAt(t.afar, call.words, call.ran)) { const said = outcome(textOf(content)); if (said) t = heardAfar(t, said); }
  if (!command) return t;
  if (!command.gate && changesFiles(call.ran)) t = mended(t);
  const output = textOf(content), step = stepOf(t, call), afar = command.gate && !/^(?:ok|FAIL|adv|off)\s/m.test(output) && !gatePassed(output) ? [...(t.afar?.names ?? []), ...keptBehind(output)] : [], ran = command.gate ? gated(t, output, showsPart(call.ran)) : { t, passed: gatePassed(output) && !unsure(t, output) }, { passed } = ran, stage = command.stage === 'check' && !passed ? null : proved(command, call.ran, output, failed);
  // what a check or a review found is repaired next, and so is what kept it from a commit
  t = ran.t;
  // nobody saw yet what they found
  if (command.gate) { const { afar: was, asOf: _asOf, ...rest } = t; t = afar.length ? { ...rest, afar: { at: call.at, ...was, names: [...new Set(afar)] } } : rest; }
  if (step && step === t.at && !afar.length) t = { ...t, at: (step === 'checks' ? passed : step === 'review' ? readReview(output)?.result !== 'repair' : stage === 'commit') ? undefined : 'build' };
  const heed = command.card && !failed ? readHeed(output) : null;
  // the agent reads neighbouring cards too, before or after its own
  if (heed && (!t.heed || t.heed.card === heed.card || (t.card && heed.card === t.card))) t = { ...t, heed };
  const served = failed ? null : servedAt(output);
  if (served && !t.app.url) t = { ...t, app: { ...t.app, url: served } };
  const round = command.review ? readReview(output) : null;
  if (round) t = { ...withRound(t, round), reviewed: true };
  if (!failed && command.topic && !t.topics.includes(command.topic)) t = { ...t, topics: [...t.topics, command.topic], ...(isSpike(command.topic) ? { before } : {}) };
  if (!failed && command.touches) t = { ...t, touches: [...new Set([...t.touches, ...command.touches])] };
  const landed = failed || (command.stage === 'commit' && !stage) ? null : landedAt(command, output);
  if (landed) t = { ...t, landed };
  const opened = stage !== 'commit' ? undefined : /^(?:Pull|Merge) request: (https:\/\/\S+)$/m.exec(output)?.[1];
  if (opened) t = { ...t, pull: { url: opened, turn: (t.pull?.turn ?? 0) + 1 } };
  if (landed || stage === 'commit') t = { ...t, loose: false, fresh: t.fresh || passed, ran: !onlySaves(call.ran) || [...running.values()].some((c) => c.acts && !onlySaves(c.ran)), ...(isSpike(/^\[([^\s\]]+)/m.exec(output)?.[1]) ? {} : { before: undefined }) };
  return stage ? reach(t, stage) : t;
}

export function applyLine(t: Timeline, m: Line, running: Running): Timeline {
  if (notSignedIn(m)) return t;
  const helper = m.parent_tool_use_id, runs = helper && m.type === 'assistant' ? (m.message as { model?: unknown }).model : undefined;
  if (typeof runs === 'string' && !runs.startsWith('<')) t = patch(t, helper!, (s) => (s.model === runs ? s : { ...s, model: runs }));
  for (const b of blocksOf(m.message)) {
    if (m.type === 'assistant') {
      if (b.type === 'text' && !helper && String(b.text ?? '').trim()) {
        t = said(t, String(b.text));
      } else if (b.type === 'tool_use') {
        const input = (b.input ?? {}) as Record<string, unknown>;
        const call: Call = { command: typeof input.command === 'string' ? readCommand(input.command) : null, ran: typeof input.command === 'string' ? input.command : '', path: String(input.file_path ?? input.notebook_path ?? ''), edits: EDITS.has(String(b.name)), byCommand: typeof input.command === 'string' && editsByCommand(input.command), acts: canChange(String(b.name), input), paths: EDITS.has(String(b.name)) ? [] : pathsIn(wordsIn(input)), words: EDITS.has(String(b.name)) ? '' : wordsIn(input), ...(typeof input.cwd === 'string' && input.cwd ? { cwd: input.cwd } : {}), ...(b.name === 'EnterWorktree' ? { moves: 'in' as const } : b.name === 'ExitWorktree' ? { moves: 'out' as const } : {}), after: Boolean(t.ran), at: Date.now() };
        running.set(String(b.id), call);
        t = begun(t, call);
        if (helper) t = patch(t, helper, (s) => ({ ...s, inner: (s.inner ?? 0) + 1, doing: doingNow(stepFor('', String(b.name), input)) }));
        else if (!QUESTIONS.has(String(b.name)) && !isLook(String(input.file_path ?? ''))) t = withStep(t, stepFor(String(b.id), String(b.name), input));
      }
    } else if (b.type === 'tool_result') {
      const id = String(b.tool_use_id);
      const failed = b.is_error === true;
      t = patch(t, id, (s) => ({ ...s, state: failed ? 'failed' : 'ok', output: textOf(b.content).slice(0, MAX_OUTPUT) }));
      const call = running.get(id);
      running.delete(id);
      if (!call) continue;
      const cards = t.items;
      t = finished(t, call, b.content, failed, running);
      // A check or a review that found something did its work: its card says what it found.
      if (failed && t.items !== cards && (call.command?.review || (call.command?.gate && /^FAIL\s/m.test(textOf(b.content))))) t = patch(t, id, (s) => ({ ...s, state: 'ok' }));
    } else if (b.type === 'text' && !helper) {
      // the session keeps what was asked there itself
      if (isAtBar(String(b.text ?? ''))) continue;
      const text = typed(String(b.text ?? ''));
      const back = text && tidiedIn(text), wrong = text && repairIn(text), look = text && lookedIn(text);
      if (look) t = withSeen(t, { id: look, at: 0, page: '', frames: 1, state: 'looking' });
      else if (back) t = sentBack(t, back);
      else if (wrong) t = sentBack(t, wrong, true);
      else if (text) t = { ...youSaid(t, text), ...(isPlanFirst(String(b.text)) ? { wantsPlan: true } : {}) };
    }
  }
  return t;
}

/** Steps that never got an answer, after a stop: they did not finish. */
export function cut(t: Timeline): Timeline {
  return {
    ...t,
    live: '',
    items: t.items.map((it) => (it.kind === 'work' && it.steps.some((s) => s.state === 'busy')
      ? { ...it, steps: it.steps.map((s) => (s.state === 'busy' ? { ...s, state: 'failed' as const } : s)) } : it)),
  };
}
