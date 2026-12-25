import { randomUUID } from 'node:crypto';
import { MOST_MARKS, MOST_POINTS, type Mark } from '../shared/ink';
import { words } from './reader';

/** Only what is a line; the rest is left out. */
export function markOf(v: unknown): Mark | null {
  const m = (v ?? {}) as Partial<Record<keyof Mark, unknown>>, line = Array.isArray(m.line) ? m.line as unknown[] : [], on = words(m.on, 60);
  if (line.length < 4 || line.length % 2 || line.length > MOST_POINTS * 2 || !line.every((n): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6)) return null;
  return { id: words(m.id, 60) || randomUUID(), line, ...(on ? { on } : {}), ...(m.ring === true ? { ring: true as const } : {}) };
}
export const marksOf = (v: unknown): Mark[] => (Array.isArray(v) ? v : []).flatMap((m) => markOf(m) ?? []).slice(-MOST_MARKS);
export type Tie = [string, string];
export const tiesOf = (v: unknown): Tie[] => (Array.isArray(v) ? v : []).flatMap((t: unknown): Tie[] => (Array.isArray(t) && t.length === 2 && t.every((x) => typeof x === 'string' && x) && t[0] !== t[1] ? [[t[0], t[1]] as Tie] : [])).slice(-MOST_MARKS);
