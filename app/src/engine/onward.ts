import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Item, SessionInfo } from '../shared/types';
import { ownWay } from './decided';
import { CHOICES_FILE, ONWARD_FILE } from './pointed';
import type { Line } from './timeline';

/**
 * One long talk for the person, and a fresh session of the agent behind it once the old one holds too much. Claude and Codex also make
 * a talk shorter by themselves; that stays for work that fills a session without a pause.
 */

/** So much it may hold. A fresh one began at about 48,000, measured on 24 December 2026. */
const FULL = 100_000;
/** From here a fresh start pays off within a few steps, also while the agent's service still has the old talk at hand. */
const VERY_FULL = 200_000;
/** After an hour the service has let go of the talk, and going on means reading in all of it again. */
const COLD = 60 * 60_000;
const QUIET = 10 * 60_000;

/** What a session held at its last request, and when that was. */
export type Holds = NonNullable<SessionInfo['holds']>;

/** Whether the next words are better off with a fresh session. */
export function tooFull(holds: Holds | undefined, now: number): boolean {
  if (!holds) return false;
  const quiet = now - holds.at;
  return (holds.tokens >= FULL && quiet >= COLD) || (holds.tokens >= VERY_FULL && quiet >= QUIET);
}

/** How much the talk itself held when it said this; 0 when it doesn't tell. A helper has a talk of its own. */
export function heldBy(m: SDKMessage): number {
  if (m.type === 'system') return (m.subtype as string) === 'holds' && 'tokens' in m && typeof m.tokens === 'number' ? m.tokens : 0;
  if (m.type !== 'assistant' || m.parent_tool_use_id || m.error) return 0;
  const u = m.message.usage as Partial<Record<'input_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens' | 'output_tokens', number | null>> | undefined;
  return (u?.input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.output_tokens ?? 0);
}

/** `given`: the files that went along with what the person said, the oldest first; `rules`: the one that says how to work here. */
export interface Known { items: Item[]; info: SessionInfo; plan: string; topic?: string | undefined; given?: string[]; rules?: string | undefined }

/** So many characters of the person's own words go along; the rest stands in the whole talk. */
const MOST_WORDS = 30_000;
/** A pasted log is longer than all other words together, so of each message only the beginning and the end go along. */
const MOST_BEGIN = 6000;
const MOST_END = 2000;
const MOST_GIVEN = 60;
/** How the agent works beside an open app: it goes along once, with the first words. */
export const RULES_FILE = 'how-we-work.md';
/** How the app looked at each message: that moment is over, and there are two for every message. */
const NOW_FILE = /^now-\d+\.(?:json|png)$/;
const MOST_ANSWER = 4000;
const LAST = 3;
const some = <T>(title: string, all: T[] | undefined, line: (x: T) => string) => (all?.length ? `\n## ${title}\n${all.map(line).join('\n')}\n` : '');
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const end = (text: string, most: number) => (text.length > most ? `…${text.slice(-most)}` : text);

const clip = (text: string) => (text.length > MOST_BEGIN + MOST_END ? `${text.slice(0, MOST_BEGIN)}\n(… the middle stands only in the whole talk …)\n${text.slice(-MOST_END)}` : text);

/** The whole talk, to search in. */
export const wholeTalk = (items: Item[]) => items.flatMap((it) => (it.kind === 'you' ? [`## The person\n${it.text}`] : it.kind === 'say' ? [`## You\n${it.text}`] : it.kind === 'plan' ? [`## You, the plan\n${it.text}`] : [])).join('\n\n');

