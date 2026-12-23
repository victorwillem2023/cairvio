// Cairvio's own board: the cards of a project in one SQLite file in Cairvio's folder on this computer, beside the plan history
// (lib/history-id.mjs), never in the repo. No account, no network. lib/board.mjs hands its work to this file when the project's
// board is "cairvio" (lib/boarduse.mjs), with the same names and answers as for GitHub. Several agents may write at once: each
// change is one transaction that waits its turn.
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BoardError } from './board-error.mjs';
import { resolveHistoryTarget } from './history-id.mjs';
import { chooseBoard, chosenBoard } from './boarduse.mjs';
import { cmd, standalone } from './standalone.mjs';

const VERSION = 1;
const DONE = 'Done';
const SCHEMA = `
  CREATE TABLE cards (
    number INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('open', 'closed')),
    column_name TEXT,
    labels TEXT NOT NULL,
    author TEXT,
    source_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    closed_at TEXT
  );
  CREATE TABLE comments (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    card INTEGER NOT NULL REFERENCES cards(number),
    body TEXT NOT NULL,
    author TEXT,
    source_url TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX comments_card ON comments(card, seq);
  CREATE TABLE elsewhere (ref TEXT PRIMARY KEY, state TEXT NOT NULL, closed_at TEXT, read_at INTEGER NOT NULL);
  CREATE TABLE facts (name TEXT PRIMARY KEY, value TEXT NOT NULL);
`;
const TABLES = {
  cards: ['number', 'title', 'body', 'state', 'column_name', 'labels', 'author', 'source_url', 'created_at', 'updated_at', 'closed_at'],
  comments: ['id', 'card', 'body', 'author', 'source_url', 'created_at'],
};

const projectOf = (board) => {
  const at = board?.at ?? standalone?.projectRoot;
  if (!at) throw new BoardError('No project to read the cards of.');
  return at;
};

/** Where the cards of a project are: { file, folder }; both null when nothing was ever kept for it. */
export function ownBoardFile(project, { home, create = false } = {}) {
  const t = resolveHistoryTarget(project, { home: home ?? standalone?.home, create });
  return { file: t.projectDir ? join(t.projectDir, 'board.sqlite') : null, folder: t.projectDir };
}

export const hasOwnBoard = (project, o) => { const { file } = ownBoardFile(project, o); return Boolean(file && existsSync(file)); };

/** How long a change waits for the changes of others, in ms: turns are not kept in order, so on a slow disk one agent can wait long. */
const WAIT = 60_000;

/** Many read while one writes. Switching a new file to this mode does not wait its turn as other writes do, so it is tried again. */
function useWal(db) {
  const until = Date.now() + WAIT;
  while (db.prepare('PRAGMA journal_mode').get().journal_mode !== 'wal') {
    try { db.exec('PRAGMA journal_mode = WAL;'); } catch (e) {
      if (!/locked|busy/i.test(e.message) || Date.now() > until) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 + Math.random() * 60);
    }
  }
}

