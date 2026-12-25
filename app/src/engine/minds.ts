import { tmpdir } from 'node:os';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { MINDS, mindName, type How, type Mind, type Part, type Thought } from '../shared/storm';
import { besidePicture, LOOK } from './picture';
import { DATA, fence, words, type OneShot } from './reader';
import type { AppNow } from './storm';

/**
 * The three that brainstorm along on the wall. Each answers by itself, sketches every idea and sticks a note on somebody else's.
 * They answer in plain lines instead of in data, so a sketch can be seen while it is drawn.
 */
export interface Asked {
  mind: Mind; how: How; count: number;
  from: Pick<Thought, 'text' | 'more'>[];
  /** What should be different, in the person's words. */
  words?: string;
  /** Everything on the board, with what was said about it. */
  there: Pick<Thought, 'text' | 'more' | 'kept' | 'notes' | 'by'>[];
  /** What the person dropped. */
  gone: string[];
  /** Missing: there is no project yet. */
  app?: AppNow;
  play: boolean;
  /** The picture it is about. */
  jpg?: Uint8Array;
}
export interface Answer { parts: Part[]; /** The name of the idea it reacts to, and the note. */ on: string; says: string }
export type Minds = (asked: Asked, onPart: (parts: Part[]) => void, signal: AbortSignal) => Promise<Answer>;

const ROLE: Record<Mind, string> = {
  dreamer: 'You take the thought somewhere nobody expects: another world, another rule, another feeling. Be concrete and visual, never vague. One of your ideas may be absurd at first sight.',
  user: 'You are the person who will really use this. You think about your own evening, your phone, your friends, and what you would come back for tomorrow. Your ideas make it nicer, shorter or warmer to use.',
  doubter: 'You see what will be boring, unclear or too much work, and you never only complain: each idea is the way out of one weak spot. Name the weak spot first in the sentence, then the way out.',
};
const ASKS: Record<How, string> = {
  wild: 'This was just thrown in. Answer it.',
  more: 'The person likes this one. Stay close to what makes it good, and change one thing about it each time.',
  wilder: 'The person wants this one further out. Break a rule that everything like it follows.',
  mix: 'The person laid two ideas on each other. Your answer needs both: leave one out and it falls apart.',
  change: 'The person wants something different in this idea. Give the same idea back with that change, and draw it again.',
};
const said = (t: Pick<Thought, 'text' | 'more'>) => [t.text, t.more].filter(Boolean).join(': ');
const about = (app: AppNow) => [app.about, app.does.length ? `What it does now:\n${app.does.map((d) => `- ${d.name}: ${d.idea}`).join('\n')}` : '', app.cards.length ? `Planned already:\n${app.cards.map((c) => `- ${c}`).join('\n')}` : ''].filter(Boolean).join('\n\n') || 'Nothing is written about it yet.';

export const mindPrompt = ({ mind, how, count, from, words: change, there, gone, app, play, jpg }: Asked) => `You brainstorm with two others and one person who has an idea for an app or a game. On this board you are ${mindName(mind, play).toLowerCase()}. ${ROLE[mind]}
This is play: nothing is built yet, so don't be careful. ${DATA}${jpg ? ` It is about a picture the person brought along. ${LOOK}` : ' Everything you need stands here: open no files.'}
Write in the language the person uses, in plain words, without jargon. No name of a technique, no "smart", "AI" or "platform".

${from.length ? ASKS[how] : 'Nothing was thrown in. Surprise the owner with things their app could be or do that they never thought of.'}

${[
  from.length ? fence('thought', from.map(said).join('\n\n')) : '',
  change ? fence('change', change) : '',
  app ? fence('app', about(app)) : '',
  fence('board', there.map((t) => `- ${said(t)}${t.kept ? ' (the person keeps this)' : t.by === 'you' ? ' (from the person)' : ''}${(t.notes ?? []).map((n) => ` [${mindName(n.by, play)}: ${n.text}]`).join('')}`).join('\n') || 'Empty.'),
  gone.length ? fence('dropped', gone.map((g) => `- ${g}`).join('\n')) : '',
].filter(Boolean).join('\n\n')}
${gone.length ? 'The person didn’t want what was dropped, so nothing like it.\n' : ''}
Answer in exactly this form, with nothing before or after it and no markdown:
ON: the exact name of one idea on the board that you react to, one of the others' if you can. Write ME when there is none.
SAY: at most 10 words. It is a note you stick on that idea: a doubt, a wish or a push further.
Then ${count === 1 ? 'one idea' : `${count} ideas that are clearly different from each other`}, not on the board yet${app ? ' and not something the app does already' : ''}, each like this:
IDEA: a name of 2 to 6 words that makes you see it
WHAT: one sentence of at most 20 words: what somebody sees or does
Then one drawing as a single <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">. It fills the whole frame, edge to edge, and shows the best moment of the idea: the scene of a game, or the screen of an app as somebody would see it. 15 to 40 shapes, big and recognisable, with depth. A bold palette of its own that fits this idea and differs from the other ideas: not every one dark blue. At most a few short words in it, with font-family="sans-serif". Only shapes, paths, text and gradients: no scripts, no images, no filters, no style element.`;

