import type { OneShot } from './reader';
import { readOnce, rows } from './reader';

/**
 * One short question to a small, fast AI: it reads something, and a script decides what of its answer counts. It knows nothing about
 * where the words came from or what happens with the answer, so typed words, speech and a page can all use it.
 */
export interface Job<A, T> {
  prompt: (about: A) => string;
  /** The answer it may give, made with `list` of the reader. */
  schema: Record<string, unknown>;
  /** What of that answer counts. Null: nothing of it does. */
  check: (said: Record<string, unknown>[], about: A) => T | null;
  /** Which one reads it. Without it the cheapest. */
  model?: 'haiku' | 'sonnet';
  /** After so long the page goes on without it. */
  seconds: number;
}
/** Null when there is no answer that counts: no internet, nobody signed in, too late, or a check that said no. Then the caller does what it did without an AI. */
export type Small = <A, T>(job: Job<A, T>, about: A) => Promise<T | null>;

export const small = (query: OneShot, cwd: string, env?: Record<string, string | undefined>): Small => async (job, about) => {
  try {
    return job.check(rows(await readOnce(query, cwd, job.prompt(about), job.schema, { model: job.model ?? 'haiku', maxTurns: 4, tools: [], ...(env ? { env } : {}) }, job.seconds / 60)), about);
  } catch (e) {
    console.warn('Cairvio goes on without a small reading:', e instanceof Error ? e.message : e);
    return null;
  }
};
