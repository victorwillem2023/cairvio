import { tmpdir } from 'node:os';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { isMind, MINDS, mindName, type Guest, type How, type Mind, type Voice, type Part, type Asks, type Thought, type Topic } from '../shared/storm';
import { drawingsOf } from './drawings';
import { besidePicture, LOOK } from './picture';
import { DATA, fence, words, type OneShot } from './reader';
import type { AppNow } from './storm';

/**
 * The three that brainstorm along on the wall. Each answers by itself, sketches every idea and sticks a note on somebody else's.
 * They answer in plain lines instead of in data, so a sketch can be seen while it is drawn.
 */
export interface Asked {
  mind: Voice; /** What one of the person's own agents reads about its role. */ role?: string; guests?: Guest[]; how: How; count: number;
  from: Pick<Thought, 'text' | 'more' | 'art'>[];
  /** What should be different, in the person's words. */
  words?: string;
  /** Everything on the board, with what was said about it. */
  there: Pick<Thought, 'text' | 'more' | 'kept' | 'notes' | 'by' | 'asks'>[];
  /** What the person dropped. */
  gone: string[];
  /** Missing: there is no project yet. */
  app?: AppNow;
  play: boolean;
  /** Names of ideas the person connected. */
  ties?: [string, string][];
  /** The picture shows these ideas with what the person drew on them. */
  drawn?: true;
  /** The picture it is about. */
  jpg?: Uint8Array;
  topic?: Topic;
  /** It may also ask the person one question. */
  asks?: true;
}
export interface Answer { parts: Part[]; /** The name of the idea it reacts to, and the note. */ on: string; says: string; question?: { text: string; asks: Asks } }
export type Minds = (asked: Asked, onPart: (parts: Part[]) => void, signal: AbortSignal) => Promise<Answer>;

const ROLE: Record<Mind, string> = {
  dreamer: 'You take the thought somewhere nobody expects: another world, another rule, another feeling. Be concrete and visual, never vague. One of your ideas may be absurd at first sight.',
  user: 'You are the person who will really use this. You think about your own evening, your phone, your friends, and what you would come back for tomorrow. Your ideas make it nicer, shorter or warmer to use.',
  doubter: 'You see what will be boring, unclear or too much work, and you never only complain: each idea is the way out of one weak spot. Name the weak spot first in the sentence, then the way out.',
};
/** For a game: its world, what the hands do, and the people in it. */
const PLAY: Record<Mind, string> = {
  dreamer: 'You make the world: its places, its one strange rule, what is found there and what the player wonders about for hours. Be concrete and visual. One of your ideas may be absurd at first sight.',
  user: 'You are the one who plays. You think about what the hands do, why it is still fun after five hours, how the systems of the game work on each other, and what one can lose. Never one trick on one screen.',
  doubter: 'You know the people in it: who they are, what they want or hide, how they change through what the player does, and what is hard to choose. You also see what will be boring or seen before: each idea is the way out of one weak spot.',
};
/** About how it looks and moves. */
const LOOKS: Record<Mind, string> = {
  dreamer: 'You think about letters, colour, light, space, and the picture that leads.',
  user: 'You open it every day. You think about what must be seen first, what gets annoying after a week, and what makes you trust it.',
  doubter: 'You make things move. You think about what answers to the hand, how one thing becomes another, and what people show to a friend.',
};
const LOOK_RULES = `This is about the design. Each idea is ONE thing in the look or the movement, that can go together with ideas of the others: never a whole screen, and never the app dressed up as an object. Draw it as a detail of a finished, professional product seen close by, with real content of this app in it. Leave out what everybody has seen before.`;
const ASKS: Record<How, string> = {
  wild: 'This was just thrown in. Answer it.',
  more: 'The person likes this one and wants variations of it. Keep what makes it good, so everybody still sees that it is the same idea, and change one other thing each time: how it looks, how it works, or how far it goes. Draw each anew.',
  wilder: 'The person wants this one further out. Break a rule that everything like it follows.',
  mix: 'The person laid these ideas together. Your answer needs all of them: leave one out and it falls apart.',
  change: 'The person wants something different in this idea. Give the same idea back with that change, and draw it again.',
  answer: 'The person stuck a note on this idea, and it is for you. Answer the note itself in SAY, as you would to somebody at the table. Then give one idea that does what the note asks.',
};
const SHARED = 'The person took these ideas together, because they like what they have in common. Decide for yourself what that is, and go on in that direction with something new.';
const DRAWN = 'Read picture.jpg first: it is the only file you need. It shows the idea as it hangs on the board, with what the person drew on it by hand in amber. Work out what they mean: a circle points at a part, a cross takes something out, an arrow moves it or leads somewhere, a shape is something they want there. Do that, and never copy the hand-drawn line itself. Words in it are what the person wrote on it.';
/** The drawing goes along when they go on from one idea, or they would draw something else. */
const drawing = ({ from, how }: Pick<Asked, 'from' | 'how'>) => { const art = from.length === 1 && how !== 'wild' ? from[0]!.art : ''; return art?.startsWith('<svg') && art.length < 16_000 ? fence('drawing', art) : ''; };
const said = (t: Pick<Thought, 'text' | 'more'>) => [t.text, t.more].filter(Boolean).join(': ');
const about = (app: AppNow) => [app.about, app.does.length ? `What it does now:\n${app.does.map((d) => `- ${d.name}: ${d.idea}`).join('\n')}` : '', app.cards.length ? `Planned already:\n${app.cards.map((c) => `- ${c}`).join('\n')}` : ''].filter(Boolean).join('\n\n') || 'Nothing is written about it yet.';

