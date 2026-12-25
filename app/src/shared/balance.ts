/**
 * How hard a game is: its numbers in a table, and AI players that play whole rounds with them. The numbers have their home in the game:
 * feel.json (how it moves) and balance.json beside it (how hard it is and what things cost), in the same shape. No number stands in both.
 * A number that the game has in a file of its own stays there, and balance.json only says where.
 */
export const BALANCE_FILE = 'balance.json';
export interface Num { key: string; name: string; /** The thing it belongs to: numbers of one row stand beside each other. */ row?: string; under?: string; unit?: string; value: number; min: number; max: number; step: number; file: 'feel' | 'balance' }
export interface Player { key: string; name: string }
/** Something that stands in the game, to draw on the map. `r`: how large. */
export interface Thing { x: number; y: number; r: number; name: string }
/** One round that was played. `end`: how it ended, empty when the time was over first. `at`: where. */
export interface Round { by: string; end: string; seconds: number; at?: [number, number]; /** What the player had when it was over, such as money and level. */ had?: Record<string, number>; values: Record<string, number> }
/** `values`: other numbers than the game has. `vary`: one number, played at each of these. `times`: rounds for each player. */
export interface Job { values: Record<string, number>; times: number; vary?: { key: string; at: number[] } }
/** Rounds that were played, with the job they were played for. `all`: every number as it was then. */
export interface Played { job: Job; all: Record<string, number>; players: Player[]; things: Thing[]; rounds: Round[]; /** When they were over. Tells one table of rounds from another. */ at: number }
export interface Balance {
  /** The folder of the game in the project; null when there is no Godot game. */
  game: string | null;
  nums: Num[];
  /** The game has AI players that a round can be played with. */
  ready: boolean;
  /** Something to tell once: why the last rounds are not here, or why a number is not committed. */
  note?: string;
  /** What it was read from. A change counts only on top of the same. */
  mark: string;
  odd?: string[];
  /** What was played last, and what is played now. */
  last?: Played; busy?: { done: number; all: number; vary?: string };
}
/** A round came in. */
export interface RoundNow { project: string; done: number; all: number; /** Nothing is played any more: all rounds are in, or they were stopped or failed. */ over?: true }
export interface BalanceApi {
  get(project: string): Promise<Balance>;
  /** Null when the person stopped it. */
  play(project: string, job: Job): Promise<Played | null>;
  stop(project: string): Promise<void>;
  /** Writes these numbers in the game. Refused when its files changed since `mark`. */
  keep(project: string, values: Record<string, number>, mark: string): Promise<Balance>;
  /** An agent puts the numbers in a file and teaches the players the game. Gives the id of its session. */
  make(project: string): Promise<string>;
  onRound(cb: (now: RoundNow) => void): () => void;
}
export const MOVED = 'The numbers changed in your game meanwhile. Here is how they are now.';
/** Rounds with two sets of numbers in them say nothing. */
export const MIXED = 'The numbers changed in your game while the rounds were played, so these rounds don’t count. Play them again.';
export const TIMES = [25, 100, 200] as const;

