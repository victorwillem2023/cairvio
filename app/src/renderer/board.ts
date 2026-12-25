import type { Advice, Card, CardKey, CardList, Linked, PartCards, SessionInfo, Start } from '../shared/types';

/** What a card goes by here. Two parts of a group can both have a card 12. */
export const keyOf = (card: Card): CardKey => card.key ?? card.number;
/** The cards of all parts together, each with the part it is of. The project on top keeps its plain numbers, as Cairvio's own answers do. */
export function together(parts: PartCards[]): Card[] {
  return parts.flatMap(({ part, list }) => {
    if (!list.ok) return [];
    const { name, path, repo } = part;
    const under = part.root ? null : part.key ?? name;
    return list.cards.map((c) => ({ ...c, part: { name, path, repo, ...(under && !part.key ? { loose: true as const } : {}) }, ...(under ? { key: `${under}#${c.number}`, ...(c.needs ? { needs: c.needs.map((n) => (typeof n === 'number' ? `${under}#${n}` : n)) } : {}) } : {}) }));
  });
}
/** How many cards are not done yet. */
export const openCards = (cards: Card[]) => cards.filter((c) => c.column?.toLowerCase() !== 'done').length;
/** Only the cards of one part. What comes first stays as it is for the whole group. */
export function only(board: Board, path: string): Board {
  const of = (spots: Spot[]) => spots.filter((s) => s.card.part?.path === path);
  return { ...board, next: of(board.next), doing: of(board.doing), check: of(board.check), blocked: of(board.blocked), later: of(board.later) };
}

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
  const title = (n: CardKey) => cards.find((c) => keyOf(c) === n)?.title ?? `card ${n}`;
  const sessionOf = (card: Card) => sessions.find((s) => s.card === card.number && (!card.part || s.project === card.part.path));
  const free: Card[] = [];
  for (const card of cards) {
    const session = sessionOf(card);
    const at = session && session.state !== 'quiet' ? 'doing' : COLUMNS.get(card.column?.toLowerCase() ?? '');
    if (!at) free.push(card);
    else if (at !== 'done') board[at].push({ card, reasons: [], ...(session ? { session } : {}) });
  }

  const spot = (card: Card, more: Partial<Spot> = {}): Spot => {
    const session = sessionOf(card);
    return { card, reasons: [], ...(session ? { session } : {}), ...more };
  };
  const take = (n: CardKey) => { const i = free.findIndex((c) => keyOf(c) === n); return i < 0 ? undefined : free.splice(i, 1)[0]; };
  for (const o of advice?.order ?? []) {
    const card = take(o.number);
    if (!card) continue;
    const tag = o.after ? `After “${cards.some((c) => keyOf(c) === o.after) || typeof o.after === 'number' ? title(o.after) : o.after}”` : advice!.unlocked.includes(o.number) ? 'Just came free' : undefined;
    board.next.push(spot(card, { reasons: o.reasons, ...(tag ? { tag } : {}) }));
  }
  for (const n of advice?.urgent ?? []) {
    const card = take(n);
    if (card) board.next.push(spot(card, { reasons: ['Bug', 'High value'], tag: 'Urgent, outside your goal' }));
  }
  // a part that isn't in the order is offered as it stands on its own board
  for (const card of free.filter((c) => (!advice || c.part?.loose) && c.column?.toLowerCase() === 'ready')) board.next.push(spot(take(keyOf(card))!));

  /** Why a card can't start yet, or that it just can. */
  const why = (card: Card): Partial<Spot> => {
    const on = (advice?.waits[keyOf(card)] ?? card.needs ?? []).find((n) => cards.some((c) => keyOf(c) === n && c.column?.toLowerCase() !== 'done'));
    const away = advice?.elsewhere[keyOf(card)];
    if (on) return { tag: `Waits for “${title(on)}”` };
    if (away) return { tag: `Waits for ${away}` };
    return advice?.unlocked.includes(keyOf(card)) ? { tag: 'Just came free' } : {};
  };
  for (const b of board.blocked) Object.assign(b, why(b.card));
  board.later = free.map((card) => spot(card, why(card))).sort((x, y) => Number(y.tag === 'Just came free') - Number(x.tag === 'Just came free'));
  if (advice) point(board, advice);
  return board;
}

