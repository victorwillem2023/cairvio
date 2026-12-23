import type { PhoneEvent } from '../shared/phone';

export type Request = Extract<PhoneEvent, { kind: 'request' }>;
/** Where a bar begins and how long it is, in hundredths of the burst it is in. */
export interface Place { left: number; width: number }
export type Row =
  | { kind: 'burst'; key: string; at: number; span: number }
  | { kind: 'event'; key: string; e: PhoneEvent; place: Place }
  | { kind: 'files'; key: string; files: { e: Request; place: Place }[]; place: Place; bytes: number; ms: number; going: boolean };

const QUIET = 2000;
/** A line that stays open for minutes would otherwise press everything beside it flat, and tie all that follows into one burst. */
const LONGEST = 10_000;
/** The least a burst spans, so a lone quick request doesn't look like a long one. */
const LEAST = 400;
export const SLOW = 1000;

export const going = (e: Request) => e.status === null && !e.failed;
export const broken = (e: Request) => !!e.failed || (e.status ?? 0) >= 400;
export const slow = (e: Request) => (e.ms ?? 0) > SLOW;
export const problem = (e: PhoneEvent) => (e.kind === 'request' ? broken(e) : e.kind === 'log' && e.level === 'error');

/** Until when it keeps its burst open. One that is under way may still last. */
const until = (e: PhoneEvent) => e.at + (e.kind !== 'request' ? 0 : going(e) ? LONGEST : Math.min(e.ms ?? 0, LONGEST));

/** What happened together: a new burst begins after more than two seconds of quiet. An app that never is quiet is cut at every ten seconds of the clock, or its bars would shrink to specks; the clock, so the cuts stay put when old events fall away. */
export function bursts(events: readonly PhoneEvent[]): PhoneEvent[][] {
  const all: PhoneEvent[][] = [];
  let end = -Infinity;
  for (const e of events) {
    if (e.at - end > QUIET) { all.push([]); end = -Infinity; }
    all[all.length - 1]!.push(e);
    end = Math.max(end, until(e));
  }
  return all.flatMap((b) => {
    if (b[b.length - 1]!.at - b[0]!.at <= LONGEST) return [b];
    const parts = new Map<number, PhoneEvent[]>();
    for (const e of b) { const n = Math.floor(e.at / LONGEST); const part = parts.get(n); if (part) part.push(e); else parts.set(n, [e]); }
    return [...parts.values()];
  });
}

/** The time a burst's bars are drawn on. */
export function scale(burst: readonly PhoneEvent[]): { from: number; span: number } {
  let from = Infinity;
  let to = -Infinity;
  for (const e of burst) {
    from = Math.min(from, e.at);
    to = Math.max(to, e.kind === 'request' && going(e) ? e.at + LEAST : until(e));
  }
  return { from, span: Math.max(to - from, LEAST) };
}

const round = (n: number) => Math.round(n * 10) / 10;
/** One that is under way runs on to the edge. */
export function place(e: Request, { from, span }: { from: number; span: number }): Place {
  const left = Math.min(Math.max(((e.at - from) / span) * 100, 0), 100);
  const width = going(e) ? 100 - left : Math.min(((e.ms ?? 0) / span) * 100, 100 - left);
  return { left: round(left), width: round(width) };
}

/** The lines to draw. Files that went well are one line per burst; one that failed stands by itself, so it is seen. */
export function rows(events: readonly PhoneEvent[], problems = false): Row[] {
  const all: Row[] = [];
  for (const burst of bursts(events)) {
    const seen = problems ? burst.filter(problem) : burst;
    if (!seen.length) continue;
    const on = scale(burst);
    all.push({ kind: 'burst', key: `burst ${seen[0]!.id}`, at: seen[0]!.at, span: on.span });
    let fold: Extract<Row, { kind: 'files' }> | null = null;
    for (const e of seen) {
      const at = e.kind === 'request' ? place(e, on) : { left: 0, width: 0 };
      if (e.kind !== 'request' || e.use !== 'file' || broken(e)) { all.push({ kind: 'event', key: e.id, e, place: at }); continue; }
      if (!fold) all.push(fold = { kind: 'files', key: `files ${e.id}`, files: [], place: at, bytes: 0, ms: 0, going: false });
      fold.files.push({ e, place: at });
      const left = Math.min(fold.place.left, at.left);
      fold.place = { left, width: round(Math.max(fold.place.left + fold.place.width, at.left + at.width) - left) };
      fold.bytes += e.bytes ?? 0;
      fold.ms = Math.max(fold.ms, e.ms ?? 0);
      fold.going ||= going(e);
    }
  }
  return all;
}

/** Every update brings new objects, so sameness is in what they say. */
export function same(a: PhoneEvent, b: PhoneEvent): boolean {
  if (a === b) return true;
  const [x, y] = [a, b] as unknown as [Record<string, unknown>, Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => (k === 'server'
    ? (x[k] as unknown[] | undefined)?.length === (y[k] as unknown[] | undefined)?.length : x[k] === y[k]));
}

/** An address as a person reads it. Signs that turn the reading direction around are left out: a page could make it say something else with them. */
export function readable(path: string): string {
  let said = path;
  try { said = decodeURI(path); } catch { /* not a well-formed address: as it came */ }
  return said.replace(/[\p{Cc}\p{Cf}]/gu, '');
}

const TAIL = 14;
/** A path in two pieces: the first gives way when there is no room, the end always stays. */
export function cut(path: string): [head: string, tail: string] {
  const said = readable(path).replace(/[?#].*$/s, '') || '/';
  if (said.length <= TAIL) return ['', said];
  const last = said.lastIndexOf('/', said.length - 2);
  const at = last > 0 && said.length - last <= TAIL ? last : said.length - 10;
  return [said.slice(0, at), said.slice(at)];
}

const WORDS: Record<number, string> = {
  201: 'It worked, something new was made', 204: 'It worked, with nothing to send back', 304: 'Nothing changed since the last time',
  400: 'Your app didn’t understand the request', 401: 'Not signed in', 403: 'Not allowed', 404: 'There is nothing at this address', 405: 'This address doesn’t take this kind of request',
  408: 'It took too long', 409: 'It clashes with something that is already there', 413: 'Too much was sent at once', 422: 'Something that was filled in isn’t right', 429: 'Too many requests in a short time',
  500: 'Your app’s server ran into an error', 502: 'A server behind your app didn’t answer well', 503: 'The server isn’t ready for it now', 504: 'A server behind your app took too long',
};
export function words(e: Pick<Request, 'status' | 'failed'>): string {
  if (e.failed) return `No answer: ${e.failed}`;
  const s = e.status;
  if (s === null) return 'Under way';
  return WORDS[s] ?? (s >= 500 ? 'Something went wrong in your app’s server' : s >= 400 ? 'The request was turned down' : s >= 300 ? 'Sent on to another address' : 'It worked');
}

export const took = (ms: number) => (ms >= 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
export const size = (bytes: number) => (bytes < 1000 ? `${bytes} B` : bytes < 999_500 ? `${bytes < 9950 ? (bytes / 1000).toFixed(1) : Math.round(bytes / 1000)} kB` : `${(bytes / 1e6).toFixed(1)} MB`);
export const files = (n: number, bytes: number) => `${n === 1 ? '1 file' : `${n} files`}${bytes ? `, ${size(bytes)}` : ''}`;
export const clock = (at: number) => { const d = new Date(at); return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':'); };