function open(board, write) {
  const project = projectOf(board);
  const o = { home: board.home };
  let at = ownBoardFile(project, o);
  if (!at.file || !existsSync(at.file)) {
    if (!write) return null;
    at = ownBoardFile(project, { ...o, create: true });
    mkdirSync(at.folder, { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(at.file, { readOnly: !write });
  try {
    db.exec(`PRAGMA busy_timeout = ${WAIT}; PRAGMA foreign_keys = ON;`);
    if (write) useWal(db);
    let version = db.prepare('PRAGMA user_version').get().user_version;
    if (write && version === 0) {
      db.exec('BEGIN IMMEDIATE');
      try {
        // another agent may have made it while this one waited
        version = db.prepare('PRAGMA user_version').get().user_version;
        if (version === 0) { db.exec(`${SCHEMA}; PRAGMA user_version = ${VERSION};`); version = VERSION; }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
    if (version === 0) { db.close(); return null; }
    if (version > VERSION) throw new BoardError('These cards were written by a newer Cairvio: update Cairvio first.');
  } catch (e) { db.close(); throw e; }
  return { db, at };
}

function reading(board, none, fn) {
  const s = open(board, false);
  if (!s) return none;
  // one moment for everything that is read
  try { s.db.exec('BEGIN'); return fn(s.db); } finally { try { s.db.exec('COMMIT'); } catch { /* nothing was begun */ } s.db.close(); }
}

function writing(board, fn, { copied = false } = {}) {
  const s = open(board, true);
  try {
    s.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn(s.db);
      if (!copied) fact(s.db, 'changed', '1');
      s.db.exec('COMMIT');
      return out;
    } catch (e) { s.db.exec('ROLLBACK'); throw e; }
  } finally { s.db.close(); }
}

const now = () => new Date().toISOString();
const fact = (db, name, value) => db.prepare('INSERT INTO facts (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value').run(name, String(value));
const factOf = (db, name) => db.prepare('SELECT value FROM facts WHERE name = ?').get(name)?.value ?? null;
const rowOf = (db, n) => {
  const r = db.prepare('SELECT * FROM cards WHERE number = ?').get(Number(n));
  if (!r) throw new BoardError(`There is no card #${n} on this board.`);
  return r;
};
const labelsOf = (r) => JSON.parse(r.labels);
const cardOf = (r) => ({ number: r.number, title: r.title, body: r.body, state: r.state, labels: labelsOf(r), column: r.column_name, createdAt: r.created_at, updatedAt: r.updated_at, closedAt: r.closed_at });

function change(db, n, fields) {
  rowOf(db, n);
  const names = Object.keys(fields);
  db.prepare(`UPDATE cards SET ${names.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE number = ?`).run(...Object.values(fields), now(), Number(n));
}
function say(db, n, text) {
  rowOf(db, n);
  const at = now();
  const next = (db.prepare("SELECT max(CAST(substr(id, 5) AS INTEGER)) AS n FROM comments WHERE id LIKE 'own-%'").get().n ?? 0) + 1;
  db.prepare('INSERT INTO comments (id, card, body, author, source_url, created_at) VALUES (?, ?, ?, NULL, NULL, ?)').run(`own-${next}`, Number(n), String(text), at);
  db.prepare('UPDATE cards SET updated_at = ? WHERE number = ?').run(at, Number(n));
  return { url: null, commentId: `own-${next}` };
}
/** A card in Done is closed, and one that leaves Done is open again, as GitHub's board does it. */
const place = (r, column) => ({ column_name: column, ...(column === DONE ? { state: 'closed', closed_at: r.closed_at ?? now() } : { state: 'open', closed_at: null }) });

export function createCard(board, { title, body = '', labels = [], column }) {
  // from here on this is the project's board, also when it gets a repo on GitHub later. Kept first: if it cannot be, no card is made
  const project = projectOf(board);
  if (board.unsure) throw new BoardError(`The code of ${board.repo.replace(/^local\//, '')} is on GitHub, and nobody chose yet where its cards live. Ask the owner, then in ${project}: ${cmd('board --use cairvio')} (on this computer) or ${cmd('board --use github')}.`);
  if (!chosenBoard(project)) chooseBoard(project, 'cairvio', board.repo);
  const n = writing(board, (db) => {
    const n = Math.max(Number(factOf(db, 'last') ?? 0), db.prepare('SELECT max(number) AS n FROM cards').get().n ?? 0) + 1;
    const at = now(), p = place({ closed_at: null }, column);
    db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)').run(n, String(title), String(body), p.state, column, JSON.stringify([...new Set(labels)]), at, at, p.closed_at);
    fact(db, 'last', n);
    return n;
  });
  return { number: n, url: 'on this computer', itemId: String(n) };
}

/** `fields`: { title, body, add, remove, column } (labels to add and take off), or a function that gives them for the card as it is
 *  at that moment, so two agents changing one card never lose each other's change. Returns the fields. */
export const editCard = (board, n, fields) => writing(board, (db) => {
  const r = rowOf(db, n);
  const given = typeof fields === 'function' ? fields(cardOf(r)) : fields;
  const { title, body, add = [], remove = [], column } = given;
  change(db, n, {
    ...(title === undefined ? {} : { title: String(title) }),
    ...(body === undefined ? {} : { body: String(body) }),
    ...(add.length || remove.length ? { labels: JSON.stringify([...new Set([...labelsOf(r).filter((l) => !remove.includes(l)), ...add])]) } : {}),
    ...(column === undefined ? {} : column === null ? { column_name: null } : place(r, column)),
  });
  return given;
});

export const commentCard = (board, n, text) => writing(board, (db) => say(db, n, text));

export const blockCard = (board, n, column, text) => writing(board, (db) => { change(db, n, place(rowOf(db, n), column)); say(db, n, text); });

export const closeCard = (board, n, reason) => writing(board, (db) => {
  const r = rowOf(db, n);
  if (reason) say(db, n, reason);
  change(db, n, { state: 'closed', closed_at: r.closed_at ?? now(), column_name: r.column_name === null ? null : DONE });
});

export function readCard(board, n) {
  const r = reading(board, null, (db) => rowOf(db, n));
  if (!r) throw new BoardError(`There is no card #${n} on this board.`);
  const { number, title, body, state, labels, column, closedAt } = cardOf(r);
  return { number, title, body, state, url: r.source_url ? `On this computer, copied from ${r.source_url}` : 'On this computer', labels, column, closedAt };
}

export const listCards = (board) => reading(board, [], (db) => db.prepare('SELECT * FROM cards ORDER BY number DESC').all().map(cardOf));

const commentOf = (c) => ({ id: c.id, body: c.body, author: c.author, createdAt: c.created_at, url: c.source_url });
export const readComments = (board, n) => reading(board, [], (db) => { rowOf(db, n); return db.prepare('SELECT * FROM comments WHERE card = ? ORDER BY seq').all(Number(n)).map(commentOf); });

/** The cards with these exact words in a comment: [{ number, title, comments }]. */
export const cardsSaying = (board, words) => reading(board, [], (db) => db.prepare('SELECT DISTINCT c.number, c.title FROM cards c JOIN comments m ON m.card = c.number WHERE instr(lower(m.body), lower(?)) > 0 ORDER BY c.number DESC').all(words)
  .map((c) => ({ ...c, comments: db.prepare('SELECT * FROM comments WHERE card = ? ORDER BY seq').all(c.number).map(commentOf) })));

/** Every word must be in the title, the text or a comment; cards with more of them in the title first, then the newest. */
export function searchCards(board, words, most = 20) {
  const all = words.toLowerCase().split(/[\s"]+/).filter(Boolean);
  if (!all.length) return [];
  return reading(board, [], (db) => {
    const said = new Map(db.prepare("SELECT card, group_concat(body, char(10)) AS text FROM comments GROUP BY card").all().map((r) => [r.card, r.text.toLowerCase()]));
    return db.prepare('SELECT * FROM cards').all().map((r) => {
      const title = r.title.toLowerCase(), rest = `${r.body.toLowerCase()}\n${said.get(r.number) ?? ''}`;
      return { r, inTitle: all.filter((w) => title.includes(w)).length, found: all.every((w) => title.includes(w) || rest.includes(w)) };
    }).filter((x) => x.found).sort((a, b) => b.inTitle - a.inTitle || b.r.number - a.r.number).slice(0, most)
      .map(({ r }) => ({ number: r.number, title: r.title, state: r.state, column: r.column_name }));
  });
}

/** What is known of a card on another board, kept so a board that cannot be reached is not asked again and again. */
export const knownElsewhere = (board, ref) => reading(board, null, (db) => { const r = db.prepare('SELECT * FROM elsewhere WHERE ref = ?').get(ref); return r ? { state: r.state, closedAt: r.closed_at, readAt: r.read_at } : null; });
export const keepElsewhere = (board, found) => { if (found.length) writing(board, (db) => { for (const f of found) db.prepare('INSERT INTO elsewhere VALUES (?, ?, ?, ?) ON CONFLICT(ref) DO UPDATE SET state = excluded.state, closed_at = excluded.closed_at, read_at = excluded.read_at').run(f.ref, f.state, f.closedAt ?? null, f.readAt ?? Date.now()); }, { copied: true }); };

/** Everything on the board as plain rows, for a copy, a comparison and a backup. */
export const allRows = (board) => reading(board, { cards: [], comments: [], last: 0, changed: false, copied: null }, (db) => ({
  cards: db.prepare(`SELECT ${TABLES.cards.join(', ')} FROM cards ORDER BY number`).all().map((r) => ({ ...r })),
  comments: db.prepare(`SELECT ${TABLES.comments.join(', ')} FROM comments ORDER BY seq`).all().map((r) => ({ ...r })),
  last: Number(factOf(db, 'last') ?? 0), changed: factOf(db, 'changed') === '1', copied: factOf(db, 'copied'),
}));

/** Puts these rows in place of what is there. Refused when cards were made or changed here, unless `force`. `copied`: where from, kept with it. */
export const putRows = (board, { cards, comments, last }, { copied = null, changed = false, force = false } = {}) => writing(board, (db) => {
  if (!force && factOf(db, 'changed') === '1') throw new BoardError('Cards were made or changed on this board, and they would be lost: nothing was copied over them.');
  db.exec('DELETE FROM comments; DELETE FROM cards;');
  const insert = (table) => { const names = TABLES[table]; const q = db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`); return (r) => q.run(...names.map((k) => r[k] ?? null)); };
  cards.forEach(insert('cards'));
  comments.forEach(insert('comments'));
  fact(db, 'last', Math.max(Number(last) || 0, ...cards.map((c) => c.number), 0));
  fact(db, 'changed', changed ? '1' : '0');
  if (copied) fact(db, 'copied', copied);
}, { copied: true });
