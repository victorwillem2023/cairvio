// What an approved spec builds on (workflow/tools/lib/extends.mjs): the "Extends:" line, and the "Interface:" line when it adds
// a seam's second kind; and the owner's skips of a step back (lib/stepskip.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extendsProblems } from '../../payload/workflow/tools/lib/extends.mjs';
import { MAX_SKIPS, parseSeen, parseSkips, partKey, quietParts, recentSkips, skipOf, skipsSinceLook } from '../../payload/workflow/tools/lib/stepskip.mjs';

const seams = [{ name: 'sport', values: ['road', 'gravel'] }, { name: 'trip' }, { name: 'trip-type', values: ['day'] }];
const spec = (lines: string, on = '2026-12-01') => `# Spec: x\n${lines}\nOwner approval: approved on ${on}\n`;
const check = (lines: string, opts = {}) => extendsProblems([['x.md', spec(lines)]], { seams, kinds: () => 1, ...opts });

describe('the Extends line', () => {
  it('names a seam of the config, a new seam, or none with a why', () => {
    for (const l of ['Extends: sport', 'Extends: Trip type, a new kind: hut tour', 'Extends: a new seam: weather, made first', 'Extends: none: a typo in the footer text']) {
      assert.deepEqual(check(l + '\nInterface: keeps'), { fails: [], advice: [] }, l);
    }
  });
  it('fails missing, empty, a bare none, or a seam the config does not have', () => {
    for (const l of ['', 'Extends:', 'Extends: <the seam it builds on>', 'Extends: none', 'Extends: sports-car']) assert.equal(check(l).fails.length, 1, l);
    assert.match(check('Extends: sports-car').fails[0], /names no seam.*sport, trip, trip-type/);
    assert.equal(check('Extends: a new seam').fails.length, 1, 'a new seam says its name');
    assert.equal(check('Extends: a new seam:').fails.length, 1);
  });
  it('a spec not approved yet is not read', () => {
    assert.deepEqual(extendsProblems([['new.md', '# Spec\nOwner approval: not yet\n']], { seams }), { fails: [], advice: [] });
  });
  it('the second kind of a seam says whether the interface keeps or changes; the third does not have to', () => {
    assert.match(check('Extends: sport, a new kind: gravel').fails[0], /second kind.*Interface:/);
    assert.equal(check('Extends: sport, a new kind: gravel\nInterface: <only when it adds a second kind>').fails.length, 1);
    assert.deepEqual(check('Extends: sport, a new kind: gravel\nInterface: changes: the climb step moves into the kind, first').fails, []);
    assert.equal(check('Extends: sport, a new kind: gravel\nInterface: changes').fails.length, 1, 'changes says what');
    assert.deepEqual(check('Extends: sport, a new kind: gravel', { kinds: () => 2 }).fails, []);
    const asked: string[] = [];
    check('Extends: sport, a new kind: gravel bike (its own file)\nInterface: keeps', { kinds: (_s: unknown, k: string) => { asked.push(k); return 1; } });
    assert.deepEqual(asked, ['gravel bike'], 'the new kind\'s name is passed, so it is not counted as one there before');
    assert.deepEqual(check('Extends: sport').fails, [], 'a change to a kind that is there is no second kind');
    assert.deepEqual(check('Extends: trip-type, a new kind: hut tour').fails.length, 1, 'trip-type is read, not trip');
    assert.deepEqual(check('Extends: trip, a new kind: hut tour'), { fails: [], advice: [check('Extends: trip, a new kind: hut tour').advice[0]] });
    assert.match(check('Extends: trip, a new kind: hut tour').advice[0], /lists no kind names/);
  });
});

