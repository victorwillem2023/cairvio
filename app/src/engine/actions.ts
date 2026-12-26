import { saidInPrompt } from '../../../payload/workflow/scripts/owner-words.mjs';
import type { Choice, Question } from '../shared/types';

export interface ActionTools {
  /** These two show first what the person says yes to. False when they didn't after all, `none` when there was nothing to accept anymore. */
  approveArch?: (project: string, proposal: number, topic?: string) => Promise<boolean>;
  acceptLoosened?: (project: string, topic?: string) => Promise<boolean | 'none'>;
  startCard?: (project: string, card: number) => Promise<void>;
}

/** Tells every agent how it puts buttons under its words, instead of asking the person to open a terminal. */
export const ACTIONS_HINT = [
  'This window shows buttons above the chat box. When you end a turn waiting for the person’s choice, close with a fenced block like this one, under your normal words. A yes to a plan or a commit you ask in those words, as your skill says. Never ask them to open a terminal for what a button does:',
  '```cairvio-actions',
  '{"title":"Short question","actions":[{"kind":"reply","label":"Option A","main":true}]}',
  '```',
  'At most 5 actions: `{"kind":"reply","label":"2 to 5 words"}` answers with its label, `{"kind":"ship"}` commits and pushes, `{"kind":"start-card","card":1}` starts that card beside this session, `{"kind":"owner","action":"arch-approve","proposal":1}` approves a proposal for the map, `{"kind":"owner","action":"ok-loosened"}` accepts looser rules.',
].join('\n');

const CLOSED = /\n*```cairvio-actions\s*\n([\s\S]*?)```\s*/gi;
const TRAILING = /\n*```cairvio-actions\b[\s\S]*$/i;

/** Removes complete (and while streaming, trailing incomplete) `cairvio-actions` blocks from displayed text. */
export function stripActions(text: string): string {
  return text.replace(CLOSED, '\n').replace(TRAILING, '').trimEnd();
}

const cleanStr = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return s || undefined;
};
const posInt = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

/** Whether the stop points take these words for a yes to a commit, a push or a merge. */
const isYesTo = (text: string) => { const said = saidInPrompt(text); return Boolean(said.commit || said.push || said.merge); };
/** The button that commits and pushes counts as the "done" under finished work. */
export const givesOver = (key: string) => key === 'done' || key === 'commit-push';
/** What stays away while the person hasn't seen the work yet. */
export const isYes = (key: string) => givesOver(key) || ['push', 'yes', 'ok-loosened'].includes(key) || /\[cairvio-save:/i.test(key) || (key.startsWith('reply:') && isYesTo(key.slice(6)));

/** An answer that sounds like a yes ("Merge them", about two lists) goes between quotes with its question, so it is no yes to a commit. Null when it still would be one. */
function saidWith(title: string, c: Choice): Choice | null {
  if (/\[cairvio-save:/i.test(c.key) || /\[cairvio-save:/i.test(c.label)) return null;
  if (!c.key.startsWith('reply:') || !isYes(c.key)) return c;
  const plain = (t: string) => t.replace(/["“”„«»]/g, '');
  const key = `reply:My answer to “${plain(title)}”: “${plain(c.key.slice(6))}”`;
  return isYes(key) ? null : { ...c, key };
}
/** The agent's own button for the yes that Cairvio's "Yes, go ahead" gives already. */
const SAME_YES = /^(?:yes|go|go ahead|ok(?:ay)?|do it|build it|start(?: building)?|yes,? (?:please|go ahead|do it|go on|(?:build|start) (?:it|this|the plan)))[.!]?$/i;
/** A yes that also says which way. */
const YES_AND = /^yes[,:]? \S/i;
/**
 * The agent's buttons under a question. A yes to a plan, a commit or a push only ever comes from Cairvio's own buttons, which it reads out
 * of the question itself: `own`. Then the agent's buttons for the same go, and the others stand beside them.
 */
export function besides(own: Choice[], q: Extract<Question, { kind: 'reply' }>): Choice[] {
  // “Yes, in my browser” beside “Yes, in a file”: a bare yes would leave open which of them it means
  const yes = own.some((c) => c.key === 'yes'), ways = q.choices.filter((c) => YES_AND.test(c.label) && !SAME_YES.test(c.label) && !isYes(c.key));
  const mine = yes && ways.length > 1 ? own.filter((c) => c.key !== 'yes') : own;
  const rest = q.choices.flatMap((c) => ((own.length && isYes(c.key) && c.key !== 'ok-loosened') || (yes && SAME_YES.test(c.label)) ? [] : saidWith(q.title, c) ?? []));
  return [...mine, ...(mine.length ? rest.map(({ main: _main, ...c }) => c) : rest)];
}

/** What a button of Cairvio's own does stands on it in Cairvio's words, never in the agent's. A press on an answer says what stands on it, and nothing else. */
function toChoice(raw: unknown): Choice | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const main = a.main === true ? { main: true } : {};
  if (a.kind === 'reply') {
    const label = cleanStr(a.label, 80), hint = cleanStr(a.hint, 80);
    return label ? { key: `reply:${label}`, label, ...(hint ? { hint } : {}), ...main } : null;
  }
  if (a.kind === 'ship') return { key: 'commit-push', label: 'Save it and push', ...main };
  if (a.kind === 'start-card') {
    const card = posInt(a.card);
    return card ? { key: `start-card:${card}`, label: `Start card #${card}`, hint: 'Separate session', ...main } : null;
  }
  if (a.kind === 'owner' && a.action === 'arch-approve') {
    const n = posInt(a.proposal);
    return n ? { key: `arch-approve:${n}`, label: `Approve Proposal ${n}`, ...main } : null;
  }
  return a.kind === 'owner' && a.action === 'ok-loosened' ? { key: 'ok-loosened', label: 'Accept looser rules', ...main } : null;
}

