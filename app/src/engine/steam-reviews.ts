// Reads the reviews of a game on Steam, in the way Steam gives programs: its documented service, that needs no account and no key.
// https://partner.steamgames.com/doc/webapi/IUserReviewsService. Who wrote a review is left where it is: only the words come along.

export interface Review { text: string; good: boolean; /** Hours played when it was written. */ hours: number }
export interface Reviews { all: Review[]; /** Of all reviews in English: how many recommend it. */ good: number; total: number }
export type Reads = (game: number, signal: AbortSignal) => Promise<Reviews>;
/** How Steam is asked. Tests give their own. */
export type Ask = (url: string, signal: AbortSignal) => Promise<{ status: number; body: unknown }>;

const SERVICE = 'https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/';
export const EACH = 40;
const LONGEST = 900, SHORTEST = 40, YEAR = 365, FEW = 10;
const ALL = 0, GOOD = 1, BAD = 2;

/** Steam has too many questions at the moment. */
export class TooBusy extends Error {}

const ask: Ask = async (url, signal) => {
  const r = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]), headers: { accept: 'application/json' } });
  return { status: r.status, body: r.ok ? await r.json() : null };
};

type Raw = Record<string, unknown>;
const raw = (v: unknown): Raw => (typeof v === 'object' && v !== null ? v as Raw : {});
const count = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
/** Without the marks Steam uses for bold, lists and links. */
const plain = (t: string) => t.replace(/\[\/?[a-z*][^\]\n]{0,200}\]/gi, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();

function toReviews(body: unknown): Review[] {
  const { reviews } = raw(body), had = new Set<string>();
  return (Array.isArray(reviews) ? reviews : []).flatMap((v: unknown): Review[] => {
    const r = raw(v), text = typeof r.review === 'string' ? plain(r.review) : '';
    // a joke of three words says nothing about the game, and the same text twice counts once
    if (text.length < SHORTEST || had.has(text)) return [];
    had.add(text);
    return [{ text: text.slice(0, LONGEST), good: r.voted_up === true, hours: Math.round(count(raw(r.author).playtime_at_review) / 60) }];
  });
}

export const steamReviews = (asks: Ask = ask): Reads => async (game, signal) => {
  const get = async (review_type: number, day_range: number, num_per_page = EACH) => {
    const { status, body } = await asks(`${SERVICE}?input_json=${encodeURIComponent(JSON.stringify({ appid: game, languages: ['english'], filter: 0, day_range, review_type, purchase_type: 1, num_per_page }))}`, signal);
    if (status === 429) throw new TooBusy('Steam has too many questions at the moment. Try again in a few minutes.');
    if (status !== 200) throw Error(`Steam said ${status}`);
    return raw(raw(body).response ?? body);
  };
  // the last year first: what was wrong before can be solved. A game with few new ones is read further back.
  const side = async (type: number) => { const now = toReviews(await get(type, YEAR)); return now.length >= FEW ? now : toReviews(await get(type, 0)); };
  const sums = raw((await get(ALL, 0, 1)).query_summary);
  const good = await side(GOOD), bad = await side(BAD);
  return { all: [...good, ...bad], good: count(sums.total_positive), total: count(sums.total_reviews) };
};
