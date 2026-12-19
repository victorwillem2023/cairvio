// Cards moved to another repo's board (workflow/tools/lib/cardmove.mjs): a fake gh holding two repos, no network.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { moveCards, relink } from '../../payload/workflow/tools/lib/cardmove.mjs';
import type { Board, GhResult } from '../../payload/workflow/tools/lib/board.mjs';

const COLUMNS = ['Backlog', 'Ready', 'In progress', 'Done'];
const board: Board = { owner: 'me', repo: 'me/app', project: 1, field: 'Status', columns: COLUMNS };
const ok = (v: unknown): GhResult => ({ status: 0, stdout: typeof v === 'string' ? v : JSON.stringify(v), stderr: '' });

function fakeGh(extra: Record<number, { body: string; state: string }> = {}) {
  const app: Record<number, { title: string; body: string; column: string; state: string }> = {
    4: { title: 'Map tiles', body: '', column: 'Ready', state: 'OPEN' },
    5: { title: 'Router', body: 'Find a route, see #4.\n\nDepends on: #4', column: 'Ready', state: 'OPEN' },
    6: { title: 'Engine API', body: 'Depends on: #5', column: 'Backlog', state: 'OPEN' },
    7: { title: 'Old', body: '', column: 'Done', state: 'CLOSED' },
    9: { title: 'Plan a trip', body: 'Depends on: #6, #4', column: 'Backlog', state: 'OPEN' },
  };
  const engine: Record<number, { body: string; state: string }> = { 1: { body: 'Depends on: me/app#5', state: 'OPEN' }, ...extra };
  let next = 20;
  const calls: string[][] = [];
  const edits: Record<string, string> = {};
  const repoOf = (args: string[]) => args[args.indexOf('--repo') + 1];
  const run = (args: string[], input?: string): GhResult => {
    calls.push(args);
    const cmd = args.slice(0, 2).join(' ');
    if (cmd === 'issue view') {
      const c = app[Number(args[2])];
      return ok({ number: Number(args[2]), title: c.title, body: c.body, state: c.state, url: '', labels: [{ name: 'feature' }], projectItems: [{ status: { name: c.column } }] });
    }
    if (cmd === 'api graphql' && args.some((a) => a.includes('projectsV2'))) return ok({ data: { repository: { projectsV2: { nodes: [{ number: 3, title: 'Engine' }] } } } });
    if (cmd === 'api graphql') return ok({ data: { repository: { issue: { projectItems: { nodes: [{ id: `ITEM_${args.find((a) => a.startsWith('n='))?.slice(2)}`, project: { number: 1 } }] } } } } });
    if (cmd === 'project field-list') return ok({ fields: [{ id: 'F', name: 'Status', options: COLUMNS.map((name, i) => ({ id: `o${i}`, name })) }] });
    if (cmd === 'project view') return ok({ id: 'P' });
    if (cmd === 'label list') return ok([]);
    if (cmd === 'label create' || cmd === 'project item-edit' || cmd === 'issue close' || cmd === 'project item-delete') return ok('');
    if (cmd === 'issue create') { const n = next++; engine[n] = { body: input ?? '', state: 'OPEN' }; return ok(`https://github.com/me/engine/issues/${n}\n`); }
    if (cmd === 'project item-add') return ok({ id: 'NEW' });
    if (cmd === 'issue list') {
      const all = repoOf(args) === 'me/app' ? Object.entries(app).map(([n, c]) => ({ number: Number(n), state: c.state, body: c.body })) : Object.entries(engine).map(([n, c]) => ({ number: Number(n), state: c.state, body: c.body }));
      return ok(args.includes('open') ? all.filter((c) => c.state === 'OPEN') : all);
    }
    if (cmd === 'issue edit') { edits[`${repoOf(args)}#${args[2]}`] = input ?? ''; return ok(''); }
    return { status: 1, stdout: '', stderr: `unknown ${cmd}` };
  };
  return { run, calls, edits, engine };
}

