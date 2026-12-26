import type { Heard, OwnAsk } from '../shared/types';
import { isGameIdea, QUESTIONS } from '../shared/starting';
import { engineOf, namedIn } from '../shared/ways';
import { DATA, fence, list, words } from './reader';
import type { Job, Small } from './small';

// What somebody wants to make can be said in any words and in any language, so no list of words can tell what it is. A small AI reads
// it once, and only what a script can hold against the idea itself counts.

const text = { type: 'string' } as const;
const FIXED = QUESTIONS.flatMap((q) => (q.id === 'first' ? [] : [{ id: q.id, ask: q.ask, choices: q.choices }]));
const IDS = FIXED.map((q) => q.id), KEYS = FIXED.flatMap((q) => q.choices.map(([k]) => k));
const some = (properties: Record<string, unknown>) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } });
const READ = {
  kind: { type: 'string', enum: ['game', 'app', 'unsure'] }, mixed: { type: 'boolean' }, says: text, engine: text, engineSaid: text, nothingSaid: text,
  told: some({ about: { type: 'string', enum: IDS }, answer: { type: 'string', enum: KEYS }, said: text }),
  skip: { type: 'array', items: { type: 'string', enum: IDS } },
  asks: some({ ask: text, why: text, choices: { type: 'array', items: text } }),
};
/** The person answers at most so many questions, the last one about what to try first included. */
export const MOST_ASKED = 4;
const MOST_OWN = 3;

export const ideaPrompt = (idea: string) => `Someone wants to make something new and wrote down their idea. Say what it is, so they get fitting questions. Nothing is built yet.
${DATA} The idea can be in any language, short, vague or misspelled.

${fence('idea', idea)}

Give exactly one point.
- "kind": "game" when what they make is itself played as a game, whatever they call it: also a metroidvania, an RPG, a farming sim, a deckbuilder, a visual novel, or a game with a shop, an app or a tracker inside it. "app" for everything else: an app, a site, a tool, also when it is about games or helps someone who makes, buys or plays them. "unsure" only when it could really be either, or when it is too vague to tell.
- "mixed": true only when it is an app with parts of a game in it, such as points, levels or a creature that grows.
- "says": what they make, in at most 10 plain words in their language, starting with a capital. Add nothing they didn't say.
- "engine": the program or engine they want to make it in, by its usual name, like "Godot" or "GameMaker". "engineSaid": the exact words of the idea that name it. Both empty when they name none, or when the idea is only about that program.
- "nothingSaid": the exact words that say that it keeps or saves nothing at all. Empty when they don't say so.
- "told": which of these questions the idea answers already, with "said" the exact words that answer it. Only when those words leave no doubt; else leave it out.
${FIXED.map((q) => `  - "${q.id}": ${q.ask} ${q.choices.map(([k, l]) => `"${k}" (${l})`).join(', ')}`).join('\n')}
- "skip": which of those questions make no sense for this idea. For a game that is played alone, "who" makes no sense. For an app, never "who".
- "asks": up to three questions that belong to this very idea, and whose answer changes what gets made first. Ask what a good colleague would want to know, never what the idea says already, never one of the questions above, and nothing about technology. No question is better than one that would fit any idea. "ask" is one short question in their language, "why" one short sentence on what it decides, "choices" two to four short answers that differ clearly.`;

