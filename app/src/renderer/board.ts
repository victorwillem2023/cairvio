import type { Advice, Card, SessionInfo } from '../shared/types';

export interface Spot {
  card: Card;
  session?: SessionInfo;
  /** The one card to look at: green to start it, amber to finish it first. */
  glow?: 'start' | 'finish';
  tag?: string;
  reasons: string[];
}

export interface Board { next: Spot[]; doing: Spot[]; check: Spot[]; blocked: Spot[]; later: Spot[]; guide?: string }

const COLUMNS = new Map<string, 'doing' | 'check' | 'blocked' | 'done'>([['in progress', 'doing'], ['waiting for your check', 'check'], ['blocked', 'blocked'], ['done', 'done']]);

/** Puts every card in its column, in Cairvio's order, and points at one thing to do now. */
export function layBoard(cards: Card[], advice: Advice | null, sessions: SessionInfo[]): Board {
  const board: Board = { next: [], doing: [], check: [], blocked: [], later: [] };
  const title = (n: number) => cards.find((c) => c.number === n)?.title ?? `card ${n}`;
  const free: Card[] = [];
  for (const card of cards) {
    const session = sessions.find((s) => s.card === card.number);
    const at = session && session.state !== 'quiet' ? 'doing' : COLUMNS.get(card.column?.toLowerCase() ?? '');
    if (!at) free.push(card);
    else if (at !== 'done') board[at].push({ card, reasons: [], ...(session ? { session } : {}) });
  }

  const spot = (card: Card, more: Partial<Spot> = {}): Spot => {
    const session = sessions.find((s) => s.card === card.number);
    return { card, reasons: [], ...(session ? { session } : {}), ...more };
  };
  const take = (n: number) => { const i = free.findIndex((c) => c.number === n); return i < 0 ? undefined : free.splice(i, 1)[0]; };
  for (const o of advice?.order ?? []) {
    const card = take(o.number);
    if (!card) continue;
    const tag = o.after ? `After “${typeof o.after === 'number' ? title(o.after) : o.after}”` : advice!.unlocked.includes(o.number) ? 'Just came free' : undefined;
    board.next.push(spot(card, { reasons: o.reasons, ...(tag ? { tag } : {}) }));
  }
  for (const n of advice?.urgent ?? []) {
    const card = take(n);
    if (card) board.next.push(spot(card, { reasons: ['Bug', 'High value'], tag: 'Urgent, outside your goal' }));
  }
  if (!advice) for (const card of free.filter((c) => c.column?.toLowerCase() === 'ready')) board.next.push(spot(take(card.number)!));

  /** Why a card can't start yet, or that it just can. */
  const why = (card: Card): Partial<Spot> => {
    const on = (advice?.waits[card.number] ?? card.needs ?? []).find((n) => cards.some((c) => c.number === n && c.column?.toLowerCase() !== 'done'));
    const away = advice?.elsewhere[card.number];
    if (on) return { tag: `Waits for “${title(on)}”` };
    if (away) return { tag: `Waits for ${away}` };
    return advice?.unlocked.includes(card.number) ? { tag: 'Just came free' } : {};
  };
  for (const b of board.blocked) Object.assign(b, why(b.card));
  board.later = free.map((card) => spot(card, why(card))).sort((x, y) => Number(y.tag === 'Just came free') - Number(x.tag === 'Just came free'));
  if (advice) point(board, advice);
  return board;
}

function point(board: Board, advice: Advice) {
  const full = advice.places ? Math.max(advice.places.taken, board.doing.length ? 1 : 0) >= advice.places.of : false;
  const ranked = (s: Spot) => advice.order.find((o) => o.number === s.card.number);
  const fits = (s: Spot) => { const r = ranked(s); return Boolean(r && !r.after && (!advice.start || advice.start.includes(r.number))); };
  const first = board.next.find(fits);
  if (first && !full) {
    const equal = ranked(first)!.equal ? board.next.filter((s) => fits(s) && ranked(s)!.equal) : [first];
    for (const s of equal) { s.glow = 'start'; s.tag = equal.length > 1 ? 'Equally good, you choose' : 'Start here'; }
    return;
  }
  const blocker = board.next.map((s) => ranked(s)?.after).find(Boolean);
  const stuck = blocker !== undefined || advice.start?.length === 0;
  const finish = board.doing.find((s) => s.session?.state === 'needs-you') ?? (full ? undefined : board.doing.find((s) => s.card.number === blocker)) ?? (full || stuck ? board.doing[0] : undefined);
  if (!finish) return;
  finish.glow = 'finish';
  finish.tag = 'Finish this first';
  board.guide = full ? `All ${advice.places!.of} places are taken, so finish one before you start another.` : 'The next cards change the same files as the work that is running, so finish that first.';
}