/** Parses the last fenced `cairvio-actions` block in an agent message into a Question, or null when none is present/valid. */
export function actionsFrom(text: string, id: string): Extract<Question, { kind: 'reply' }> | null {
  const matches = [...text.matchAll(CLOSED)];
  const body = matches.at(-1)?.[1];
  if (!body) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return null; }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as { title?: unknown; actions?: unknown };
  if (!Array.isArray(obj.actions)) return null;
  const seen = new Set<string>(), choices: Choice[] = [];
  for (const item of obj.actions) {
    const c = toChoice(item);
    if (!c || seen.has(c.key)) continue;
    seen.add(c.key);
    choices.push(c);
    if (choices.length >= 5) break;
  }
  if (!choices.length) return null;
  return { kind: 'reply', id, title: cleanStr(obj.title, 180) ?? 'What would you like to do?', choices };
}

/** Executes a clicked reply-question button key, dispatching typed actions safely inside Cairvio. */
export async function runReplyAction(
  k: string,
  ctx: { project: string; topic?: string; tools: ActionTools; say: (text: string) => void },
): Promise<void> {
  if (k.startsWith('reply:')) { ctx.say(k.slice(6)); return; }
  if (k.startsWith('arch-approve:')) {
    const n = Number(k.slice(13));
    if (await ctx.tools.approveArch?.(ctx.project, n, ctx.topic)) ctx.say(`I approved Proposal ${n}. Please continue.`);
    return;
  }
  if (k === 'ok-loosened') {
    const yes = await ctx.tools.acceptLoosened?.(ctx.project, ctx.topic);
    if (yes) ctx.say(yes === 'none' ? 'No rule waits for my answer anymore. Please continue.' : 'I accepted the looser rules. Please continue.');
    return;
  }
  // two sentences, because the stop points hear a push only where it is said by itself
  if (k === 'commit-push') { ctx.say('Done, save it. Push it now.'); return; }
  if (k.startsWith('start-card:')) {
    await ctx.tools.startCard?.(ctx.project, Number(k.slice(11)));
    return;
  }
  ctx.say(k);
}
