import type { Took } from '../shared/hear';

// How long one order takes, from the moment its words are there. It is kept in numbers only, never what was said.

let now: { from: number; spoken: boolean; by: Took['by']; read?: number; first?: number } | null = null;
const since = (t: number) => Math.round(performance.now() - t);
export const begun = (spoken: boolean, from: number) => { now = { from, spoken, by: 'script' }; };
/** It is clear what is meant. */
export const understood = (by: Took['by']) => { if (now && now.read === undefined) { now.by = by; now.read = since(now.from); } };
/** The person sees something of it. */
export const changed = () => { if (now && now.first === undefined) { now.read ??= since(now.from); now.first = since(now.from); } };
export const ready = (what: string, steps: number) => {
  if (!now) return;
  const { from, spoken, by, read, first } = now, all = since(from);
  now = null;
  void window.cairvio.hear.took({ by, what, steps, read: read ?? all, first: first ?? all, all, spoken }).catch(() => undefined);
};
