// Cards moved to another repo's board (board --move-to), for a part split off into a repo of its own: each card made again
// there with its labels and column and a "Moved from" line, the old one closed with where it went and taken off this board,
// and the dependency lines on both boards rewritten so each still names the same card (lib/cardgraph.mjs mapDepends).
// Comments stay on the old card, one click away. All GitHub calls go through lib/board.mjs with the runner passed in.
import { BoardError, adoptCard, boardCache, checkBoard, closeCard, createCard, rawCards, readCard, removeFromBoard, repoProjects, writeBody } from './board.mjs';
import { mapDepends, mapRefs } from './cardgraph.mjs';
import { inMode } from './standalone.mjs';

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/**
 * A card's text with its dependency lines naming the same cards after the move. `before`/`after`: the repo the card is in
 * before and after (a moved card: from, to); `moved`: Map of old number (in `from`) to new number (in `to`). A card that
 * did not change place keeps its own spelling. `whole`: every card the text names, not only its dependency lines (a moved
 * card: each bare "#12" in it meant this repo's card).
 */
export function relink(body, { before, after, from, to, moved, whole = false }) {
  return (whole ? mapRefs : mapDepends)(body, ({ repo, n }) => {
    const was = repo ?? before;
    const [r, k] = same(was, from) && moved.has(n) ? [to, moved.get(n)] : [was, n];
    if (same(r, was) && k === n && same(before, after)) return null;
    return same(r, after) ? `#${k}` : `${r}#${k}`;
  });
}

/** The board the cards go to: `project` given (a board of the repo's owner), else the one board linked to that repo, whoever owns it. */
export function targetBoard(board, run, to, project) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(to ?? '')) throw new BoardError('Say which repo, as owner/name: --move-to owner/name 12,14.');
  if (same(to, board.repo)) throw new BoardError(`The cards are on ${to} already.`);
  const near = (board.linked ?? []).find((r) => r.repo && same(r.repo, to));
  if (near?.use === 'cairvio') return { ...board, use: 'cairvio', at: near.absPath, repo: to, owner: to.split('/')[0], project: 'on this computer', types: [] };
  let number = Number(project) || null, owner = to.split('/')[0];
  if (!number) {
    const boards = repoProjects(run, to);
    if (boards.length !== 1) throw new BoardError(boards.length ? `${to} has ${boards.length} boards (${boards.map((b) => `${b.number} ${b.title}`).join(', ')}): say which with --project <number>.` : inMode`${to} has no board linked yet: make it there (npm run board -- --init), or say its number with --project <number>.`);
    ({ number, owner } = boards[0]);
  }
  return { ...board, use: 'github', at: undefined, repo: to, owner, project: number, types: [] };
}

const movedLine = (from, n) => `Moved from ${from}#${n}.`;

/**
 * What would move (`go` false) or what moved: { board, cards: [{ number, title, column, to? }], skipped: [{ number, why }],
 * relinked: [where] }. A card goes to the column of the same name on the other board, else its first. Safe to run again after
 * a stop: a card made there already is found by its "Moved from" line and used, never made twice.
 */
export function moveCards(board, run, { to, numbers, project, go = false }) {
  const tb0 = targetBoard(board, run, to, project);
  const have = checkBoard({ ...tb0, labels: {} }, run).columns;
  const tb = { ...tb0, columns: have };
  // open cards only (the ones a run made are open, and only open cards are rewritten): well under gh's 1000 a list
  const there = rawCards(tb, run, { state: 'open' });
  const cards = [], skipped = [];
  for (const n of [...new Set(numbers)]) {
    const c = readCard(board, run, n);
    // closed: left, unless a run that stopped closed it after making it there (then only taking it off this board is left)
    const finish = String(c.state).toLowerCase() !== 'open' && there.some((t) => t.body.includes(movedLine(board.repo, n)));
    if (String(c.state).toLowerCase() !== 'open' && !finish) skipped.push({ number: n, why: 'closed already' });
    else cards.push({ ...c, column: have.includes(c.column) ? c.column : have[0], was: c.column, finish });
  }
  if (!go || !cards.length) return { board: tb.project, cards, skipped, relinked: [] };
  const moved = new Map(), made = [], cache = boardCache(), relinked = [];
  const step = (what, fn) => {
    try { return fn(); } catch (e) {
      const done = made.map((m) => `#${m.number} -> ${to}#${m.to}`).join(', ');
      throw new BoardError(`${e.message} (while ${what}${done ? `; made there so far: ${done}` : ''}). The same command with --go again carries on: a card made there already is found, never made twice.`);
    }
  };
  for (const c of cards) {
    const again = there.find((t) => t.body.includes(movedLine(board.repo, c.number)));
    // its links right from the start: this board's cards that stay (or move later) named with this repo, as they are until then
    const body = `${relink(c.body ?? '', { before: board.repo, after: to, from: board.repo, to, moved, whole: true }).replace(/\s*$/, '')}\n\n${movedLine(board.repo, c.number)}\n`;
    const n = again ? step(`putting ${to}#${again.number} on its board`, () => adoptCard(tb, run, again.number, { column: c.column }, cache)).number
      : step(`making #${c.number} there`, () => createCard(tb, run, { title: c.title, body, labels: c.labels, column: c.column }, cache).number);
    moved.set(c.number, n);
    made.push({ ...c, to: n, body: again ? again.body : body });
  }
  const rewrite = (b, list, before, after) => {
    for (const c of list) {
      const next = relink(c.body, { before, after, from: board.repo, to, moved });
      if (next !== c.body) { step(`writing the links of ${b.repo}#${c.number}`, () => writeBody(b, run, c.number, next)); relinked.push(`${b.repo}#${c.number}`); }
    }
  };
  // the moved cards (a link to a card made after them), the cards that stayed, then the ones the other board had already
  rewrite(tb, made.map((m) => ({ number: m.to, body: m.body })), to, to);
  rewrite(board, step('reading the cards', () => rawCards(board, run, { state: 'open' })).filter((c) => !moved.has(c.number)), board.repo, board.repo);
  rewrite(tb, there.filter((c) => ![...moved.values()].includes(c.number)), to, to);
  const offCache = boardCache();
  for (const m of made) {
    if (!m.finish) step(`closing #${m.number}`, () => closeCard(board, run, m.number, `Moved to ${to}#${m.to}.`));
    step(`taking #${m.number} off this board`, () => {
      try { removeFromBoard(board, run, m.number, offCache); } catch (e) { if (!/is not on the board/.test(e.message)) throw e; }
    });
  }
  return { board: tb.project, cards: made, skipped, relinked };
}
