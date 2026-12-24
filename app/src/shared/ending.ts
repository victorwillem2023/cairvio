import { canAsk, isProven, type FlowAct } from './flow';
import type { Effect, Question, Reviewer, SessionView } from './types';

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
export function quietOf({ decided, handy }: Pick<SessionView, 'decided' | 'handy'>, calm: Pick<Effect, 'result'>[]): string[] {
  const n = decided?.length ?? 0, scripts = handy?.list.length ?? 0;
  return [
    ...(calm.length ? [calm.some((e) => e.result === 'simpler') ? 'Your code got simpler' : 'Your code stayed as simple as it was'] : []),
    ...(n ? [`${n} small ${n === 1 ? 'choice' : 'choices'} made for you`] : []),
    ...(scripts ? [`${scripts} ${scripts === 1 ? 'script' : 'scripts'} you can save`] : handy?.kept ? ['About your saved scripts'] : []),
  ];
}

/** Has the agent make the code simpler before the person decides. Names come from the project, so they stand between quotes. */
export function simplerOf(view: SessionView, effect: Effect): FlowAct | null {
  const up = effect.moved.filter((m) => m.after > m.before);
  if (!up.length || !canAsk(view)) return null;
  return { do: 'say', text: ['Make the code of this change simpler first. This got worse:', ...up.map((m) => `- ${m.what}: ${m.before} to ${m.after}${m.where.length ? ` (${m.where.map((w) => JSON.stringify(w)).join(', ')})` : ''}`), 'Keep everything working the same and touch nothing else. Then run the checks again and hand it over again.'].join('\n') };
}
