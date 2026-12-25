import { saidInPrompt } from '../../../payload/workflow/scripts/owner-words.mjs';
import type { Choice, Question } from '../shared/types';

export interface ActionTools {
  /** These two show what gets looser first. False when the person didn't want it after all. */
  approveArch?: (project: string, proposal: number) => Promise<boolean>;
  acceptLoosened?: (project: string, topic?: string) => Promise<boolean>;
  startCard?: (project: string, card: number) => Promise<void>;
}

/** Tells every agent how it puts buttons under its words, instead of asking the person to open a terminal. */
export const ACTIONS_HINT = [
  'This window shows buttons above the chat box. When you end a turn waiting for the person’s choice, close with a fenced block like this one, under your normal words. Never ask them to open a terminal for what a button does:',
  '```cairvio-actions',
  '{"title":"Short question","actions":[{"kind":"reply","label":"Option A","main":true}]}',
  '```',
  'At most 5 actions: `{"kind":"reply","label":"2 to 5 words"}` answers with its label (`"text"`: a longer answer that says the same), `{"kind":"ship"}` commits and pushes, `{"kind":"start-card","card":1}` starts that card beside this session, `{"kind":"owner","action":"arch-approve","proposal":1}` approves a proposal for the map, `{"kind":"owner","action":"ok-loosened"}` accepts looser rules.',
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

/** The words of an answer that the stop points take for a yes. */
const yesIn = (text: string) => { const said = saidInPrompt(text); return (['commit', 'push', 'merge'] as const).filter((w) => said[w]); };
/** A press counts as the person's own words, so what it says is never more than what its button says. */
const saysIt = (label: string, text: string) => { const shown = yesIn(label); return yesIn(text).every((w) => shown.includes(w)) ? text : label; };
/** Whether a button of the agent's own says yes to a commit, a push or a merge. */
export const isYes = (key: string) => key === 'commit-push' || (key.startsWith('reply:') && yesIn(key.slice(6)).length > 0);

const NAMES_IT = /\b(?:commit|push|merge|save|done|finish(?:ed)?|main|pull request|pr)\b/i;
/** A bare "Yes" also lets the agent commit. Under a question about something else it is said with that question, and then it doesn't. */
const about = (title: string, c: Choice): Choice => (c.key.startsWith('reply:') && isYes(c.key) && !NAMES_IT.test(c.key.slice(6)) && !NAMES_IT.test(title) ? { ...c, key: `reply:My answer to “${title}”: ${c.key.slice(6)}` } : c);

/** What a button of Cairvio's own does stands on it in Cairvio's words, never in the agent's. */
function toChoice(raw: unknown): Choice | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const main = a.main === true ? { main: true } : {};
  if (a.kind === 'reply') {
    const label = cleanStr(a.label, 80), hint = cleanStr(a.hint, 80);
    return label ? { key: `reply:${saysIt(label, cleanStr(a.text, 500) ?? label)}`, label, ...(hint ? { hint } : {}), ...main } : null;
  }
  if (a.kind === 'ship') return { key: 'commit-push', label: 'Commit and push', ...main };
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
export function actionsFrom(text: string, id: string): Question | null {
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
  const title = cleanStr(obj.title, 180) ?? 'What would you like to do?';
  return { kind: 'reply', id, title, choices: choices.map((c) => about(title, c)) };
}

/** Executes a clicked reply-question button key, dispatching typed actions safely inside Cairvio. */
export async function runReplyAction(
  k: string,
  ctx: { project: string; topic?: string; tools: ActionTools; say: (text: string) => void },
): Promise<void> {
  if (k.startsWith('reply:')) { ctx.say(k.slice(6)); return; }
  if (k.startsWith('arch-approve:')) {
    const n = Number(k.slice(13));
    if (await ctx.tools.approveArch?.(ctx.project, n)) ctx.say(`I approved Proposal ${n}. Please continue.`);
    return;
  }
  if (k === 'ok-loosened') {
    if (await ctx.tools.acceptLoosened?.(ctx.project, ctx.topic)) ctx.say('I accepted the looser rules. Please continue.');
    return;
  }
  // two sentences, because the stop points hear a push only where it is said by itself
  if (k === 'commit-push') { ctx.say('Commit the work. Push it to GitHub now.'); return; }
  if (k.startsWith('start-card:')) {
    await ctx.tools.startCard?.(ctx.project, Number(k.slice(11)));
    return;
  }
  ctx.say(k);
}
