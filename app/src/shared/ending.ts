import { flowOf, isProven, type FlowStop } from './flow';
import { pullStep, viaPull } from './pull';
import type { ChatCard, Effect, Question, Reviewer, SessionView } from './types';

/** What a number that went up means for the person, in everyday words. */
const MEANS: Record<string, string> = {
  'Files tied in a circle': 'These files need each other, so none of them can change without the rest.',
  'Very long functions': 'One piece of code does a lot at once, so it is easy to break something there by accident.',
  'Copied functions': 'The same code stands in two places, so a repair in one is easily forgotten in the other.',
};
export const meaning = (what: string): string => MEANS[what] ?? '';

/** Questions in the middle of the work, or about work that stopped. The others are about what is there now. */
const HALFWAY = new Set<Question['kind']>(['allow', 'tool', 'pick', 'plan', 'trouble']);

export const gotWorse = (e: Pick<Effect, 'result'>) => e.result === 'tangled' || e.result === 'mixed';

/**
 * What stands under the agent's last words once the work stands still: what it did to the code, and who can check it. Both are about the
 * code as it is now, so while the agent works, or before the new code is measured, there is nothing. After the commit they are no question anymore.
 */
export function endingOf(view: SessionView): { effects: Effect[]; other?: Reviewer } | null {
  const { question: q, changes = [], verdict } = view;
  if (view.state === 'working' || view.stages.includes('commit') || view.spike || !changes.length || (q && HALFWAY.has(q.kind))) return null;
  const effects = view.items.flatMap((it) => (it.kind === 'effect' && changes.some((c) => c.topic === it.effect.topic && (c.code ?? c.tree) === it.effect.code) ? [it.effect] : []));
  // a look that is on its way already needs no button
  const other = verdict?.lines.some((l) => (l.id === 'review' || l.id === 'second') && l.tone === 'busy') ? undefined : view.other;
  return effects.length || other ? { effects, ...(other ? { other } : {}) } : null;
}

/** How much of what the person asked for is shown to work. Null without promises to hold it against, and while the agent works. */
export function askedOf({ promised, state }: Pick<SessionView, 'promised' | 'state'>): { done: number; of: number } | null {
  const mine = promised?.rows.filter((r) => !r.extra) ?? [];
  return mine.length && state !== 'working' ? { done: mine.filter(isProven).length, of: mine.length } : null;
}

/** What waits behind the quiet line, in a few words each. */
export function quietOf({ decided, handy }: Pick<SessionView, 'decided' | 'handy'>, calm: Pick<Effect, 'result'>[], worse = false, idea = ''): string[] {
  const n = decided?.length ?? 0, scripts = handy?.list.length ?? 0;
  return [
    ...(worse ? ['Your code got harder to follow'] : []),
    ...(idea ? [`An idea for this game: ${idea}`] : []),
    ...(calm.length ? [calm.some((e) => e.result === 'simpler') ? 'Your code got simpler' : 'Your code stayed as simple as it was'] : []),
    ...(n ? [`${n} small ${n === 1 ? 'choice' : 'choices'} made for you`] : []),
    ...(scripts ? [`${scripts} ${scripts === 1 ? 'script' : 'scripts'} you can save`] : handy?.kept ? ['About your saved scripts'] : []),
  ];
}

/** The one line at the end: how much was shown to work goes first, and who can still look at it last. */
export function moreOf(view: Parameters<typeof quietOf>[0], calm: Pick<Effect, 'result'>[], { asked, other, worse = false, idea = '' }: { asked?: { done: number; of: number } | null; other?: string; worse?: boolean; idea?: string }): string[] {
  return [...(asked ? [`${asked.done} of ${asked.of} shown to work`] : []), ...quietOf(view, calm, worse, idea), ...(other ? [`${other} can check it`] : [])];
}

/**
 * How a choice that isn't small stands there. It is never out of sight. Only while another question waits for an answer it is one line,
 * so there is one thing to decide at a time.
 */
export const heavyFolds = ({ question: q }: Pick<SessionView, 'question'>): boolean => Boolean(q && q.kind !== 'reply');

/** An idea of the agent that the person hasn't answered. It has no hurry, so it never takes the place of something else. */
/** A card that waits for the person. A choice the agent made waits for nothing, unless they doubted it and have yet to say what it will be. */
export const waitsOn = (c: ChatCard): boolean => !c.choice && c.button !== 'shown' && (c.button !== 'chosen' || Boolean(c.challenge && !c.challenge.kept));
export const ideaOf = ({ chatCards }: Pick<SessionView, 'chatCards'>): ChatCard | undefined => chatCards?.find((c) => c.idea && !c.choice);

/**
 * After the commit one thing is offered at a time. `keep`: a system the person chose to keep for other games is ready, and that goes first because
 * they asked for it; `next`: there is a card to go on with. Then an idea of the agent, and then the rest: newer packages, a habit, a plugin.
 */
export function offerNow(view: SessionView, { keep = false, next = false }: { keep?: boolean; next?: boolean }): 'keep' | 'next' | 'idea' | 'rest' | null {
  if (view.state === 'working' || !view.stages.includes('commit') || view.cardLost || view.chatCards?.some((c) => waitsOn(c) && !c.idea)) return null;
  if (keep) return 'keep';
  // the agent still asks something, so the rest can wait
  if (view.question || view.spike?.note) return null;
  // its pull request waits for a press of theirs, and starting something else would leave this work off main
  if (viaPull(view) && pullStep(view).state === 'stuck') return null;
  // an idea for Cairvio stands there folded until it gets an answer, and going on doesn't have to wait for that
  if (next) return 'next';
  if (view.wanted && !view.wanted.choice) return null;
  return ideaOf(view) ? 'idea' : 'rest';
}

/** Whether the bar on top warns about the code now. While something else goes first there, the warning waits behind the quiet line. */
export const warnsOnTop = (view: SessionView): boolean => warning(flowOf(view)?.stop);
const warning = (stop: FlowStop | null | undefined) => stop?.button?.act.do === 'show' ? stop.button.act.row === 'shape' : stop?.also?.act.do === 'show' && stop.also.act.row === 'shape';
