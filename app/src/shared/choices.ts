import type { BigChoice, Start } from './types';
import { nextQuestion, UNSURE } from './starting';

/** The big choice the person has to look at now: only once the questions are answered. */
export const nextBig = (s: Start): BigChoice | undefined => (nextQuestion(s) ? undefined : s.weighed?.big.find((b) => b.picked === undefined));
/** Cairvio is still finding out whether there are any. */
export const isWeighing = (s: Start): boolean => !s.path && !nextQuestion(s) && Boolean(s.weighed?.busy);

/** What was chosen, in words. Whoever isn't sure gets the advice, which stands first. */
export const choseOf = (b: BigChoice): string => (b.picked === undefined ? '' : b.picked === UNSURE ? b.ways[0]!.label : b.picked);

/** What became different later, each in a quiet line. */
export const choicesChanged = (s: Start) => (s.past ?? []).flatMap((p) => (
  p.kind === 'choice' ? [{ id: p.id, text: `${p.about ?? ''}: you changed “${p.was ?? ''}” to “${p.text}”` }]
  : p.kind === 'unfit' ? [{ id: p.id, text: `${p.about ?? ''}: “${p.was ?? ''}” no longer fits what you said later, so it is open again` }] : []));