describe('skipping a step back', () => {
  it('counts a part\'s skips since its shape was last looked at, so the fourth waits for the look', () => {
    const line = (o: object) => JSON.stringify(o);
    const text = [
      line({ at: '2026-12-01T10:00:00Z', card: 1, part: 'Routing', reason: 'later' }),
      line({ at: '2026-12-02T10:00:00Z', part: 'routing', short: true }),
      line({ at: '2026-12-03T10:00:00Z', card: 2, part: 'Routing', reason: 'later' }),
      line({ at: '2026-12-03T10:01:00Z', card: 3, part: 'Trips', reason: 'later' }),
      line({ at: '2026-12-03T10:02:00Z', card: 4, part: 'area: Routing', reason: 'later' }),
      line({ at: '2026-12-03T10:03:00Z', card: 5, part: 'Routing', reason: 'later' }),
    ].join('\n');
    assert.deepEqual(skipsSinceLook(text, 'Routing').map((s) => s.card), [2, 4, 5]);
    assert.ok(skipsSinceLook(text, 'Routing').length >= MAX_SKIPS);
    assert.deepEqual(skipsSinceLook(text + '\n' + line({ at: '2026-12-04T10:00:00Z', part: 'Routing', short: true }), 'Routing'), []);
  });
  it('counts a card skipped twice once, and starts again after a code health ship there (a bug fix is no reshape)', () => {
    const line = (o: object) => JSON.stringify(o);
    const text = [
      line({ at: '2026-12-01T10:00:00Z', card: 1, part: 'Routing', reason: 'later' }),
      line({ at: '2026-12-02T10:00:00Z', card: 1, part: 'Routing', reason: 'a better reason' }),
      line({ at: '2026-12-05T10:00:00Z', card: 2, part: 'Routing', reason: 'later' }),
    ].join('\n');
    assert.deepEqual(skipsSinceLook(text, 'Routing').map((s) => [s.card, s.reason]), [[1, 'a better reason'], [2, 'later']]);
    const health = { at: '2026-12-03T10:00:00Z', type: 'feature', areas: ['Code health', 'Routing'], files: ['src/routing/plan.ts'], cards: [9] };
    assert.deepEqual(skipsSinceLook(text, 'Routing', [health]).map((s) => s.card), [2]);
    assert.deepEqual(skipsSinceLook(text, 'Routing', [{ ...health, areas: ['Code health'] }]).map((s) => s.card), [1, 2]);
    assert.deepEqual(skipsSinceLook(text, 'Routing', [{ ...health, type: 'bug' }]).map((s) => s.card), [1, 2]);
    const onFile = text.replace(/Routing/g, 'src/routing/plan.ts');
    assert.deepEqual(skipsSinceLook(onFile, 'src/routing/plan.ts', [{ ...health, areas: ['Code health'] }]).map((s) => s.card), [2]);
  });
  const text = [JSON.stringify({ at: '2026-11-01T10:00:00Z', card: 4, reason: 'demo' }), 'not json', JSON.stringify({ at: '2026-11-20T10:00:00Z', card: 4, reason: 'demo again' }), JSON.stringify({ at: '2026-11-25T10:00:00Z', card: 7 })].join('\n');
  it('keeps the owner\'s reasons, the latest per card, and the recent ones newest first', () => {
    const skips = parseSkips(text);
    assert.equal(skips.length, 2, 'a line with no reason is no skip');
    assert.equal(skipOf(skips, 4)?.reason, 'demo again');
    assert.equal(skipOf(skips, 9), null);
    assert.deepEqual(recentSkips(skips, { days: 14, now: new Date('2026-11-28') }).map((s) => s.reason), ['demo again']);
  });
  // the records: a part the owner let go (a skip) or looked at (the short round), and the ships after it
  const seen = parseSeen([JSON.stringify({ at: '2026-11-10T10:00:00Z', card: 4, part: 'Routing', reason: 'demo first' }),
    JSON.stringify({ at: '2026-11-12T10:00:00Z', part: 'src/core/geo.ts', short: true }), JSON.stringify({ at: '2026-11-13T10:00:00Z', card: 5 })].join('\n'));
  const ship = (at: string, type: string | null, o: { areas?: string[]; files?: string[] } = {}) => ({ at, type, areas: o.areas ?? [], files: o.files ?? [] });
  it('stays quiet on a part after a skip or a shape kept after the short round, while no repair touches it', () => {
    assert.deepEqual(seen.map((s) => s.part), ['Routing', 'src/core/geo.ts'], 'a line with no part says nothing');
    const later = [ship('2026-11-14T00:00:00Z', 'feature', { areas: ['area: Routing'], files: ['src/core/geo.ts'] }), ship('2026-11-15T00:00:00Z', 'bug', { areas: ['area: UI'] })];
    assert.deepEqual([...quietParts(seen, later)].sort(), ['routing', 'src/core/geo.ts'], 'a feature there, or a bug elsewhere, is no news');
  });
  it('names a part one way, case and slashes aside, as the step back and the short round write it', () => {
    assert.equal(partKey('area: Routing'), partKey('routing'));
    assert.equal(partKey('src\\core\\geo.ts'), 'src/core/geo.ts');
    const typed = parseSeen(JSON.stringify({ at: '2026-11-12T10:00:00Z', part: 'src\\core\\geo.ts', short: true }));
    assert.ok(quietParts(typed, []).has(partKey('src/core/geo.ts')));
  });
  it('speaks again once a bug or code health ship touches the part after the skip', () => {
    const before = ship('2026-11-09T00:00:00Z', 'bug', { areas: ['area: Routing'] });
    const bug = { ...ship('2026-11-16T00:00:00Z', 'bug', { areas: ['area: Routing'] }), cards: [8] };
    const health = (at: string, topic: string) => ({ ...ship(at, 'feature', { areas: ['area: Code health'], files: ['src/core/geo.ts'] }), topic });
    assert.deepEqual([...quietParts(seen, [before])].sort(), ['routing', 'src/core/geo.ts'], 'a repair before the skip is what was skipped');
    assert.deepEqual([...quietParts(seen, [bug])], ['src/core/geo.ts']);
    // a bug card closed on the board, shipped or not, as the step back reads it: { at, type: 'bug', areas, cards }
    assert.deepEqual([...quietParts(seen, [{ at: '2026-11-16T00:00:00Z', type: 'bug', areas: ['area: routing'], cards: [8] }])], ['src/core/geo.ts']);
    // a kept shape names no card: the first repair after it is the card at hand, the second is news
    assert.deepEqual([...quietParts(seen, [bug, health('2026-11-17T00:00:00Z', 'tidy-geo')])], ['src/core/geo.ts']);
    assert.deepEqual([...quietParts(seen, [bug, health('2026-11-17T00:00:00Z', 'tidy-geo'), health('2026-11-18T00:00:00Z', 'geo-again')])], []);
  });
  it('the card the skip was for is no news when it ships or closes, even twice over', () => {
    const own = { ...ship('2026-11-16T00:00:00Z', 'bug', { areas: ['area: Routing'] }), cards: [4] };
    const closed = { at: '2026-11-16T01:00:00Z', type: 'bug', areas: ['area: Routing'], cards: [4] };
    assert.ok(quietParts(seen, [own, closed]).has('routing'));
    assert.ok(quietParts(seen, [{ ...own, cards: [4, 9] }]).has('routing'), 'shipped together with another card, it is still that card');
  });
  it("a code health ship is the project's own health label", () => {
    const tidy = { ...ship('2026-11-16T00:00:00Z', 'feature', { areas: ['area: Refactor'], files: ['src/core/geo.ts'] }), topic: 'a' };
    const again = { ...tidy, at: '2026-11-17T00:00:00Z', topic: 'b' };
    assert.ok(quietParts(seen, [tidy, again]).has('src/core/geo.ts'), 'not the default label');
    assert.ok(!quietParts(seen, [tidy, again], { health: 'area: Refactor' }).has('src/core/geo.ts'));
  });
});
