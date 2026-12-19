// Figures as text for the chat (lib/textfigure.mjs): a row of boxes with arrows, bars, a line that rises between a floor and a
// cap, a list by group, a framed lane, columns, and words wrapped; each drawn exactly, and none wider than the chat shows.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WIDTH, bars, chain, frame, rise, table, tree, wrap } from '../../payload/workflow/tools/lib/textfigure.mjs';

const wide = (lines: string[]) => Math.max(...lines.map((l) => [...l].length));

describe('a figure in text', () => {
  it('draws a row of boxes with an arrow from each to the next, a marked one heavy with its mark under its title', () => {
    assert.deepEqual(chain([{ title: 'You ask' }, { title: 'It plans' }]), [
      '┌─────────┐   ┌──────────┐',
      '│ You ask ├──►│ It plans │',
      '└─────────┘   └──────────┘'], 'no mark anywhere: no empty line for one');
    assert.deepEqual(chain([{ title: 'Screens' }, { title: 'The basket total', mark: 'changed' }, { title: 'Saved data' }]), [
      '┌─────────┐   ┏━━━━━━━━━━━━━━━━━━┓   ┌────────────┐',
      '│ Screens ├──►┃ The basket total ┠──►│ Saved data │',
      '│         │   ┃     changed      ┃   │            │',
      '└─────────┘   ┗━━━━━━━━━━━━━━━━━━┛   └────────────┘']);
    assert.deepEqual(chain([{ title: 'How long a route takes to plan now and then some more words here' }, { title: 'B' }]), [
      '┌────────────────────────┐   ┌───┐',
      '│ How long a route takes ├──►│ B │',
      '│ to plan now and then…  │   │   │',
      '└────────────────────────┘   └───┘'], 'a long title on two lines, then cut');
  });
  it('goes on below when a row would pass the width, the arrow carried over', () => {
    assert.deepEqual(chain([{ title: 'One' }, { title: 'Two two' }, { title: 'Three', mark: 'new' }, { title: 'Four' }], { width: 40 }), [
      '┌─────┐   ┌─────────┐   ┏━━━━━━━┓',
      '│ One ├──►│ Two two ├──►┃ Three ┠──',
      '│     │   │         │   ┃  new  ┃',
      '└─────┘   └─────────┘   ┗━━━━━━━┛',
      '   ┌──────┐',
      '──►│ Four │',
      '   │      │',
      '   └──────┘']);
    const long = chain(Array.from({ length: 9 }, (_, i) => ({ title: 'A stop with a long name ' + i, mark: i % 2 ? 'changed' : '' })));
    assert.equal(long.length, 15, 'nine stops of this width: three rows');
    assert.ok(wide(long) <= WIDTH, 'no row passes the width');
  });
  it('draws bars, the longest as long as the width, a soft one lighter, each with what it says and a note', () => {
    assert.deepEqual(bars([{ label: 'before', value: 1500, say: '1.5 s', soft: true }, { label: 'now', value: 600, say: '0.6 s' }], { width: 10 }), [
      'before  ░░░░░░░░░░  1.5 s',
      'now     ████        0.6 s']);
    assert.deepEqual(bars([{ label: 'app code', value: 3, say: '3 files', note: '12 lines' }, { label: 'tests', value: 1 }], { width: 6 }), [
      'app code  ██████  3 files  12 lines',
      'tests     ██      1'], 'no words given: the value itself');
  });
  it('draws a value with a floor and a cap as a line: flat, rising, flat, the bends named below', () => {
    assert.deepEqual(rise({ low: '3 km', high: '10 km', from: '9 km', to: '30 km', x1: 9, x2: 30, under: 'Route length' }, { width: 20, height: 4 }), [
      '10 km ┤               ╱────',
      '      │          ╱────',
      '      │     ╱────',
      '3 km  ┤─────',
      '      └────┬─────────┬─────',
      '         9 km      30 km   Route length']);
    assert.ok(wide(rise({ low: '3 km', high: '10 km', from: '9 km', to: '30 km', x1: 9, x2: 30, under: 'Route length' })) <= WIDTH);
  });
  it('lists groups with their items under them, the marks in one column', () => {
    assert.deepEqual(tree([{ title: 'Prices', note: '2 files', items: [{ text: 'The total', mark: 'changed' }, { text: 'Deal', mark: 'new' }] }, { title: 'Screens', items: [{ text: 'View' }] }]), [
      'Prices  (2 files)',
      '├─ The total  changed',
      '└─ Deal       new',
      'Screens',
      '└─ View']);
    assert.ok(wide(tree([{ title: 'P', items: [{ text: 'word '.repeat(40).trim(), mark: 'changed, not planned' }] }])) <= WIDTH, 'a long item is cut');
  });
  it('frames lines with the title in the top edge, heavy for the lane to act on, a long line cut', () => {
    assert.deepEqual(frame('Start now (1)', ['#2  Receipt total', 'x'], { width: 30 }), [
      '┌─ Start now (1) ────────────┐',
      '│ #2  Receipt total          │',
      '│ x                          │',
      '└────────────────────────────┘']);
    assert.deepEqual(frame('A very long title that does not fit here at all', ['y'.repeat(40)], { width: 24, heavy: true }), [
      '┏━ A very long title …━┓',
      '┃ yyyyyyyyyyyyyyyyyyy… ┃',
      '┗━━━━━━━━━━━━━━━━━━━━━━┛']);
    assert.deepEqual(frame('T', ['a'.repeat(200)]).map((l) => [...l].length), [WIDTH, WIDTH, WIDTH], 'as wide as the chat shows, never wider');
  });
  it('sets columns side by side, each as wide as its longest cell, or the most it may be', () => {
    assert.deepEqual(table([['#2', 'Receipt total', 'small'], ['#14', 'Pay', '']], { most: [3, 8] }), [
      '#2   Receipt…  small',
      '#14  Pay']);
    assert.deepEqual(table([['a', 'b'], ['ccc']], { gap: 1 }), ['a   b', 'ccc']);
    assert.deepEqual(table([]), []);
  });
  it('wraps words on lines of a width; past the most lines the last ends in "…", and a word longer than a line is cut', () => {
    assert.deepEqual(wrap('one two three four five six seven', 9), ['one two', 'three', 'four five', 'six seven']);
    assert.deepEqual(wrap('one two three four five six seven', 9, 2), ['one two', 'three…']);
    assert.deepEqual(wrap('abcdefghij kl', 5), ['abcd…', 'kl']);
    assert.deepEqual(wrap('  spaced \n out  ', 20), ['spaced out']);
    assert.deepEqual(wrap('', 5), [''], 'nothing to say is one empty line');
    assert.ok(wrap('word '.repeat(60), WIDTH).every((l) => l.length <= WIDTH));
  });
});
