// The board as a figure in text (npm run board -- --next and --together, lib/boardtext.mjs): what is in progress, what starts now in
// which session, what waits and why, what comes later, each lane counted and framed, the one to act on heavy; the goal's cards
// marked, a title kept as it is written; nothing to show, no figure; and --next prints it between its two lines, with no page.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { boardBrief, boardColumns, boardText } from '../../payload/workflow/tools/lib/boardtext.mjs';
import { WIDTH } from '../../payload/workflow/tools/lib/textfigure.mjs';

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
type Card = { number: number; title: string; state: string; labels: string[]; column: string | null; body?: string };
const card = (number: number, title: string, labels: string[] = [], column: string | null = 'Backlog', body = ''): Card => ({ number, title, state: 'open', labels, column, body });
/** A lane as the figure frames it: its title in the top edge, each line padded to the width; heavy for the lane to act on. */
const lane = (title: string, lines: string[], heavy = false) => { const [tl, tr, bl, br, h, v] = heavy ? '┏┓┗┛━┃' : '┌┐└┘─│'; return [tl + h + ' ' + title + ' ' + h.repeat(WIDTH - 5 - title.length) + tr, ...lines.map((l) => v + ' ' + l.padEnd(WIDTH - 4) + ' ' + v), bl + h.repeat(WIDTH - 2) + br]; };