export const mindPrompt = ({ mind, how, count, from, words: change, there, gone, app, play, jpg, topic, asks, ties, drawn, role, guests }: Asked) => { const doing = topic ? LOOKS : play ? PLAY : ROLE, name = mindName(mind, play, topic, guests); return `You brainstorm with ${guests?.some((g) => g.on) || role ? 'a few' : 'two'} others and one person who has an idea for an app or a game. On this board you are ${isMind(mind) ? `${name.toLowerCase()}. ${doing[mind]}` : `${name}. ${role ?? ''} Come with ideas that only somebody with your eye would have, also when they are about something around the app or game instead of in it.`}${topic ? `\n${LOOK_RULES}` : ''}
This is play: nothing is built yet, so don't be careful. ${DATA}${drawn ? ` ${DRAWN}` : jpg ? ` It is about a picture the person brought along. ${LOOK}` : ' Everything you need stands here: open no files.'}
Write in the language the person uses, in plain words, without jargon. No name of a technique, no "smart", "AI" or "platform".

${from.length ? (how === 'more' && from.length > 1 ? SHARED : how === 'change' && !change ? `${ASKS.change} What should be different is what they drew.` : ASKS[how]) : 'Nothing was thrown in. Surprise the owner with things their app could be or do that they never thought of.'}

${[
  from.length ? fence('thought', from.map(said).join('\n\n')) : '',
  drawing({ from, how }),
  change ? fence(how === 'answer' ? 'note' : 'change', change) : '',
  app ? fence('app', about(app)) : '',
  fence('board', there.map((t) => `- ${said(t)}${t.kept ? ' (the person keeps this)' : t.by === 'you' ? ' (from the person)' : ''}${t.asks ? ` (a question, the person ${t.asks.given ? `answered: ${t.asks.given}` : 'has not answered'})` : ''}${(t.notes ?? []).map((n) => ` [${n.by === 'you' ? 'The person' : mindName(n.by, play, topic, guests)}: ${n.text}]`).join('')}`).join('\n') || 'Empty.'),
  ties?.length ? fence('connected', ties.map(([a, b]) => `- ${a} + ${b}`).join('\n')) : '',
  gone.length ? fence('dropped', gone.map((g) => `- ${g}`).join('\n')) : '',
].filter(Boolean).join('\n\n')}
${gone.length ? 'The person didn’t want what was dropped, so nothing like it.\n' : ''}
Answer in exactly this form, with nothing before or after it and no markdown:
ON: the exact name of one idea on the board that you react to, one of the others' if you can. Write ME when there is none.
SAY: ${how === 'answer' ? 'at most 14 words, your answer to the note of the person.' : 'at most 10 words. It is a note you stick on that idea: a doubt, a wish or a push further.'}${asks ? '\nASK: the one question to the person whose answer changes the most here, not on the board yet | a short answer | another | a third, if there is one' : ''}
Then ${count === 1 ? 'one idea' : `${count} ideas that are clearly different from each other`}, not on the board yet${app ? ' and not something the app does already' : ''}, each like this:
IDEA: a name of 2 to 6 words that makes you see it
WHAT: one sentence of at most 20 words: what somebody sees or does
Right under it, before the next idea, the drawing of this idea as a single <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">. It fills the whole frame, edge to edge, and shows the best moment of the idea: the scene of a game, or the screen of an app as somebody would see it. 15 to 40 shapes, big and recognisable, with depth. A bold palette of its own that fits this idea and differs from the other ideas: not every one dark blue. At most a few short words in it, with font-family="sans-serif". Only shapes, paths, text and gradients: no scripts, no images, no filters, no style element. It moves: two to six <animate> or <animateTransform> with repeatCount="indefinite", slow, showing what the idea does. Without them the drawing is still whole.`; };

