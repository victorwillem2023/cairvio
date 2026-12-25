import { tmpdir } from 'node:os';
import type { Thought } from '../shared/storm';
import { tell } from './minds';
import { DATA, fence, words, type OneShot } from './reader';

/** Makes one small thing to try out of what the person kept. It is a sketch: one page, and none of it goes into an app. */
export interface Made { name: string; say: string; html: string }
export type Concepts = (from: { first: string; kept: Pick<Thought, 'text' | 'more'>[]; about: string }, onPart: (now: { name: string; say: string; lines: number }) => void, signal: AbortSignal) => Promise<Made>;

export const conceptPrompt = (first: string, kept: Pick<Thought, 'text' | 'more'>[], about: string) => `Make one small thing to try out of the ideas a person kept from a brainstorm about an app or a game. It has to make them feel the idea in ten seconds.
${DATA} Use the language of the person, in plain words.

${fence('began-with', first)}

${fence('kept', kept.map((k) => `- ${[k.text, k.more].filter(Boolean).join(': ')}`).join('\n'))}
${about ? `\n${fence('app', about)}\n` : ''}
Answer in exactly this form, with nothing before or after it and no markdown:
NAME: 1 to 3 words
SAY: at most 30 words: what it is, with every kept idea in it
Then one complete HTML document, from <!DOCTYPE html> to </html>, that works at 960 by 600 and scales down. A game is playable with the mouse and the arrow keys on a canvas. An app has 2 or 3 screens one can really press through, with believable content. Everything stands in this one file, in plain JavaScript: no outside files, nothing from the web, no storage, no alert. At most 160 lines. Make it look designed: colours of its own, drawn shapes, no emoji. It fills the frame, and what to do stands in it in one short line.`;

export function toMade(text: string): { name: string; say: string; html: string | null } {
  const from = text.search(/<!doctype html|<html[\s>]/i), end = text.lastIndexOf('</html>'), top = from < 0 ? text : text.slice(0, from);
  const line = (key: string, most: number) => words((new RegExp(`^[\\s*]*${key}:(.*)`, 'm').exec(top)?.[1] ?? '').replaceAll('**', ''), most);
  return { name: line('NAME', 60), say: line('SAY', 300), html: from >= 0 && end > from ? text.slice(from, end + 7) : null };
}

export const concepts = (query: OneShot, env?: Record<string, string | undefined>): Concepts => async ({ first, kept, about }, onPart, signal) => {
  let last = 0;
  const made = toMade(await tell(query, conceptPrompt(first, kept, about), { cwd: tmpdir(), model: 'sonnet', effort: 'medium', ...(env ? { env } : {}) }, 8, signal, (text) => {
    if (Date.now() - last < 500) return;
    last = Date.now();
    const { name, say } = toMade(text);
    onPart({ name, say, lines: text.split('\n').length });
  }));
  if (!made.html) throw Error('The concept came back unfinished. Try it again.');
  return { name: made.name || 'One concept', say: made.say, html: made.html };
};

/** A page made by an agent runs in a place without an address: it can reach nothing on the web, on this computer or in Cairvio. */
export const CONCEPT_RULES = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'; sandbox allow-scripts";
