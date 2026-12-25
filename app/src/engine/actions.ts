import type { Choice, Question } from '../shared/types';

export interface ActionTools {
  approveArch?: (project: string, proposal: number) => unknown;
  acceptLoosened?: (project: string, topic?: string) => Promise<unknown>;
  usesPr?: (project: string) => boolean;
  startCard?: (project: string, card: number) => Promise<void>;
}

/**
 * Tells every agent (Claude, Codex, Antigravity) how to declare dynamic UI buttons at the end of a turn
 * instead of asking the person to open a terminal or type keywords.
 */
export const ACTIONS_HINT = [
  'This window renders clickable buttons above the chat box from a fenced `cairvio-actions` JSON block at the very end of your message. Never ask the person to open a terminal, run a `cairvio` command, or type a reply word when buttons can do it.',
  'Whenever you end a turn waiting for the person’s choice, confirmation, or next step, append a fenced block like:',
  '```cairvio-actions',
  '{"title":"Short question","actions":[{"kind":"reply","label":"Option A","text":"Option A","main":true}]}',
  '```',
  'Allowed action kinds (max 5 actions, short 2–5 word labels, optional `hint` and `main: true`):',
  '- `{"kind":"reply","label":"...","text":"..."}` — sends `text` as the person’s reply here.',
  '- `{"kind":"ship"}` — commits and pushes (or opens a PR when the project uses PRs).',
  '- `{"kind":"start-card","card":1,"label":"Start card #1"}` — starts card #N in a separate session in the sidebar.',
  '- `{"kind":"owner","action":"arch-approve","proposal":1}` — runs owner approval for Proposal N inside Cairvio.',
  '- `{"kind":"owner","action":"ok-loosened"}` — accepts loosened code rules inside Cairvio.',
  'Write normal plain prose above the block; the block itself is hidden and shown as buttons.',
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

function toChoice(raw: unknown): Choice | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const hint = cleanStr(a.hint, 80), main = a.main === true ? true : undefined;
  const tail = { ...(hint ? { hint } : {}), ...(main ? { main } : {}) };
  if (a.kind === 'reply') {
    const label = cleanStr(a.label, 80);
    if (!label) return null;
    const text = cleanStr(a.text, 500) ?? label;
    return { key: `reply:${text}`, label, ...tail };
  }
  if (a.kind === 'ship') return { key: 'commit-push', label: 'Commit and push', ...tail };
  if (a.kind === 'start-card') {
    const card = posInt(a.card);
    if (!card) return null;
    return { key: `start-card:${card}`, label: cleanStr(a.label, 80) ?? `Start card #${card}`, hint: hint ?? 'Separate session', ...(main ? { main } : {}) };
  }
  if (a.kind === 'owner' && a.action === 'arch-approve') {
    const n = posInt(a.proposal);
    if (!n) return null;
    return { key: `arch-approve:${n}`, label: cleanStr(a.label, 80) ?? `Approve Proposal ${n}`, ...tail };
  }
  if (a.kind === 'owner' && a.action === 'ok-loosened') {
    return { key: 'ok-loosened', label: cleanStr(a.label, 80) ?? 'Accept looser rules', ...tail };
  }
  return null;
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
    if (choices.length >= 6) break;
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
    ctx.tools.approveArch?.(ctx.project, n);
    ctx.say(`I approved Proposal ${n}. Please continue.`);
    return;
  }
  if (k === 'ok-loosened') {
    await ctx.tools.acceptLoosened?.(ctx.project, ctx.topic);
    ctx.say('I accepted the looser rules. Please continue.');
    return;
  }
  if (k === 'commit-push') {
    ctx.say(ctx.tools.usesPr?.(ctx.project) ? 'Commit the work and open a pull request.' : 'Commit the work and push it to GitHub.');
    return;
  }
  if (k.startsWith('start-card:')) {
    void ctx.tools.startCard?.(ctx.project, Number(k.slice(11)));
    return;
  }
  ctx.say(k);
}