describe('the board in text', () => {
  const all = [
    card(1, 'Saved routes list', ['effort: small', 'feature'], 'In progress'),
    card(2, 'Receipt total', ['effort: small', 'bug']),
    card(3, 'Pay by invoice', ['effort: medium', 'feature']),
    card(4, 'Invoice PDF', ['effort: small', 'feature'], 'Backlog', 'Depends on: #3'),
    card(5, 'Dark mode <script>', ['ui']),
    card(6, 'Old idea', [], 'Backlog'),
    card(7, 'Built, to try', [], 'Waiting for your check', 'Depends on: #3'),
    card(8, 'Outside the goal', [], 'Backlog', 'Depends on: #3'),
    card(9, 'Made along the way', ['to sort'], 'Backlog', 'Depends on: #3'),
  ];
  const plan = { limit: 3, count: 1, free: 2, sessions: [[2], [3]], after: [{ card: 5, by: 1, place: 'src/web', running: true }, { card: 7, by: 3, needs: true }, { card: 9, by: 3, needs: true }] };
  it('puts each card in its lane, a session under its command, what waits with why in plain words under it, and the goal marked', () => {
    const d = boardColumns({ ranked: [all[1], all[2], all[4], all[5]], all, plan, goal: [3, 4], types: ['feature', 'bug', 'ui'], repo: 'me/app' })!;
    assert.deepEqual(d.columns.map((c) => c.title), ['In progress', 'Can start', 'Waits', 'Later']);
    assert.deepEqual(d.columns[0].groups[0].cards, [1]);
    assert.deepEqual(d.columns[1].groups.map((g) => [g.command, g.cards]), [['/work 2', [2]], ['/work 3', [3]]]);
    assert.deepEqual(d.columns[2].groups[0].cards, [5, 4]);
    assert.equal(d.cards[5].why, 'After #1 (in progress): both change the same part of the app', 'in plain words in the figure');
    assert.match(String(d.cards[5].full), /#5 after #1 \(in progress\), both change src\/web/, 'the line the commands print, with the folder, kept beside it');
    assert.equal(d.cards[4].why, 'Needs #3 first');
    assert.deepEqual(d.columns[3].groups[0].cards, [6]);
    assert.deepEqual([d.cards[3].goal, d.cards[4].goal, d.cards[2].goal], [true, true, false]);
    assert.deepEqual([d.cards[3].size, d.cards[3].type, d.cards[6].size], ['medium', 'feature', null]);
    assert.equal(d.cards[2].url, 'https://github.com/me/app/issues/2');
    assert.deepEqual(d.links, [{ from: 4, to: 3 }], 'a card built and waiting to be tried, or outside the goal, does not wait');
    assert.match(d.columns[0].sub, /1 of 3 places taken$/);
    const free = boardColumns({ ranked: [all[2]], all, plan: null })!;
    assert.deepEqual(free.columns[2].groups[0].cards, [4, 8], 'with no goal: every card still to start, never one still to sort');
    const text = boardText({ ...d, goal: 'Invoices', offers: ['one session: #2 + #6'] });
    assert.deepEqual(text, ['Goal: Invoices.',
      ...lane('In progress (1) · 1 of 3 places taken', ['#1  Saved routes list   small   feature']),
      // each lane counted first, the one to act on in a heavy frame, a session's cards under its command
      ...lane('Can start (2) · 2 sessions side by side', ['Session 1: /work 2', '#2  Receipt total       small   bug', 'Session 2: /work 3', '#3  Pay by invoice      medium  feature  goal'], true),
      // a title as it is written; why a card waits on a line of its own under it; the columns of one width over all the lanes
      ...lane('Waits (2) · for a card it needs, or for work on the same part', ['#5  Dark mode <script>          ui', '      After #1 (in progress): both change the same part of the app', '#4  Invoice PDF         small   feature  goal', '      Needs #3 first']),
      ...lane('Later (1) · best first', ['#6  Old idea']),
      'Goes together', '- one session: #2 + #6']);
    assert.ok(text.every((l) => [...l].length <= WIDTH), 'no line is wider than the chat shows');
  });
  it('shows availability without a competing recommendation', () => {
    const one = boardText(boardColumns({ ranked: [all[1], all[2]], all: all.slice(0, 3), plan: { limit: 3, count: 1, free: 2, sessions: [[2, 3]], after: [] } })!);
    assert.deepEqual(one.slice(3), lane('Can start (2)', ['One session: /work 2 3', '#2  Receipt total      small', '#3  Pay by invoice     medium'], true));
    const full = boardText(boardColumns({ ranked: [all[1]], all: all.slice(0, 2), plan: { limit: 1, count: 1, free: 0, sessions: [], after: [] } })!);
    assert.deepEqual(full.slice(3, 6), lane('Can start (0)', ['no room: finish or try what is built first']), 'the lane to act on is always there, light when it is empty');
    const long = 'A title that goes on and on for far longer than any lane of the board could ever hold in one row of it';
    const cut = boardText(boardColumns({ ranked: [card(2, long, ['effort: medium', 'feature'])], all: [card(2, long, ['effort: medium', 'feature'])], plan: { limit: 1, count: 0, free: 1, sessions: [[2]], after: [] }, types: ['feature'], goal: [2] })!);
    assert.deepEqual(cut, [...lane('Can start (1)', ['One session: /work 2', '#2  A title that goes on and on for far longer than any l…  medium  feature  goal'], true)], 'a long title is cut, so its size and type still show; an empty lane is left out');
  });
  it('shows a long wait list only in part, and says how much', () => {
    const many = Array.from({ length: 20 }, (_, i) => card(10 + i, 'Waits ' + i, [], 'Backlog', 'Depends on: #2'));
    const d = boardColumns({ ranked: [all[1]], all: [all[1], ...many], startable: ['Backlog'], plan: { limit: 2, count: 0, free: 2, sessions: [[2]], after: [] }, later: 12 })!;
    assert.equal(d.columns[2].groups[0].cards.length, 12);
    assert.match(d.columns[2].sub, /12 of 20 shown/);
    assert.equal(d.columns[2].n, 20, 'the count says every card, not the ones shown');
    const later = boardColumns({ ranked: many.map((c) => ({ ...c, body: '' })), all: many.map((c) => ({ ...c, body: '' })), startable: ['Backlog'], plan: null, later: 12 })!;
    assert.deepEqual([later.columns[3].n, later.columns[3].groups[0].cards.length], [20, 12]);
    assert.match(later.columns[3].sub, /best first \(12 of 20 shown\)/);
    const text = boardText(later);
    assert.deepEqual(text.slice(3), lane('Later (20) · best first (12 of 20 shown)', Array.from({ length: 12 }, (_, i) => '#' + (10 + i) + '  Waits ' + i)), 'the figure counts them all too');
  });
  it('makes no figure when nothing is in progress and nothing can start', () => {
    assert.equal(boardColumns({ ranked: [], all: [{ ...card(9, 'Done'), state: 'closed', column: 'Done' }], plan: null }), null);
  });
});

describe('the board in text from npm run board -- --next', () => {
  const columns = ['Backlog', 'Ready', 'In progress', 'Waiting for your check', 'Done'];
  const board = (cards: unknown[], ...args: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'boardtext '));
    made.push(dir);
    const wfTools = existsSync(resolve(import.meta.dirname, '..', 'tools'))
    ? resolve(import.meta.dirname, '..', 'tools')
    : resolve(import.meta.dirname, '../../payload/workflow/tools');
  cpSync(wfTools, join(dir, 'workflow/tools'), { recursive: true });
    writeFileSync(join(dir, 'workflow/config.json'), JSON.stringify({ roots: ['src'], board: { repo: 'me/app', project: 1, owner: 'me', columns, types: ['feature', 'bug'], wip: 2 } }));
    const gh = join(dir, 'gh.cjs');
    writeFileSync(gh, "const a=process.argv.slice(2);const c=" + JSON.stringify(JSON.stringify(cards)) + ";console.log(a[0]==='issue'&&a[1]==='list'?c:'[]')");
    execFileSync('git', ['init', '-q'], { cwd: dir });
    return { dir, r: spawnSync(process.execPath, ['workflow/tools/board.mjs', '--next', '3', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, WORKFLOW_GH: gh } }) };
  };
  it('keeps recommendations and pairings out of the brief figure', () => {
    const cards = [
      { number: 985, title: 'Router map', column: 'Waiting for your check', body: '' },
      { number: 978, title: 'Place files', column: 'Backlog', body: '' },
      { number: 979, title: 'Read places', column: 'Backlog', body: 'Depends on: #978' },
    ];
    const { r } = board(cards.map(c => ({ ...c, state: 'OPEN', labels: [], projectItems: [{ status: { name: c.column } }] })), '--brief');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const figure = r.stdout.split('figure:\n')[1]?.split('\nend of figure')[0];
    assert.equal(figure, 'To try 1 │ Can start 1 │ Waiting 1', r.stdout);
    assert.ok(figure.length <= WIDTH);
    assert.doesNotMatch(r.stdout, /Goes together|^together, /m);
    assert.deepEqual(boardBrief(null, [card(985, 'Router map', [], 'Waiting for your check')]), []);
  });
  it('goes to the window that has one, and only when the answer shows it', () => {
    const cards = [{ number: 2, title: 'Receipt total', state: 'OPEN', labels: [], projectItems: [{ status: { name: 'Backlog' } }], body: '' }];
    const show = mkdtempSync(join(tmpdir(), 'boardtext show ')), was = process.env.CAIRVIO_SHOW;
    made.push(show);
    process.env.CAIRVIO_SHOW = show;
    try {
      assert.match(board(cards).r.stdout, /^end of figure$/m);
      assert.deepEqual(readdirSync(show), []);
      const { r } = board(cards, '--draw');
      assert.match(r.stdout, /^figure: the window draws it/m, r.stderr);
      assert.doesNotMatch(r.stdout, /end of figure/);
      assert.equal(JSON.parse(readFileSync(join(show, 'figure-board.json'), 'utf8')).cards[2].title, 'Receipt total');
    } finally { if (was === undefined) delete process.env.CAIRVIO_SHOW; else process.env.CAIRVIO_SHOW = was; }
  });
  it('is printed between its two lines for the answer, and no page is written', () => {
    const { dir, r } = board([{ number: 2, title: 'Receipt total', state: 'OPEN', labels: [{ name: 'bug' }, { name: 'effort: small' }], projectItems: [{ status: { name: 'Backlog' } }], body: '' },
      { number: 4, title: 'Invoice PDF', state: 'OPEN', labels: [{ name: 'feature' }], projectItems: [{ status: { name: 'Backlog' } }], body: 'Depends on: #2' }]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const fig = /^figure:\n([\s\S]*?)\nend of figure$/m.exec(r.stdout)?.[1].split('\n');
    assert.ok(fig, r.stdout);
    assert.deepEqual(fig.slice(0, 4), lane('Can start (1)', ['One session: /work 2', '#2  Receipt total  small  bug'], true), r.stdout);
    assert.deepEqual(fig.slice(4, 8), lane('Waits (1) · for a card it needs, or for work on the same part', ['#4  Invoice PDF           feature', '      Needs #2 first']));
    assert.doesNotMatch(r.stdout, /^page:|\.html/m);
    assert.equal(existsSync(join(dir, 'workflow/specs/board.html')), false, 'no page is written');
  });
  it('says in one line that there is no figure when no card is in progress or can start', () => {
    const { r } = board([]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^figure: none, no card is in progress or can start$/m, r.stdout);
  });
});
