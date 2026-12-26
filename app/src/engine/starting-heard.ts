import { randomUUID } from 'node:crypto';
import type { About, Heard, MadeHow, Start } from '../shared/types';
import { answerOf, firstOf, gameOf, heardMore, isSkipped, isTold, KIND, QUESTIONS, questionsOf, said, UNSURE } from '../shared/starting';
import type { Hearings } from './idea';

/** A new start, with what was read in its idea. What the words told already counts as an answer the person can change. */
export function freshStart(wanted: string, heard: Hearings, { board, made, kind }: { board?: Start['board'] | undefined; made?: MadeHow | undefined; kind?: 'game' | 'app' | undefined }): Start {
  const words = String(wanted).trim().slice(0, 4000), now = heard.known(words);
  if (!words) throw Error('Say what you want to make first.');
  return { id: randomUUID(), at: Date.now(), words, ...(board ? { board } : {}), ...(made ? { made } : {}), ...(now ? { heard: now } : {}), name: '', wishes: null, answers: { ...now?.told, ...(kind ? { kind } : {}) } };
}

/** What a new reading changes in a start. Null: nothing, because it is made or its words are others by now. */
export const heardAgain = (s: Start, words: string, now: Heard): Heard | null => (s.path || s.doing || s.words !== words ? null : heardMore(s.heard, now));

/** An answer to one of its questions, checked. Without `said` it is taken back, and one that was skipped is asked after all. */
export function answered(s: Start, q: About, answer: string | null) {
  const known = [...questionsOf(s), KIND, ...QUESTIONS].find((x) => x.id === q);
  if (!known) throw Error('This isn’t one of the questions.');
  const { [q]: old, ...others } = s.answers, own = q.startsWith('own:');
  const said = typeof answer === 'string' ? answer.trim().slice(0, q === 'first' ? 600 : own ? 300 : 120) : '';
  if (said && !own && known.choices.length && said !== UNSURE && !known.choices.some(([k]) => k === said)) throw Error('This isn’t one of the choices.');
  const heard = s.heard?.skip.includes(q) ? { ...s.heard, skip: s.heard.skip.filter((x) => x !== q) } : undefined;
  return { said, old, others, heard };
}

const cell = (t: string) => t.replace(/\s+/g, ' ').replaceAll('|', '/');
/** The "What is it?" line for docs/PRODUCT.md so isForGame never misreads the idea quote. */
export function whatIsItLine(s: Start): string {
  const what = gameOf(s) ? 'A game' : s.heard?.mixed ? 'An app with parts of a game in it' : 'An app, not a game';
  const unsureKind = s.answers.kind === UNSURE || (s.heard?.kind === 'unsure' && s.answers.kind !== 'game' && s.answers.kind !== 'app');
  return `- **What is it?** ${unsureKind ? `Not sure yet; for now: ${what}` : what}`;
}

/** What was decided at the start, on the page of the product. What the person never said stands there as what it is. */
export function decidedPart(s: Start): string {
  const lines = [...questionsOf(s), ...QUESTIONS.filter((q) => isSkipped(s, q.id))].filter((q) => q.id !== 'kind').map((q) => {
    const unsure = s.answers[q.id] === UNSURE;
    if (q.id === 'first') return [q.ask, `${cell(firstOf(s) ?? '')}${unsure ? ' (not sure yet)' : ''}`];
    if (q.id !== 'who' && q.id !== 'where' && q.id !== 'offline') return [q.ask, cell(said(s, q.id)) || 'Not answered yet'];
    const now = said({ ...s, answers: { ...s.answers, [q.id]: answerOf(s, q.id) } }, q.id);
    return [q.ask, unsure ? `Not sure yet. Never say that they said or chose this, it is only our guess for now: ${now}` : isSkipped(s, q.id) ? `Not asked; for now: ${now}` : `${now}${isTold(s, q.id) ? ' (read in the idea)' : ''}`];
  });
  return [whatIsItLine(s), ...lines.map(([ask, a]) => `- **${cell(ask!)}** ${a}`)].join('\n');
}
