import type { Did, Drawing, Start } from '../shared/types';
import { asksSomething, asksToSignIn, HOW_TO_SIGN_IN, isSignIn } from '../shared/account';
import { chosen } from '../shared/starting';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';

/** Answers a question somebody typed in the box for the looks. Null: it was a wish about the looks after all. */
export type Answerer = (about: string, question: string) => Promise<string | null>;
const ANSWER = list({ wish: { type: 'boolean' }, answer: { type: 'string' } }, ['wish', 'answer']);

export const answerPrompt = (about: string, question: string) => `Someone starts a new project in Cairvio, a program in which agents make their app with them. Now they choose how its first screen looks: Cairvio draws three looks, they pick one, and then the first pieces of work are planned. They typed a question in the box where they say what the looks should be like.
${DATA}

${fence('project', about)}
${fence('question', question)}

Give one point.
- "wish": true when these words really ask for another look or a change in one. Then leave "answer" empty.
- "answer": otherwise one to three short sentences that answer the question, for someone who doesn't read code, in the language of the question. Say only what follows from the above or is common knowledge. When you don't know it, say so, and say that they can ask it in a session once the look is chosen. Never say that you did something: you only answer.`;

export const answerer = (query: OneShot, cwd: string, env?: Record<string, string | undefined>): Answerer => async (about, question) => {
  const [r] = rows(await readOnce(query, cwd, answerPrompt(about, question), ANSWER, { model: 'sonnet', maxTurns: 4, tools: [], ...(env ? { env } : {}) }, 2));
  return !r || r.wish === true ? null : words(r.answer, 700) || null;
};

/** What Cairvio can answer without asking anybody. */
const knownAnswer = (question: string) => (asksToSignIn(question) ? HOW_TO_SIGN_IN : null);

/** One start of a project, as far as questions about it need it. */
export interface Asks {
  /** Nothing when it was thrown away meanwhile. */
  get(): Start | undefined;
  set(more: Partial<Start>): void;
  /** Puts a question on its page, and gives back its id. */
  did(text: string): string;
  answer(question: string): Promise<string | null> | undefined;
  /** Takes the words as a wish about the looks. */
  wants(text: string): Promise<void>;
  say(text: string): Promise<void>;
  looks(): void;
  pick(version: string): void;
}

/** Answers a question. It isn't about the looks, so nothing is drawn for it, and nothing that is being drawn stops. Null: it is no question, or before the project is made only what Cairvio knows itself has an answer. */
export function reply(a: Asks, text: string): Promise<void> | null {
  const s = a.get(), known = knownAnswer(text);
  if (!s || s.taste || s.doing || s.quick || !asksSomething(text)) return null;
  if (!s.path) return known ? Promise.reject(Error(known)) : null;
  const id = a.did(text), past = (change: (p: Did) => Did[]) => a.set({ past: (a.get()?.past ?? []).flatMap((p) => (p.id === id ? change(p) : [p])) });
  return (async () => {
    try {
      const answer = known ?? await a.answer(text) ?? null;
      if (!a.get()) return;
      if (answer) { past((p) => [{ ...p, answer }]); return; }
    } catch (e) {
      if (!a.get()) return;
      // after signing in it is asked again, so it stays where it is
      if (e instanceof Error && isSignIn(e.message)) { a.set({ why: e.message }); return; }
      past(() => []);
      throw e;
    }
    past(() => []);
    await a.wants(text);
  })();
}

/** Goes on with what stopped because nobody was signed in: the question, the change they asked for, or the looks. */
export async function redo(a: Asks, d: Drawing | undefined): Promise<void> {
  const s = a.get();
  if (!s?.path || s.taste || s.doing || d?.state === 'drawing') return;
  // the last thing they said that nothing came of yet
  const last = s.past?.at(-1), open = last?.kind === 'question' && !last.answer, look = d && chosen(s, d);
  const again = () => { a.set({ past: (s.past ?? []).filter((p) => p !== last) }); return a.say(last!.text); };
  if (isSignIn(s.why)) a.set({ why: undefined });
  if (d && isSignIn(d.why)) {
    if (!look) a.looks();
    else if (last?.kind === 'asked') { await again(); return; } else a.pick(look.id);
  }
  if (open) await again();
}