function point(board: Board, advice: Advice) {
  const full = advice.places ? Math.max(advice.places.taken, board.doing.length ? 1 : 0) >= advice.places.of : false;
  const ranked = (s: Spot) => advice.order.find((o) => o.number === keyOf(s.card));
  const fits = (s: Spot) => { const r = ranked(s); return Boolean(r && !r.after && (!advice.start || advice.start.includes(r.number))); };
  const first = board.next.find(fits);
  if (first && !full) {
    const equal = ranked(first)!.equal ? board.next.filter((s) => fits(s) && ranked(s)!.equal) : [first];
    for (const s of equal) { s.glow = 'start'; s.tag = equal.length > 1 ? 'Equally good, you choose' : 'Start here'; }
    return;
  }
  const blocker = board.next.map((s) => ranked(s)?.after).find(Boolean);
  const stuck = blocker !== undefined || advice.start?.length === 0;
  const finish = board.doing.find((s) => s.session?.state === 'needs-you' && !s.session.closed) ?? (full ? undefined : board.doing.find((s) => keyOf(s.card) === blocker)) ?? (full || stuck ? board.doing[0] : undefined);
  if (!finish) return;
  finish.glow = 'finish';
  finish.tag = 'Finish this first';
  board.guide = full ? `All ${advice.places!.of} places are taken, so finish one before you start another.` : 'The next cards change the same files as the work that is running, so finish that first.';
}

/** The cards that can start together now, best first: none when it is only one. `doing`: everything that runs, also of parts that aren't shown. */
export function sideBySide(board: Board, advice: Advice | null, doing: Spot[] = board.doing): Spot[] {
  // work that was just started isn't in Cairvio's answer yet: it takes a place, and nothing compared it with these unless it was one of them
  const fresh = doing.filter((s) => s.session && !COLUMNS.has(s.card.column?.toLowerCase() ?? ''));
  if (fresh.some((s) => !advice?.beside?.includes(keyOf(s.card)))) return [];
  const free = advice?.places ? advice.places.of - Math.max(advice.places.taken, doing.length) : Infinity;
  const all = board.next.filter((s) => !s.session && advice?.beside?.includes(keyOf(s.card))).slice(0, Math.max(0, free));
  return all.length > 1 ? all : [];
}

/** Whether the board covers more than this project, and the project whose Cairvio says what comes first: it plans for its parts too. */
export function groupOf(project: string, linked: Linked[] | null, whole: boolean): { group: boolean; top: string } {
  const mine = linked?.find((l) => l.path === project);
  // a part its app doesn't plan for has an order of its own
  const group = (linked?.filter((l) => l.path).length ?? 0) > 1 && (whole || Boolean(mine?.root || mine?.key));
  return { group, top: (group && linked!.find((l) => l.root)?.path) || project };
}

/** The cards a project started with. One that other work did too is done with it. `next`: the one to start now, which waits until the ones before it are committed. */
export function firstCards(start: Start, sessions: SessionInfo[]) {
  const cards = (start.cards ?? []).map((c, i) => { const session = sessions.find((s) => s.id === c.session); return { ...c, i, session, done: !!session?.stages.includes('commit') || (!c.session && !!c.covered) }; });
  const half = cards.find((c) => c.session && !c.done);
  return { cards, half, next: half ? undefined : cards.find((c) => !c.session && !c.done) };
}

/** The first cards still count: until they are all built, and only as long as the board is on this computer or can't be read. */
export const planned = (start: Start | undefined, list: CardList | null, sessions: SessionInfo[]): start is Start => !!start?.cards && (!list?.ok || (!!list.here && firstCards(start, sessions).cards.some((c) => !c.done)));