/** The end that counts as winning. */
export const WON = 'won';
const NO_END = 'time was up';
export const endOf = (r: Round) => r.end || NO_END;
export const wins = (rounds: Round[]) => rounds.filter((r) => r.end === WON).length;
/** Winning first, then what happens most. */
export function endsIn(rounds: Round[]): string[] {
  const many = new Map<string, number>();
  for (const r of rounds) many.set(endOf(r), (many.get(endOf(r)) ?? 0) + 1);
  return [...many].sort(([a, n], [b, m]) => Number(b === WON) - Number(a === WON) || m - n || a.localeCompare(b)).map(([e]) => e);
}
export function middle(all: number[]): number {
  const s = [...all].sort((a, b) => a - b), half = s.length >> 1;
  return !s.length ? 0 : s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2;
}
/** Whether `a` of `n` and `b` of `m` differ more than luck explains, 19 times out of 20. */
export const differs = (a: number, n: number, b: number, m: number): boolean => differ([[a, n, b, m]]);
/** With this much apart, luck comes in 5 of 100 times: for one player, for two, and so on (chi-square). */
const LUCK = [3.84, 5.99, 7.81, 9.49, 11.07, 12.59, 14.07, 15.51];
/** The same for several players at once: one question, so luck gets one chance and not one for each player. One that wins more and another that wins less both count. */
export function differ(pairs: [a: number, n: number, b: number, m: number][]): boolean {
  let apart = 0, many = 0;
  for (const [a, n, b, m] of pairs) {
    if (!n || !m) continue;
    const p = (a + b) / (n + m), wide = p * (1 - p) * (1 / n + 1 / m);
    if (!wide) continue;
    apart += (a / n - b / m) ** 2 / wide;
    many++;
  }
  return many > 0 && apart > LUCK[Math.min(many, LUCK.length) - 1]!;
}
export const outOf = (a: number, n: number) => (n ? Math.round((a / n) * 100) : 0);

/** The value as it can stand in the game: between the limits, and never as 0.30000000000000004. */
export function fit(n: Pick<Num, 'min' | 'max' | 'step'>, v: number): number {
  return Number(Math.min(n.max, Math.max(n.min, v)).toFixed(Math.min(8, Math.max(0, Math.ceil(-Math.log10(n.step)) + 2))));
}
/** What to play around a number: a quarter lower and higher, on its own steps and between its limits. */
export function around(n: Pick<Num, 'min' | 'max' | 'step'>, value: number): number[] {
  const far = Math.max(n.step, Math.round((Math.abs(value) || (n.max - n.min)) / 4 / n.step) * n.step);
  return [...new Set([value - far, value, value + far].map((v) => fit(n, v)))];
}

/** What each player had at the end, the middle of their rounds. Only what differs says something. */
export function hadBy(p: Pick<Played, 'players' | 'rounds'>): { name: string; each: (number | null)[] }[] {
  return [...new Set(p.rounds.flatMap((r) => Object.keys(r.had ?? {})))].map((name) => ({ name, each: p.players.map((x) => { const l = p.rounds.flatMap((r) => (r.by === x.key && r.had?.[name] !== undefined ? [r.had[name]] : [])); return l.length ? Math.round(middle(l) * 10) / 10 : null; }) }));
}