/** A question with two or three answers to choose from. */
function questionIn(head: string): Pick<Answer, 'question'> {
  const [text = '', ...rest] = (/^[\s*]*ASK:(.*)/m.exec(head)?.[1] ?? '').split('|').map((x) => one(x, 160)), answers = [...new Set(rest.filter(Boolean).map((a) => a.slice(0, 60)))].slice(0, 3);
  return text && answers.length > 1 ? { question: { text, asks: { answers } } } : {};
}
const one = (s: string, most: number) => words(s.replace(/\*\*/g, '').replace(/\s+/g, ' '), most);
/** What came in so far, also halfway a drawing. */
export function toAnswer(text: string): Answer {
  const [head = '', ...ideas] = text.split(/^[\s*]*IDEA:/m), drawings = drawingsOf(ideas);
  return {
    on: one(/^[\s*]*ON:(.*)/m.exec(head)?.[1] ?? '', 200), says: one(/^[\s*]*SAY:(.*)/m.exec(head)?.[1] ?? '', 110), ...questionIn(head),
    parts: ideas.map((idea, i): Part => {
      const top = idea.split('<svg')[0]!, art = drawings[i];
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
  const had = new Set(asked.there.map((t) => t.text.toLowerCase()));
  /** What is on the board already isn't shown either while it comes, or it would go away again. */
  const fresh = (all: Part[]) => all.filter((p) => asked.how === 'change' || !had.has(p.text.toLowerCase())).slice(0, asked.count);
  const ask = (cwd: string, more: Pick<Options, 'tools' | 'maxTurns'> = {}) => tell(query, mindPrompt(asked), { cwd, model: asked.topic ? 'opus' : 'sonnet', effort: 'low', ...more, ...(env ? { env } : {}) }, 4, signal, (text) => {
    if (Date.now() - last < EVERY) return;
    last = Date.now();
    onPart(fresh(toAnswer(text).parts));
  });
  const answer = toAnswer(await (asked.jpg ? besidePicture(asked.jpg, (at) => ask(at, { tools: ['Read'], maxTurns: 4 })) : ask(tmpdir())));
  // an idea without a whole drawing stays, without one: the person saw it come
  const parts = fresh(answer.parts).filter((p) => p.more).map(({ art, ...p }): Part => (art?.includes('</svg>') ? { ...p, art } : p));
  if (!parts.length) throw Error('Nothing new came out of it.');
  return { ...answer, parts };
};

/** Who answers: all that think along, or for one idea the one it came from. Two that are mixed go to the third. */
export function whoFor(how: How, from: Pick<Thought, 'mind'>[], off: Mind[], guests: readonly Guest[] = []): Voice[] {
  const on: Voice[] = [...MINDS.filter((m) => !off.includes(m)), ...guests.filter((g) => g.on).map((g) => g.id)], first = from[0]?.mind;
  if (!on.length) return [];
  if (how === 'wild' || (how === 'more' && from.length > 1)) return on;
  if (how === 'mix') return [on.find((m) => !from.some((t) => t.mind === m)) ?? on[0]!];
  return [first && (isMind(first) || guests.some((g) => g.id === first && !g.away)) ? first : on[0]!];
}
