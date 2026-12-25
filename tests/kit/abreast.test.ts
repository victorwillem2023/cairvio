import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abreast, atMost, roomy, withCard } from '../../payload/workflow/tools/lib/abreast.mjs';

const servers = [{ name: 'dev' }, { name: 'built' }];
const place = (t: { after: (f: () => void) => void }) => { const dir = mkdtempSync(join(tmpdir(), 'abreast-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return join(dir, 'starts.json'); };

test('at most so many at a time, and the answers keep the order of the list', async () => {
  let busy = 0, most = 0;
  const out = await atMost(2, [3, 1, 2, 1], async (n) => { most = Math.max(most, ++busy); await new Promise((r) => setTimeout(r, n * 5)); busy--; return n * 10; });
  assert.deepEqual(out, [30, 10, 20, 10]);
  assert.equal(most, 2);
});

test('both servers are open at the same time when the computer has room, else one after the other', async (t) => {
  for (const room of [true, false]) {
    let busy = 0, most = 0;
    const { results, note } = await abreast(servers, async (_, walks) => { most = Math.max(most, ++busy); await new Promise((r) => setTimeout(r, 10)); busy--; return { bad: [], walks }; }, { room, file: place(t), key: 'a' });
    assert.equal(most, room ? 2 : 1);
    assert.deepEqual(results.map((r) => r.walks), room ? [2, 2] : [1, 1]);
    assert.equal(note, '');
  }
  assert.equal(roomy(2, 32 * 2 ** 30), false);
  assert.equal(roomy(16, 4 * 2 ** 30), false);
  assert.equal(roomy(16, 32 * 2 ** 30), true);
});

test('what only goes wrong beside the rest passes, is said, and goes one by one until its commands change', async (t) => {
  const file = place(t), asked: string[] = [];
  const one = async (s: { name: string }, most: number) => { asked.push(`${s.name} ${most}`); return { bad: most > 1 && s.name === 'built' ? ['the folder was in use\nmore'] : [] }; };
  const first = await abreast(servers, one, { room: true, file, key: 'a' });
  assert.deepEqual(asked.splice(0), ['dev 2', 'built 2', 'built 1']);
  assert.deepEqual(first.results.map((r) => r.bad), [[], []]);
  assert.deepEqual(first.before.map((r) => r.bad[0]), ['the folder was in use\nmore']);
  assert.match(first.note, /^advice: built went wrong beside the rest and passed alone.*\(the folder was in use\)$/);
  await abreast(servers, one, { room: true, file, key: 'a' });
  assert.deepEqual(asked.splice(0), ['dev 1', 'built 1']);
  await abreast(servers, one, { room: true, file, key: 'b' });
  assert.equal(asked[0], 'dev 2');
});

test('what goes wrong alone too is wrong, with what it said then, and nothing is remembered', async (t) => {
  const file = place(t);
  const { results, note } = await abreast(servers, async (s, most, before) => ({ bad: s.name === 'dev' ? [`broken ${most} ${before ? 'again' : 'first'}`] : [] }), { room: true, file, key: 'a' });
  assert.deepEqual(results.map((r) => r.bad), [['broken 1 again'], []]);
  assert.equal(note, '');
  assert.equal(existsSync(file), false);
});

test('the graphics card draws first, and what goes wrong with it counts only when it goes wrong without it too', async () => {
  const opened: boolean[] = [];
  const browser = (byCard: boolean) => async (o: { card?: boolean }) => { opened.push(Boolean(o.card)); return { byCard: byCard && Boolean(o.card) }; };
  const run = (bad: (byCard: boolean) => string) => async (open: (o: object) => Promise<{ byCard: boolean }>) => bad((await open({ width: 400 })).byCard);
  assert.equal(await withCard(browser(true), 1, undefined, 'walk', run(() => '')), '');
  assert.deepEqual(opened.splice(0), [true]);
  assert.equal(await withCard(browser(true), 1, undefined, 'walk', run((c) => (c ? 'no map' : ''))), '');
  assert.deepEqual(opened.splice(0), [true, false], 'done again at once');
  assert.equal(await withCard(browser(true), 1, undefined, 'walk', run((c) => (c ? 'no map' : 'really broken'))), 'really broken');
  opened.length = 0;
  assert.equal(await withCard(browser(true), 2, undefined, 'walk', run((c) => (c ? 'no map' : ''))), 'no map', 'beside other work the second try comes later');
  assert.equal(await withCard(browser(true), 1, { bad: ['no map'] }, 'walk', run((c) => (c ? 'no map' : ''))), '', 'and that one is without the card');
  assert.deepEqual(opened.splice(0), [true, false]);
  assert.equal(await withCard(browser(false), 1, undefined, 'walk', run(() => 'broken')), 'broken');
  assert.deepEqual(opened.splice(0), [true], 'no card was used, so nothing is done again and a walk that fails now and then stays seen');
  const stuck = async (o: { card?: boolean }) => { if (o.card) throw Error('it did not start'); return { byCard: false }; };
  assert.equal(await withCard(stuck, 1, undefined, 'walk', run(() => '')), '');
});
