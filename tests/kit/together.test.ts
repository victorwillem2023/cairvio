// Which cards go together (lib/together.mjs): one session, one after another, or side by side, from the labels, the
// dependencies and the places on the app map.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { together, togetherAnswer, togetherLines } from '../../payload/workflow/tools/lib/together.mjs';

const card = (number: number, labels: string[], body = '') => ({ number, title: `Card ${number}`, state: 'open', labels, column: 'Backlog', body });
const areas = ['area: UI', 'area: Backend', 'area: Trips'];

describe('cards that go together', () => {
  it('puts small cards on the same place in one session, at most three', () => {
    const cards = [1, 2, 3, 4].map((n) => card(n, ['area: UI', 'effort: small']));
    const g = together(cards, { areas });
    assert.deepEqual(g, [{ how: 'one session', cards: [1, 2, 3], why: 'all small and on UI: one change, one check, one commit' }]);
    assert.deepEqual(togetherLines(g), ['together, one session: #1 + #2 + #3 (all small and on UI: one change, one check, one commit) (/work 1 2 3)']);
  });
  it('orders a card before the one that needs it, and two bigger cards on the same part of the map', () => {
    const a = card(1, ['area: Backend', 'effort: medium']), b = card(2, ['area: UI', 'effort: medium'], 'Depends on: #1');
    assert.deepEqual(together([a], { all: [a, b], areas }).map((g) => [g.how, g.cards]), [['one after another', [1, 2]]]);
    const c = card(3, ['area: Trips', 'effort: large']), d = card(4, ['area: Trips', 'effort: medium']);
    const g = together([c, d], { areas, places: new Map([[3, ['Planning › The days']], [4, ['Planning › The days']]]) });
    assert.deepEqual(g.map((x) => [x.how, x.cards, x.why]), [['one after another', [3, 4], 'both change Planning › The days: side by side they would touch the same files']]);
  });
  it('offers bigger cards of different parts side by side, as many as may run at once; a lone card gets no group', () => {
    const cards = [card(1, ['area: UI', 'effort: medium']), card(2, ['area: Backend', 'effort: large']), card(3, ['area: Trips', 'effort: medium']), card(4, ['area: UI', 'effort: medium'])];
    assert.deepEqual(together(cards, { areas, room: 2 }).map((g) => [g.how, g.cards]), [['side by side', [1, 2]]]);
    assert.deepEqual(together([cards[0]], { areas }), []);
    assert.deepEqual(together([cards[0], cards[3]], { areas }), [], 'two bigger cards of one area: nothing says they go together');
  });
});

describe('the whole answer to "which cards go together?"', () => {
  it('puts cards of one area side by side when their "Touches" lines share nothing, and one after another on a shared folder', () => {
    const cards = [card(1, ['area: Trips'], 'Touches: src/a/one.ts'), card(2, ['area: Trips'], 'Touches: src/b/two.ts'), card(3, ['area: Trips'], 'Touches: src/a/three.ts')];
    assert.deepEqual(together(cards, { areas }).map((g) => [g.how, g.cards]), [['one after another', [1, 3]]]);
    assert.deepEqual(together([cards[0], cards[1]], { areas }).map((g) => [g.how, g.cards]), [['side by side', [1, 2]]]);
  });
  it('counts a card with no effort label as small where the area\'s cards ship small, and says so', () => {
    const g = together([card(1, ['area: UI', 'effort: small']), card(2, ['area: UI'])], { areas, smallAreas: { 'area: UI': 80 } });
    assert.deepEqual(g.map((x) => [x.how, x.cards]), [['one session', [1, 2]]]);
    assert.match(g[0].why, /no effort label, counted small where the area's cards ship small here: #2 \(UI, about 80 lines\)/);
    assert.deepEqual(together([card(1, ['area: UI', 'effort: small']), card(2, ['area: UI'])], { areas }).map((x) => x.how), [], 'without the numbers it is not guessed');
  });
  it('says every group, the cards that go alone, and the ones nothing could place with the command that fixes it', () => {
    const cards = [card(1, ['area: UI', 'effort: small']), card(2, ['area: UI', 'effort: small']), card(3, ['area: Trips', 'effort: medium']), card(4, ['bug'])];
    const lines = togetherAnswer(cards, { areas, repo: 'o/r' });
    assert.equal(lines[0], 'together, one session: #1 + #2 (both small and on UI: one change, one check, one commit) (/work 1 2)');
    assert.equal(lines[1], 'one at a time, after these: #3');
    assert.match(lines[2], /^could not place #4: no area, no file on a "Touches" line and no place on the app map \(npm run board -- --touches <n> "<files>", or gh issue edit <n> --repo o\/r --add-label "<area: UI\|area: Backend\|area: Trips>"\)$/);
    const after = card(5, ['bug'], 'Depends on: #3');
    assert.ok(!togetherAnswer([cards[2]], { all: [cards[2], after], areas }).some((l) => /could not place/.test(l)), 'a card its dependency places is not "could not place"');
    assert.deepEqual(togetherAnswer([cards[2]], { areas }), ['together: nothing says any of these go together: one card at a time, best first', 'one at a time, after these: #3']);
  });
  it('a card known by its map place and one known by its files are kept apart by their area', () => {
    const a = card(1, ['area: UI', 'effort: medium']), b = card(2, ['area: UI', 'effort: medium'], 'Touches: src/web/route.ts');
    assert.deepEqual(together([a, b], { areas, places: new Map([[1, ['The route page']]]) }), []);
    const g = together([card(3, ['area: Trips', 'area: UI', 'effort: small']), card(4, ['area: Trips', 'area: UI'])], { areas, smallAreas: { 'area: Trips': 70 } });
    assert.match(g[0]?.why ?? '', /#4 \(Trips, about 70 lines\)/, 'any of its areas that ships small, as --today counts it');
  });
});
