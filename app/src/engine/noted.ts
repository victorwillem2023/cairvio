import { readFileSync } from 'node:fs';
import { REVIEWED } from './intent';
import type { Item } from '../shared/types';

/** What the person wants differently in a plan, as it stands in the file for the agent. */
export interface Noted { points?: { inThePlan?: string; inAnEarlierPlan?: string; iWant: string }[]; also?: string }

const FILE = /^- (.+[\\/]noted-\d+\.json)$/m;
/** The same as the person reads it back in the talk: a button says the sentence, and these are their own words. */
export const notedSaid = ({ points = [], also }: Noted) => ['I went through the plan, and want this differently:', ...points.map((p) => `“${p.inThePlan ?? p.inAnEarlierPlan ?? ''}”: ${p.iWant}`), ...(also ? [also] : [])].join('\n');

/** Puts those words at the last thing the person said. */
export function withNotes(items: Item[], noted: Noted | null): Item[] {
  const at = noted ? items.findLastIndex((it) => it.kind === 'you' && it.text === REVIEWED) : -1, it = items[at];
  return it?.kind === 'you' ? items.with(at, { ...it, shown: notedSaid(noted!) }) : items;
}

/** The notes of a message out of a saved talk. Null when it is another message, or the file is gone. */
export function notesIn(message: string): Noted | null {
  const file = message.startsWith(REVIEWED) ? FILE.exec(message)?.[1] : undefined;
  if (!file) return null;
  try {
    const { points, also } = JSON.parse(readFileSync(file, 'utf8')) as Noted;
    const real = (Array.isArray(points) ? points : []).filter((p) => typeof p.iWant === 'string');
    return real.length || typeof also === 'string' ? { points: real, ...(typeof also === 'string' ? { also } : {}) } : null;
  } catch { return null; }
}