export interface Stand { title: string; text: string }
/** Rounds that say something: with fewer than this, luck decides. */
const ENOUGH = 20;
/** What stands out in the rounds, counted and never guessed. The players go from new to practised, as the game names them. */
export function stands(p: Pick<Played, 'players' | 'rounds' | 'things'>): Stand[] {
  const out: Stand[] = [], of = (key: string) => p.rounds.filter((r) => r.by === key);
  const each = p.players.map((x) => ({ ...x, rounds: of(x.key) })).filter((x) => x.rounds.length);
  if (!each.length) return out;
  const same = each[0]!.rounds.length > 1 && each.every((x) => new Set(x.rounds.map(({ values: _, ...r }) => JSON.stringify(r))).size === 1);
  if (same) out.push({ title: 'Every round went the same', text: 'Nothing goes by chance, in the game or in its players. More rounds say nothing more.' });
  const enough = !same && each.every((x) => x.rounds.length >= ENOUGH);
  if (!wins(p.rounds)) out.push({ title: 'Nobody won a round', text: 'When your game can’t be won, look at how long the rounds last.' });
  else if (enough) {
    const first = each[0]!, best = each.at(-1)!, share = (x: { rounds: Round[] }) => wins(x.rounds) / x.rounds.length;
    if (each.length > 1 && share(best) >= 0.98) out.push({ title: `${best.name} ${share(best) === 1 ? 'always wins' : 'hardly ever loses'}`, text: 'Once somebody knows the game, nothing is left to beat. That can be just what you want.' });
    if (share(first) < 0.2) out.push({ title: `Hard to begin with`, text: `${first.name} wins ${outOf(wins(first.rounds), first.rounds.length)}% of the rounds.` });
    else if (share(first) > 0.95) out.push({ title: 'Easy from the start', text: `${first.name} already wins ${outOf(wins(first.rounds), first.rounds.length)}% of the rounds.` });
    const careful = each.find((x) => x.key === 'careful'), bold = each.find((x) => x.key === 'bold');
    if (careful && bold && share(careful) < share(bold) && differs(wins(careful.rounds), careful.rounds.length, wins(bold.rounds), bold.rounds.length)) out.push({ title: 'Taking care doesn’t pay', text: `${careful.name} wins ${outOf(wins(careful.rounds), careful.rounds.length)}% of the rounds, ${bold.name.toLowerCase()} ${outOf(wins(bold.rounds), bold.rounds.length)}%.` });
  }
  const lost = p.rounds.filter((r) => r.end !== WON), ends = endsIn(lost), many = lost.filter((r) => endOf(r) === ends[0]).length;
  if (!same && wins(p.rounds) && lost.length >= ENOUGH && ends.length > 1 && many / lost.length >= 0.8) out.push({ title: `Almost every loss is “${ends[0]!}”`, text: `${many} of ${lost.length} lost rounds end that way, and ${ends.slice(1).map((e) => `${lost.filter((r) => endOf(r) === e).length} in “${e}”`).join(', ')}. What else can go wrong hardly matters.` });
  const place = same ? null : busiest(lost, p.things);
  if (place && place.many / place.of >= 0.3) out.push({ title: 'One place ends many rounds', text: `${place.many} of ${place.of} lost rounds end close together. The map shows it with a ring.${place.of < lost.length ? ` Not counted here: ${lost.length - place.of} of all ${lost.length} lost rounds, because the time ran out or the game doesn’t say where.` : ''}` });
  return out;
}

/** The part of the map that everything fits in. */
export function room(rounds: Round[], things: Thing[]): { x: number; y: number; size: number } | null {
  const xs = [...rounds.flatMap((r) => (r.at ? [r.at[0]] : [])), ...things.flatMap((t) => [t.x - t.r, t.x + t.r])], ys = [...rounds.flatMap((r) => (r.at ? [r.at[1]] : [])), ...things.flatMap((t) => [t.y - t.r, t.y + t.r])];
  if (!rounds.some((r) => r.at)) return null;
  const low = (l: number[]) => l.reduce((a, b) => Math.min(a, b)), high = (l: number[]) => l.reduce((a, b) => Math.max(a, b));
  const [left, right, top, under] = [low(xs), high(xs), low(ys), high(ys)], size = Math.max(right - left, under - top) * 1.08 || 1;
  return { x: (left + right - size) / 2, y: (top + under - size) / 2, size };
}
/** The place of a tenth of the map around which most of these rounds ended. Only where they end in more than one place. */
export function busiest(lost: Round[], things: Thing[]): { x: number; y: number; r: number; many: number; of: number } | null {
  // an end that always comes at the same second is a clock running out, and that happens wherever somebody is
  const clocked = endsIn(lost).filter((e) => { const at = lost.filter((r) => endOf(r) === e).map((r) => r.seconds).sort((a, b) => a - b); return at.length > 2 && at.at(-1)! - at[0]! < 1; });
  const spots = lost.flatMap((r) => (r.at && !clocked.includes(endOf(r)) ? [r.at] : [])), whole = room(lost, things);
  if (!whole || spots.length < ENOUGH) return null;
  const r = whole.size / 10, near = (a: [number, number]) => spots.filter((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= r);
  const best = spots.map(near).reduce((a, b) => (b.length > a.length ? b : a));
  const x = best.reduce((n, s) => n + s[0], 0) / best.length, y = best.reduce((n, s) => n + s[1], 0) / best.length;
  return { x, y, r, many: best.length, of: spots.length };
}