const plain = (t: string) => t.toLowerCase().replace(/[’‘`]/g, '\'').replace(/\s+/g, ' ').trim();
/** Whether these words really stand in the idea. What the AI only thinks it read doesn't count. */
const stands = (idea: string, said: unknown) => { const t = plain(words(said, 200)); return t.length > 1 && plain(idea).includes(t); };
const line = (v: unknown, most: number) => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, most);
const objects = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null) : []);

function asksOf(v: unknown, most: number): OwnAsk[] {
  const seen = new Set(QUESTIONS.map((q) => plain(q.ask)));
  return objects(v).flatMap((r) => {
    const ask = line(r.ask, 121), choices = [...new Set((Array.isArray(r.choices) ? r.choices : []).map((c) => line(c, 61)).filter(Boolean))];
    // one that is cut off or has nothing to choose from can't be answered
    if (!ask || ask.length > 120 || seen.has(plain(ask)) || choices.length < 2 || choices.length > 4 || choices.some((c) => c.length > 60)) return [];
    seen.add(plain(ask));
    return [{ ask, why: line(r.why, 160), choices }];
  }).slice(0, Math.max(0, most)).map((a, i) => ({ id: `own:${i + 1}`, ...a }));
}

/** What counts of an answer. */
export function toHeard([r]: Record<string, unknown>[], idea: string): Heard | null {
  const kind = r?.kind;
  if (!r || (kind !== 'game' && kind !== 'app' && kind !== 'unsure')) return null;
  const engine = line(r.engine, 40), named = stands(idea, r.engineSaid) && plain(String(r.engineSaid)).split(/[^\p{L}\p{N}]+/u).some((w) => w[0] === plain(engine)[0]);
  // a game that plainly names one is made in it, also when the AI passed that over
  const madeIn = engine && named ? engine : kind === 'game' ? engineOf({ words: idea })?.name : undefined, told: Heard['told'] = {};
  for (const t of objects(r.told)) { const q = FIXED.find((x) => x.id === t.about), key = q?.choices.find(([k]) => k === t.answer)?.[0]; if (q && key && told[q.id] === undefined && stands(idea, t.said)) told[q.id] = key; }
  // where things are kept hangs on who uses it, so for an app that is always known or asked
  const skip = IDS.filter((q) => told[q] === undefined && Array.isArray(r.skip) && r.skip.includes(q) && (q !== 'who' || kind === 'game'));
  const open = IDS.filter((q) => told[q] === undefined && !skip.includes(q)).length + 1 + (kind === 'unsure' ? 1 : 0);
  return {
    kind, ...(kind === 'app' && r.mixed === true ? { mixed: true } : {}), says: line(r.says, 90), ...(madeIn ? { engine: madeIn } : {}), told, skip,
    asks: asksOf(r.asks, Math.min(MOST_OWN, MOST_ASKED - open)), ...(stands(idea, r.nothingSaid) ? { nothing: true } : {}),
  };
}

/** Of the 40 ideas in tests/idea-set.ts Sonnet read 40 right, half within 4 seconds, and Haiku 38, half within 7. Everything that follows hangs on this one reading. */
export const IDEA: Job<string, Heard> = { model: 'sonnet', prompt: ideaPrompt, schema: list(READ, Object.keys(READ)), check: toHeard, seconds: 20 };
/** Null: nobody could read it, and then the words are guessed by. */
export type Hearing = (idea: string) => Promise<Heard | null>;
export const hearing = (ask: Small): Hearing => (idea) => ask(IDEA, idea);

const MOST_KEPT = 30;
/** So long somebody who pressed waits for it at most. */
export const PATIENCE = 10_000;
/** The readings of this moment: the same words are read once, also when the page asked for them before the press. */
export class Hearings {
  private readonly all = new Map<string, { at: number; done?: Heard; coming: Promise<Heard | null> }>();
  constructor(private readonly hear: () => Hearing | undefined, private readonly patience = PATIENCE) {}
  private static key(idea: string) { return idea.trim().slice(0, 4000); }
  /** What is there already. */
  known(idea: string): Heard | undefined { return this.all.get(Hearings.key(idea))?.done; }
  of(idea: string): Promise<Heard | null> {
    const key = Hearings.key(idea), had = this.all.get(key), hear = this.hear();
    if (had) return had.coming;
    if (!key || !hear) return Promise.resolve(null);
    const one: { at: number; done?: Heard; coming: Promise<Heard | null> } = { at: Date.now(), coming: hear(key).catch(() => null).then((h) => { if (h) one.done = h; else if (this.all.get(key) === one) this.all.delete(key); return h; }) };
    this.all.set(key, one);
    for (const old of [...this.all.keys()].slice(0, -MOST_KEPT)) this.all.delete(old);
    return one.coming;
  }
  /** The same for somebody who waits: after a while it goes on without. */
  soon(idea: string): Promise<Heard | null> {
    const coming = this.of(idea), one = this.all.get(Hearings.key(idea));
    if (!one) return coming;
    if (one.done) return Promise.resolve(one.done);
    const left = this.patience - (Date.now() - one.at);
    if (left <= 0) return Promise.resolve(null);
    let late: NodeJS.Timeout | undefined;
    return Promise.race([coming, new Promise<null>((r) => { late = setTimeout(() => r(null), left); })]).finally(() => clearTimeout(late));
  }
}

/** For practice and the tests: it goes by the words, and doubts when there are only two or less. */
export const practiceHearing = (pace = 800): Hearing => async (idea) => {
  await new Promise((r) => setTimeout(r, pace));
  const game = isGameIdea(idea), named = namedIn(idea), vague = !game && idea.trim().split(/\s+/).length < 3;
  return { kind: vague ? 'unsure' : game ? 'game' : 'app', says: line(idea, 60), ...(named ? { engine: named } : {}), told: {}, skip: game ? ['who', 'offline'] : [], asks: game ? [{ id: 'own:1', ask: 'Does it have an end, or does it go on?', why: 'This decides what the first thing to play works towards.', choices: ['It has an end', 'It goes on'] }] : [] };
};
