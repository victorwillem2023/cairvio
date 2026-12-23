import { lstatSync, readFileSync, rmSync } from 'node:fs';
import type { Brief } from '../shared/types';

// Three short lines at the start of something new. The agent fills them in and goes on; the person only corrects what isn't right.

/** The file an agent writes it in, in the folder of its session. */
export const BRIEF_FILE = 'brief.json';
const LARGE = 20_000, LONGEST = 200;
const line = (t: unknown) => (typeof t === 'string' ? t.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, LONGEST).trim() : '');

/** A whole brief, or null. */
export function toBrief(raw: unknown): Brief | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>, b = { for: line(r.for), good: line(r.good), not: line(r.not) };
  return b.for && b.good && b.not ? b : null;
}

/** Reads what an agent wrote and takes the file away. One that is still being written is left for the next look. */
export function takeBrief(file: string): Brief | null {
  try {
    const at = lstatSync(file, { throwIfNoEntry: false });
    if (!at?.isFile()) return null;
    const b = at.size <= LARGE ? toBrief(JSON.parse(readFileSync(file, 'utf8'))) : null;
    if (b) rmSync(file, { force: true });
    return b;
  } catch { return null; }
}

/** For an agent that starts. */
export const briefHint = (file: string): string => `When they ask for something new of some size (an app, a game, a video, a screen, a part that wasn't there), first write ${JSON.stringify(file)}: { "for": "who it is for and what it gives them", "good": "what they see when it is good", "not": "what it must not become" }. One short, plain sentence each, in their language, about this work and not in general. Fill it in from their words and the project, ask nothing for it, and go straight on: they see it by themselves and correct it when it is wrong. Skip it for a fix, a small change or a question.`;

/** Said when the person corrected it. The lines stand in a file, because an agent wrote the first ones. */
export const CORRECTED = 'I corrected the brief. Go by this one from here. When a plan still waits for my yes, change that plan and show it to me again before you build.';
const CALLED = { for: 'What it is for', good: 'What good looks like', not: 'What it must not become' } as const;
/** A new guess never goes over a line the person corrected. */
export const keptOwn = (was: Brief | undefined, found: Brief): Brief => (was?.own?.length ? { ...found, ...Object.fromEntries(was.own.map((k) => [k, was[k]])), own: was.own } : found);

/** The lines that are the person's own. The others are a guess of an agent, and never count as something they asked. */
export const ownLines = (b: Brief) => (b.own ?? []).map((k) => `${CALLED[k]}: ${b[k]}`).join('\n');
/** What changed in it, or null when nothing did. */
export function corrected(was: Brief | undefined, to: unknown): Brief | null {
  const b = toBrief(to);
  if (!b) throw Error('Each of the three needs a few words.');
  const own = (['for', 'good', 'not'] as const).filter((k) => was?.own?.includes(k) || b[k] !== was?.[k]);
  return was && b.for === was.for && b.good === was.good && b.not === was.not ? null : { ...b, own };
}