/** What a fresh session has to know, out of what Cairvio keeps already: no model is asked for it. `talk`: the file with the whole talk. */
export function notesFor({ items, info, plan, topic, given, rules }: Known, talk: string): string {
  const said: { text: string; after: string; answer: string }[] = [];
  let before = '';
  for (const it of items) {
    if (it.kind === 'you') { said.push({ text: clip(it.text), after: before, answer: '' }); before = ''; }
    if (it.kind === 'say' || it.kind === 'plan') { before = it.text; const now = said.at(-1); if (now) now.answer = it.text; }
  }
  let left = MOST_WORDS;
  const from = said.findLastIndex((s) => (left -= s.text.length) < 0) + 1;
  // short words, like "yes" or "the second", say nothing without what they answered
  const words = said.slice(from).map((s, i) => `${from + i + 1}. ${s.text.length < 80 && s.after ? `(after you said: “${end(oneLine(s.after), 240)}”) ` : ''}${s.text}`);
  const files = [...new Set((info.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files.map((f) => f.path))))];
  return `# Where this work stands
You worked on this already and go on with it. To the person it is one talk: don’t greet them, don’t sum this up and don’t mention it.
A yes in here was for that moment. A commit, a push or anything else that needs a yes needs a new one.
${rules ? `How you work here stands in this file, and it still counts. Read it before you do anything:\n- ${rules}\n` : ''}
## Everything the person said, word for word
A later one counts over an earlier one.${from ? ` The first ${from} stand only in the whole talk.` : ''}
${words.join('\n')}
${some('Files that went along with those words, the oldest first. Read the ones you need', given, (f) => `- ${f}`)}${some('What they chose', info.picked, (p) => `- ${oneLine(p.asked)} → ${oneLine(p.said)}`)}${plan ? `\n## The plan\n${plan}\n` : ''}${some('What they changed in it', info.swaps, (s) => `- ${oneLine(s.point)} → ${oneLine(s.to)}`)}${some('Small choices of yours that they want differently', ownWay(info.decided), (s) => `- ${oneLine(s.point)} → ${oneLine(s.to)}`)}${some('What it promises them', info.promises?.list, (p) => `- ${oneLine(p.say)}`)}
## The work
Session folder: ${topic ?? 'none yet'}. Reached: ${info.stages.join(', ') || 'nothing yet'}.
${files.length ? `Changed files:\n${files.map((f) => `- ${f}`).join('\n')}` : 'No changed files known.'}

## Your last answers
${said.slice(-LAST).filter((s) => s.answer).map((s) => `The person: ${s.text}\nYou: ${end(s.answer, MOST_ANSWER)}`).join('\n\n')}

## The whole talk
${talk}
Look there when you miss something, before you ask the person.
`;
}

/**
 * The agent throws a talk of its own away after some weeks (Claude Code after 30 days), also when the work still goes on in a later
 * one. So Cairvio keeps each part that is over. `nth`: which part of the talk it is.
 */
export function keepPart(folder: string, nth: number, lines: Promise<Line[]>) {
  void lines.then((all) => { if (!all.length) return; mkdirSync(folder, { recursive: true }); writeFileSync(partFile(folder, nth), JSON.stringify(all)); }).catch((e: unknown) => console.error('Cairvio could not keep a part of a talk:', e instanceof Error ? e.message : e));
}
export function keptPart(folder: string, nth: number): Line[] {
  try { return JSON.parse(readFileSync(partFile(folder, nth), 'utf8')) as Line[]; } catch { return []; }
}
const partFile = (folder: string, nth: number) => join(folder, `part-${nth}.json`);

/** What the person pointed at, added, drew or chose stands in the session's folder, and their words in the talk leave it out. */
function givenIn(folder: string): Pick<Known, 'given' | 'rules'> {
  const all = readdirSync(folder), rules = all.includes(RULES_FILE) ? join(folder, RULES_FILE) : undefined;
  const files = all.filter((f) => f !== RULES_FILE && !ONWARD_FILE.test(f) && !NOW_FILE.test(f)).map((f) => ({ f, at: statSync(join(folder, f)).mtimeMs })).sort((a, b) => a.at - b.at);
  // what the person chose always goes along, however much came after it
  return { rules, given: files.filter((x, i) => i >= files.length - MOST_GIVEN || CHOICES_FILE.test(x.f)).map((x) => join(folder, x.f)) };
}

/** Writes both files, and gives back the one to read; null when that didn't work, like on a full disk. Then the old session goes on. */
export function writeNotes(folder: string, known: Known, at: number): string | null {
  const file = join(folder, `onward-${at}.md`), talk = join(folder, `talk-${at}.md`);
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(talk, wholeTalk(known.items));
    writeFileSync(file, notesFor({ ...known, ...givenIn(folder) }, talk));
    return file;
  } catch (e) {
    console.error('Cairvio could not write the notes for a fresh session:', e instanceof Error ? e.message : e);
    return null;
  }
}
