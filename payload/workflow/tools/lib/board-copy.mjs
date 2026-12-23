// Cards from one place to another: a project's GitHub cards copied to Cairvio's own board with the same numbers (board
// --copy-from github), both sides compared (--compare github), and the own board to a file and back (--export, --restore), for a
// backup. Copying only reads on GitHub: nothing there changes. GitHub is read through the runner passed in, page by page, so no
// card is left out of a long list.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { allRows, putRows } from './board-own.mjs';
import { chooseBoard, chosenBoard } from './boarduse.mjs';
import { BoardError, ghJson } from './board.mjs';

const PAGE = 100;
function pages(run, what, path) {
  const out = [];
  for (let page = 1; ; page++) {
    const got = ghJson(run, what, ['api', `${path}${path.includes('?') ? '&' : '?'}per_page=${PAGE}&page=${page}`]);
    if (!Array.isArray(got)) throw new BoardError(`GitHub gave something else than a list while ${what}.`);
    out.push(...got);
    if (got.length < PAGE) return out;
  }
}
const oldestFirst = 'sort=created&direction=asc';

/** Everything on a project's GitHub board, as rows for the own board. A pull request is no card, but its number is taken too. */
export function fromGithub(board, run) {
  const issues = pages(run, 'reading the cards', `repos/${board.repo}/issues?state=all&${oldestFirst}`);
  const cards = issues.filter((i) => !i.pull_request);
  const numbers = new Set(cards.map((c) => c.number));
  const said = pages(run, 'reading the comments', `repos/${board.repo}/issues/comments?${oldestFirst}`);
  const columns = new Map();
  if (Number(board.project) > 0) {
    const limit = Math.max(10_000, issues.length * 2);
    const { items = [], totalCount } = ghJson(run, 'reading the columns', ['project', 'item-list', String(board.project), '--owner', board.owner, '--limit', String(limit), '--format', 'json']);
    if (totalCount > items.length) throw new BoardError(`GitHub gave ${items.length} of the board's ${totalCount} cards: nothing was copied.`);
    const field = board.field ?? 'Status';
    const key = field[0].toLowerCase() + field.slice(1);
    for (const i of items) if (i.content?.type === 'Issue' && `/${i.content.repository}`.toLowerCase().endsWith(`/${board.repo}`.toLowerCase())) columns.set(i.content.number, i[key] ?? null);
  }
  return {
    last: Math.max(0, ...issues.map((i) => i.number)),
    cards: cards.map((c) => ({
      number: c.number, title: c.title, body: c.body ?? '', state: c.state === 'open' ? 'open' : 'closed', column_name: columns.get(c.number) ?? null,
      labels: JSON.stringify(c.labels.map((l) => (typeof l === 'string' ? l : l.name))), author: c.user?.login ?? null, source_url: c.html_url,
      created_at: c.created_at, updated_at: c.updated_at, closed_at: c.closed_at,
    })),
    comments: said.flatMap((c) => {
      const card = Number(/\/issues\/(\d+)$/.exec(c.issue_url)?.[1]);
      return numbers.has(card) ? [{ id: `issuecomment-${c.id}`, card, body: c.body ?? '', author: c.user?.login ?? null, source_url: c.html_url, created_at: c.created_at }] : [];
    }),
  };
}

const PARTS = { title: 'title', body: 'text', state: 'open or closed', column_name: 'column', labels: 'labels', created_at: 'date made', closed_at: 'date closed' };
const inOrder = (k, v) => (k === 'labels' ? JSON.stringify(JSON.parse(v).sort()) : v ?? null);

/** What differs between two sets of rows: [{ number, what: [words] }], by card. */
export function differences(there, here) {
  const byCard = (rows) => { const m = new Map(); for (const c of rows.comments) m.set(c.card, [...(m.get(c.card) ?? []), `${c.id}\n${c.body}`]); return m; };
  const a = new Map(there.cards.map((c) => [c.number, c])), b = new Map(here.cards.map((c) => [c.number, c]));
  const saidA = byCard(there), saidB = byCard(here), out = [];
  for (const n of [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x - y)) {
    if (!a.has(n)) { out.push({ number: n, what: ['only here'] }); continue; }
    if (!b.has(n)) { out.push({ number: n, what: ['only on GitHub'] }); continue; }
    const what = Object.keys(PARTS).filter((k) => inOrder(k, a.get(n)[k]) !== inOrder(k, b.get(n)[k])).map((k) => PARTS[k]);
    if (JSON.stringify((saidA.get(n) ?? []).sort()) !== JSON.stringify((saidB.get(n) ?? []).sort())) what.push('comments');
    if (what.length) out.push({ number: n, what });
  }
  return out;
}

/** How many there are, for the lines a person reads. */
export function counts({ cards, comments }) {
  const columns = new Map();
  for (const c of cards.filter((x) => x.state === 'open')) columns.set(c.column_name ?? 'on no column', (columns.get(c.column_name ?? 'on no column') ?? 0) + 1);
  return { cards: cards.length, open: cards.filter((c) => c.state === 'open').length, comments: comments.length, columns: [...columns] };
}

/** Copies the GitHub cards to the own board and reads them back: { there, different }. */
export function copyFromGithub(board, run) {
  const there = fromGithub(board, run);
  putRows(board, there, { copied: `github ${board.repo} ${new Date().toISOString()}` });
  return { there, different: differences(there, allRows(board)) };
}

const FORMAT = 'cairvio-board-export';
const sum = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');

/** `inUse`: the project works on this board; `name`: what its cards go by. A restore on another computer goes on with both. */
export function exportBoard(board, outFile, { inUse = false } = {}) {
  const { cards, comments, last, copied } = allRows(board);
  const data = { cards, comments, last, copied, inUse, name: chosenBoard(board.at)?.name ?? board.repo ?? null };
  const file = resolve(outFile), next = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(next, `${JSON.stringify({ format: FORMAT, formatVersion: 1, exportedAt: new Date().toISOString(), checksum: sum(data), data }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  renameSync(next, file);
  return { file, ...counts(data) };
}

/** Puts a backup back: its counts, and `inUse`: whether the project works on this board now. `using`: it does already, chosen or not. */
export function restoreBoard(board, inFile, { force = false, using = false } = {}) {
  let b;
  try { b = JSON.parse(readFileSync(resolve(inFile), 'utf8')); } catch (e) { throw new BoardError(`That backup of the cards cannot be read: ${e.message}`); }
  if (b?.format !== FORMAT || b.formatVersion !== 1 || !Array.isArray(b.data?.cards) || !Array.isArray(b.data?.comments)) throw new BoardError('That file is no backup of a Cairvio board.');
  if (sum(b.data) !== b.checksum) throw new BoardError('That backup was changed or is damaged: nothing was restored.');
  if (!force && allRows(board).cards.length) throw new BoardError('This board has cards already, and they would be lost. To put the backup in their place: the same command with --force.');
  putRows(board, b.data, { copied: b.data.copied, changed: true, force: true });
  const chosen = chosenBoard(board.at);
  // an answer given on this computer stands; without one, what the project did where the backup was made
  const inUse = chosen ? chosen.use === 'cairvio' : using || b.data.inUse === true;
  if (inUse && !chosen) chooseBoard(board.at, 'cairvio', b.data.name ?? board.repo ?? null);
  return { ...counts(b.data), inUse };
}
