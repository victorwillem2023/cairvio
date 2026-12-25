import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearBoardCache, readBoardCache, writeBoardCache } from '../../payload/workflow/tools/lib/boardcache.mjs';
import { commentCard, listCards, moveCard } from '../../payload/workflow/tools/lib/board.mjs';
import type { Board, GhResult } from '../../payload/workflow/tools/lib/board.mjs';

const ok = (stdout: unknown): GhResult => ({ status: 0, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), stderr: '' });

it('caches GitHub listCards() within TTL, bypasses on fresh, and invalidates on mutations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'boardcache-'));
  try {
    const cacheDir = join(dir, 'cache');
    const board: Board & { cacheDir?: string } = { owner: 'me', repo: 'me/app', project: 1, field: 'Status', columns: ['Backlog', 'Ready', 'Done'], cacheDir };
    let listCalls = 0;
    const run = (args: string[]): GhResult => {
      const cmd = args.slice(0, 2).join(' ');
      if (cmd === 'issue list') {
        listCalls++;
        return ok([{ number: 1, title: `Card v${listCalls}`, state: 'OPEN', labels: [{ name: 'feature' }], projectItems: [{ status: { name: 'Ready' } }], body: '' }]);
      }
      if (cmd === 'api graphql') return ok({ data: { repository: { issue: { projectItems: { nodes: [{ id: 'ITEM_1', project: { number: 1 } }] } } } } });
      if (cmd === 'project field-list') return ok({ fields: [{ id: 'F_1', name: 'Status', options: [{ id: 'opt1', name: 'Ready' }, { id: 'opt2', name: 'Done' }] }] });
      if (cmd === 'project view') return ok({ id: 'P_1' });
      if (cmd === 'project item-edit') return ok({});
      if (cmd === 'issue comment') return ok('https://github.com/me/app/issues/1#issuecomment-9\n');
      return { status: 1, stdout: '', stderr: `unexpected ${cmd}` };
    };

    const first = listCards(board, run);
    const second = listCards(board, run);
    assert.equal(listCalls, 1, 'second read serves from local cache');
    assert.equal(first[0].title, 'Card v1');
    assert.equal(second[0].title, 'Card v1');

    // Mutation clears cache
    moveCard(board, run, 1, 'Done');
    const afterMove = listCards(board, run);
    assert.equal(listCalls, 2, 'mutation invalidates cached card list');
    assert.equal(afterMove[0].title, 'Card v2');

    // Commenting also clears cache (updatedAt changes on GitHub)
    commentCard(board, run, 1, 'Still active');
    const afterComment = listCards(board, run);
    assert.equal(listCalls, 3, 'commentCard invalidates cached card list');
    assert.equal(afterComment[0].title, 'Card v3');

    // a list from the very moment of a change doesn't count, and this pretend GitHub answers within it
    for (const at = Date.now(); Date.now() === at;);

    // Explicit fresh bypasses and overwrites cache (including board.cacheFresh)
    const forced = listCards({ ...board, cacheFresh: true }, run);
    assert.equal(listCalls, 4, 'cacheFresh forces a new gh call and updates cache');
    assert.equal(forced[0].title, 'Card v4');
    const cachedAfterFresh = listCards(board, run);
    assert.equal(listCalls, 4, 'subsequent read sees refreshed cache');
    assert.equal(cachedAfterFresh[0].title, 'Card v4');

    // TTL expiration
    writeBoardCache(cacheDir, 'me/other', [{ number: 9 }], 1000);
    assert.deepEqual(readBoardCache(cacheDir, 'me/other', 30_000, 15_000), [{ number: 9 }]);
    assert.equal(readBoardCache(cacheDir, 'me/other', 30_000, 35_000), null);
    clearBoardCache(cacheDir, 'me/other');
    assert.equal(readBoardCache(cacheDir, 'me/other', 30_000, 15_000), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('leaves out a list that was asked for before a card changed, also when it comes in later', () => {
  const dir = mkdtempSync(join(tmpdir(), 'boardcache-'));
  try {
    clearBoardCache(dir, 'me/app', 2000);
    writeBoardCache(dir, 'me/app', [{ number: 1 }], 1000);
    assert.equal(readBoardCache(dir, 'me/app', 30_000, 3000), null);
    writeBoardCache(dir, 'me/app', [{ number: 2 }], 2500);
    assert.deepEqual(readBoardCache(dir, 'me/app', 30_000, 3000), [{ number: 2 }]);
    // the clock was set back in between
    clearBoardCache(dir, 'me/app', 500);
    assert.equal(readBoardCache(dir, 'me/app', 30_000, 3000), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