const one = (s: string, most: number) => words(s.replace(/\*\*/g, '').replace(/\s+/g, ' '), most);
/** A sketch is only ever shown as a picture, where nothing runs. It is also written in the project, so what could run is left out of it. */
export const onlyShapes = (svg: string) => svg.replace(/<(script|foreignObject|style|iframe)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '').replace(/<(?:image|script|iframe)\b[^>]*>/gi, '').replace(/\s(?:on\w+|(?:xlink:)?href)\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '');
/** What came in so far, also halfway a drawing. */
export function toAnswer(text: string): Answer {
  const [head = '', ...ideas] = text.split(/^[\s*]*IDEA:/m);
  return {
    on: one(/^[\s*]*ON:(.*)/m.exec(head)?.[1] ?? '', 200), says: one(/^[\s*]*SAY:(.*)/m.exec(head)?.[1] ?? '', 110),
    parts: ideas.map((idea): Part => {
      const from = idea.indexOf('<svg'), top = from < 0 ? idea : idea.slice(0, from), rest = from < 0 ? '' : idea.slice(from), end = rest.indexOf('</svg>');
      // up to its last whole shape
      const art = onlyShapes(end < 0 ? rest.slice(0, rest.lastIndexOf('>') + 1) : rest.slice(0, end + 6));
      return { text: one(top.split('\n')[0]!, 90), more: one(/^[\s*]*WHAT:(.*)/m.exec(top)?.[1] ?? '', 240), ...(art ? { art } : {}) };
    }).filter((p) => p.text),
  };
}

/** One question, with the answer as it is written. */
export async function tell(query: OneShot, prompt: string, how: Pick<Options, 'cwd' | 'tools' | 'env' | 'maxTurns' | 'model' | 'effort'>, minutes: number, signal: AbortSignal, onText: (text: string) => void): Promise<string> {
  const abortController = new AbortController(), stop = () => abortController.abort();
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop);
  const late = setTimeout(stop, minutes * 60_000);
  let text = '';
  try {
    for await (const m of query({ prompt, options: { tools: [], maxTurns: 1, ...how, abortController, includePartialMessages: true, permissionMode: 'dontAsk', settingSources: [], strictMcpConfig: true, persistSession: false } })) {
      if (m.type === 'stream_event') {
        if (m.event.type === 'message_start') text = '';
        else if (m.event.type === 'content_block_delta' && m.event.delta.type === 'text_delta') { text += m.event.delta.text; onText(text); }
      } else if (m.type === 'result') {
        if (m.subtype !== 'success' || m.is_error) break;
        return m.result || text;
      }
    }
    throw Error('Claude gave no answer.');
  } finally { clearTimeout(late); signal.removeEventListener('abort', stop); }
}

/** So often a sketch that is being drawn is shown again. */
const EVERY = 350;
export const minds = (query: OneShot, env?: Record<string, string | undefined>): Minds => async (asked, onPart, signal) => {
  let last = 0;
  const ask = (cwd: string, more: Pick<Options, 'tools' | 'maxTurns'> = {}) => tell(query, mindPrompt(asked), { cwd, model: 'sonnet', effort: 'low', ...more, ...(env ? { env } : {}) }, 4, signal, (text) => {
    if (Date.now() - last < EVERY) return;
    last = Date.now();
    onPart(toAnswer(text).parts.slice(0, asked.count));
  });
  const answer = toAnswer(await (asked.jpg ? besidePicture(asked.jpg, (at) => ask(at, { tools: ['Read'], maxTurns: 4 })) : ask(tmpdir())));
  const had = new Set(asked.there.map((t) => t.text.toLowerCase()));
  const parts = answer.parts.filter((p) => p.art?.includes('</svg>') && p.more && (asked.how === 'change' || !had.has(p.text.toLowerCase()))).slice(0, asked.count);
  if (!parts.length) throw Error('Nothing new came out of it.');
  return { ...answer, parts };
};

/** Who answers: all that think along, or for one idea the one it came from. Two that are mixed go to the third. */
export function whoFor(how: How, from: Pick<Thought, 'mind'>[], off: Mind[]): Mind[] {
  const on = MINDS.filter((m) => !off.includes(m));
  if (!on.length) return [];
  if (how === 'wild') return on;
  if (how === 'mix') return [on.find((m) => !from.some((t) => t.mind === m)) ?? on[0]!];
  return [from[0]?.mind ?? on[0]!];
}
