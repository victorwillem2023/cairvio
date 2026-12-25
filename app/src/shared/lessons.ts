/** What players of a similar game praise or complain about, and what that means for your own. */
export interface Lesson {
  id: string;
  side: 'praise' | 'complaint';
  /** A few words, like "The map tells too much". */
  what: string;
  /** What it means for the idea of the person. */
  use: string;
  game: string;
  /** Steam's own page with the praise or the complaints about that game. */
  link: string;
  /** In so many of the reviews that were read. */
  said: number;
  /** A few words of one review, exactly as they stand there. */
  quote?: string;
}
/** What was read of one game. `good` and `all`: how many recommend it, of all reviews in English. */
export interface ReadGame { name: string; link: string; read: number; good: number; all: number }
export interface Learned { at: number; games: ReadGame[]; lessons: Lesson[]; /** Games that gave nothing, with why. */ missed: string[]; cost?: number }

/** The number Steam knows a game by, from its page in the shop. */
export function steamGame(link: string): number | null {
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  const id = u.protocol === 'https:' && u.hostname === 'store.steampowered.com' ? /^\/app\/(\d{1,10})(?:\/|$)/.exec(u.pathname)?.[1] : undefined;
  return id ? Number(id) : null;
}
export const reviewsPage = (game: number, side: Lesson['side']) => `https://steamcommunity.com/app/${game}/${side === 'praise' ? 'positivereviews' : 'negativereviews'}/?browsefilter=toprated`;