describe('moving cards to another repo', () => {
  it('names each card by where it lives after the move', () => {
    const moved = new Map([[5, 20], [6, 21]]);
    const o = { from: 'me/app', to: 'me/engine', moved };
    assert.equal(relink('Depends on: #5, #4', { ...o, before: 'me/app', after: 'me/engine' }), 'Depends on: #20, me/app#4', 'a moved card: its own board, and the one left behind');
    assert.equal(relink('Depends on: #6, #4', { ...o, before: 'me/app', after: 'me/app' }), 'Depends on: me/engine#21, #4', 'a card that stayed');
    assert.equal(relink('Depends on: me/app#5, other/x#2', { ...o, before: 'me/engine', after: 'me/engine' }), 'Depends on: #20, other/x#2', 'a card the other board had');
    assert.equal(relink('See #5.\nDepends on: #4', { ...o, before: 'me/app', after: 'me/app' }), 'See #5.\nDepends on: #4', 'only the dependency lines, and nothing that did not move');
  });
  it('first only says what would move, and leaves a closed card', () => {
    const { run, calls } = fakeGh();
    const r = moveCards(board, run, { to: 'me/engine', numbers: [5, 6, 7] });
    assert.deepEqual(r.cards.map((c) => [c.number, c.column]), [[5, 'Ready'], [6, 'Backlog']]);
    assert.deepEqual(r.skipped, [{ number: 7, why: 'closed already' }]);
    assert.equal(r.board, 3, "the other repo's one board");
    assert.ok(!calls.some((a) => a[0] === 'issue' && ['create', 'close', 'edit'].includes(a[1])), 'nothing written');
  });
  it('with go: made there in their columns, links right both ways, the old ones closed and taken off', () => {
    const { run, calls, edits, engine } = fakeGh();
    const r = moveCards(board, run, { to: 'me/engine', numbers: [6, 5], go: true });
    assert.deepEqual(r.cards.map((c) => [c.number, c.to]), [[6, 20], [5, 21]]);
    assert.match(engine[21].body, /^Find a route, see me\/app#4\.\n\nDepends on: me\/app#4\n\nMoved from me\/app#5\./, 'made with its links right, in its text too: the card left behind named with its repo');
    assert.match(edits['me/engine#20'], /^Depends on: #21\n/, 'a link to a card made after it, rewritten once that one is there');
    assert.equal(edits['me/app#9'], 'Depends on: me/engine#20, #4');
    assert.equal(edits['me/engine#1'], 'Depends on: #21');
    assert.equal(edits['me/app#4'], undefined, 'a card with nothing moved is not written');
    assert.deepEqual(calls.filter((a) => a[0] === 'issue' && a[1] === 'close').map((a) => [a[2], a[a.indexOf('--comment') + 1]]), [['6', 'Moved to me/engine#20.'], ['5', 'Moved to me/engine#21.']]);
    assert.equal(calls.filter((a) => a.slice(0, 2).join(' ') === 'project item-delete').length, 2);
    assert.ok(calls.some((a) => a[0] === 'project' && a[1] === 'item-add' && a.includes('3')), "on the other repo's board");
  });
  it('run again after a stop: a card made there already is used, never made twice', () => {
    const { run, calls } = fakeGh({ 15: { body: 'Depends on: me/app#4\n\nMoved from me/app#5.\n', state: 'OPEN' } });
    const r = moveCards(board, run, { to: 'me/engine', numbers: [5], go: true });
    assert.deepEqual(r.cards.map((c) => c.to), [15]);
    assert.equal(calls.filter((a) => a[0] === 'issue' && a[1] === 'create').length, 0);
  });
  it('a card closed by a run that stopped is only taken off this board; a number given twice moves once', () => {
    const { run, calls } = fakeGh({ 15: { body: 'Moved from me/app#7.\n', state: 'OPEN' } });
    const r = moveCards(board, run, { to: 'me/engine', numbers: [7, 5, 5], go: true });
    assert.deepEqual(r.cards.map((c) => [c.number, c.to]), [[7, 15], [5, 20]]);
    assert.deepEqual(calls.filter((a) => a[0] === 'issue' && a[1] === 'close').map((a) => a[2]), ['5'], '#7 is closed already');
    assert.equal(calls.filter((a) => a.slice(0, 2).join(' ') === 'project item-delete').length, 2);
  });
  it('a column the other board lacks: its first, said before anything moves', () => {
    const { run } = fakeGh();
    const r = moveCards({ ...board, columns: [...COLUMNS, 'Blocked'] }, run, { to: 'me/engine', numbers: [5] });
    assert.equal(r.cards[0].column, 'Ready');
    const blocked = moveCards(board, (args, input) => (args[0] === 'issue' && args[1] === 'view' ? ok({ number: 5, title: 'x', body: '', state: 'OPEN', url: '', labels: [], projectItems: [{ status: { name: 'Blocked' } }] }) : run(args, input)), { to: 'me/engine', numbers: [5] });
    assert.deepEqual([blocked.cards[0].column, blocked.cards[0].was], ['Backlog', 'Blocked']);
  });
});
