// The values a change moved, read from the code for the change's figures (lib/figures.mjs): each top-level setting before
// and after, its unit from its name, its title from the comment over it; a near miss that must read nothing; and each kind
// of figure as the text draws it (lib/changetext.mjs figureText).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { figureText } from '../../payload/workflow/tools/lib/changetext.mjs';
import { figureSentence, figuresOf, figureTitle, numbersNotRead, picksOf, rangesOf, sayValue, settingsOf, shapeOf, sizeOf, stopsOf, takesOf, unitOf, valueOf, valuePairs } from '../../payload/workflow/tools/lib/figures.mjs';
import { loadParser, readFunctions } from '../../payload/workflow/tools/lib/codereader.mjs';

const parse = await loadParser(process.cwd());

describe('the values a change moved', () => {
  it('reads a setting before and after, with its unit and the comment over it', () => {
    const was = '/** How long the start must stay the same before its map loads, ms: a pause. */\nexport const WAIT_MS = 1500;\nconst KEEP = 3;\n';
    const now = '/** How long the start must stay the same before its map loads, ms: a pause. */\nexport const WAIT_MS = 600;\nconst KEEP = 3;\n// A third of the length\nconst SHARE = 1 / 3;\nconst KEEP_MS = 10 * 60 * 1000;\n';
    const pairs = valuePairs([{ id: 'n1', path: 'src/a.ts', was, now }]);
    assert.deepEqual(pairs.map((p) => [p.name, p.was, p.now]), [['WAIT_MS', 1500, 600], ['SHARE', undefined, 1 / 3], ['KEEP_MS', undefined, 600000]], 'a value that stayed is left out');
    assert.deepEqual(pairs.map((p) => sayValue(p.now, p.unit)), ['0.6 s', 'one third', '10 min']);
    assert.deepEqual([sayValue(604800, 's'), sayValue(86400000, 'ms'), sayValue(7200, 's'), sayValue(3600, 's'), sayValue(90000, 's')], ['7 days', '1 day', '2 h', '60 min', '25 h']);
    assert.equal(sayValue(10_000, 'm'), '10 km');
    assert.equal(figureTitle(pairs[0]), 'How long the start must stay the same before its map loads');
    assert.equal(figureTitle(pairs[1]), 'A third of the length');
    assert.equal(figureTitle(pairs[2]), 'Keep', 'no comment: its name in words, without its unit');
    assert.equal(figureTitle(pairs[0], new Map([['WAIT_MS', 'When it starts']])), 'When it starts', "the builder's name wins");
    // as the text draws them: two bars for a number that moved, the value alone for a new one, the old and the new for a text or a yes/no
    assert.deepEqual(figureText({ ...pairs[0], title: 'The pause went from 1.5 s to 0.6 s', why: 'the map felt slow' }), ['The pause went from 1.5 s to 0.6 s', '  before  ░░░░░░░░░░░░░░░░░░░░░░░░  1.5 s', '  now     ██████████                0.6 s', "  Why, in the agent's words: the map felt slow"]);
    assert.deepEqual(figureText({ ...pairs[2], title: 'Kept for' }), ['Kept for', '  10 min  (new)']);
    assert.deepEqual([figureText({ id: 'a', name: 'MODE', was: 'fast', now: 'slow', unit: '', doc: '', title: 'T' })[1], figureText({ id: 'a', name: 'ON', was: true, now: false, unit: '', doc: '', title: 'T' })[1]], ['  "fast"  →  "slow"', '  yes  →  no']);
  });
  it('reads nothing that only looks like a setting', () => {
    const text = 'function f() {\n  const WAIT_MS = 600;\n}\nconst waitMs = 600;\nconst LIMIT = Math.max(1, 2);\nconst NAMES = [1, 2];\nconst SPEED = BASE * 2;\n';
    assert.equal(settingsOf(text).size, 0, 'inside a function, a small name, a call, a list or a name in the sum: none is read');
    assert.equal(valueOf('1 + process.exit()'), undefined, 'nothing is run');
    assert.equal(valueOf("'fast'"), 'fast');
    assert.equal(settingsOf("export const API_URL = 'https://a.example'; // where\n").get('API_URL')?.value, 'https://a.example', 'a text with // in it is one value');
    assert.equal(settingsOf('// The deal: three for two (card #4).\n// How many you pay for\nexport const PAID = 2;\n').get('PAID')?.doc, 'How many you pay for', "the file's opening words over it are not its comment");
    assert.equal(settingsOf('// Settings for the deal\n// How many you pay for\nexport const PAID = 2;\n').get('PAID')?.doc, 'How many you pay for', 'a comment that opens the file is the file\'s');
    assert.equal(settingsOf('const x = f(); /* a */\nexport const LIMIT = 5;\n').get('LIMIT')?.doc, '', 'code that ends in a comment is no comment');
    assert.equal(unitOf('ZOOM_MIN'), '', 'ZOOM_MIN is a minimum, not minutes');
    assert.equal(settingsOf('// How long the start must stay the same\n// before its map loads, in ms.\nexport const WAIT_MS = 600;\n').get('WAIT_MS')?.doc, 'How long the start must stay the same before its map loads', 'a sentence wrapped over two lines is kept whole');
  });
  it('draws a time handed to a timer as a wait, and nothing for a time used otherwise', () => {
    const now = "const WAIT_MS = 600;\nlet t;\nexport function onType(s: string) {\n  clearTimeout(t);\n  t = setTimeout(() => { load(s.replace(')', '')); }, WAIT_MS);\n}\n";
    const [p] = valuePairs([{ id: 'n1', path: 'a.ts', was: now.replace('600', '1500'), now }]);
    assert.deepEqual(p.shape, { kind: 'wait', again: true }, 'a wait that each change starts over');
    assert.deepEqual(figureText({ ...p, title: 'Map loads after' }), ['Map loads after', '  each change ──┤ wait 0.6 s, was 1.5 s ├──► then it runs'], 'a wait as a line: what starts it, the pause, then what runs');
    assert.deepEqual(figureText({ id: 'a', name: 'SAVE_MS', now: 600, unit: 'ms', doc: '', title: 'T', shape: { kind: 'wait', again: false } }), ['T', '  it starts ──┤ wait 0.6 s ├──► then it runs'], 'a new wait that nothing starts over');
    assert.deepEqual(shapeOf('WAIT_MS', 'ms', ['setTimeout(go, 1000);\nconst x = WAIT_MS * 2;']), null, 'a time not handed to the timer is no wait');
    assert.deepEqual(shapeOf('WAIT_MS', 'ms', ['setTimeout(go, WAIT_MS_MAX);']), null, 'a longer name is another setting');
    assert.deepEqual(shapeOf('WAIT', '', ['setTimeout(go, WAIT);']), null, 'no unit of time, no wait');
    assert.deepEqual(shapeOf('WAIT_S', 's', ['setTimeout(go, WAIT_S * 1000);']), { kind: 'wait', again: false });
    assert.deepEqual(shapeOf('SAVE_MS', 'ms', ['setTimeout(save, SAVE_MS);\nclearTimeout(poll);']), { kind: 'wait', again: false }, 'another timer cleared is not this one');
    assert.equal(shapeOf('RETRY_MS', 'ms', ["setTimeout(() => show('retry in ' + RETRY_MS), 0);"]), null, 'read in the callback, not the delay');
    assert.deepEqual(shapeOf('WAIT_MS', 'ms', ["setTimeout(() => { // don't block\n go(); }, 100);\nt = setTimeout(go, WAIT_MS);"]), { kind: 'wait', again: false }, 'an apostrophe in a comment does not hide a later call');
    assert.deepEqual(shapeOf('WAIT_MS', 'ms', ["const u = s.replace(/https?:\\/\\//, ''); t = window.setTimeout(\n  go,\n  WAIT_MS,\n  id,\n);\nclearTimeout(t);"]), { kind: 'wait', again: true }, 'a regex, window., a trailing comma and a third argument');
    assert.equal(shapeOf('WAIT_MS', 'ms', ['setTimeout(go, 100, WAIT_MS);']), null, 'an argument for the callback is not the delay');
    const loop = 'for (let i = 0; i < cells.length; i += CHUNK) await load(cells.slice(i, i + CHUNK));';
    assert.deepEqual(shapeOf('CHUNK', '', [loop], 24), { kind: 'batch', of: 'cells' }, 'a list cut in pieces');
    assert.deepEqual(shapeOf('CHUNK', '', ['const head = cells.slice(k, k + CHUNK);\nfor (let $i = 0; $i < cells.length; $i += CHUNK) load(cells.slice($i, $i + CHUNK));'], 24), { kind: 'batch', of: 'cells' }, 'past a slice that is no batch; a $ in a name');
    assert.deepEqual(shapeOf('BATCH', '', ['for (let i = 0; i < lines.length; i += BATCH) await send(lines.slice(i, i + BATCH));'], 50), { kind: 'batch', of: 'lines' }, 'lines is a list');
    assert.deepEqual(shapeOf('AT_ONCE', '', ['const go = this.todoItems.splice(0, AT_ONCE);'], 4), { kind: 'batch', of: 'todo items' });
    for (const [miss, v] of [['for (let d = STEP; d <= MAX; d += STEP) out.push(d);', 6], ['for (let i = 0; i < n; i += CHUNK) {} // cells.slice(i, i + CHUNK)', 24], ["for (let i = 0; i < n; i += CHUNK) { const s = 'cells.slice(i, i + CHUNK)'; }", 24], ['for (let i = 0; i + CHUNK <= days.length; i++) avg(days.slice(i, i + CHUNK));\nfunction b() {\n' + 'x'.repeat(300) + '\nfor (let i = 0; i < n; i += CHUNK) mark(i);\n}', 7], ['cells.slice(i, j + CHUNK)', 24], ['for (let i = 0; i < text.length; i += CHUNK) parts.push(text.slice(i, i + CHUNK));', 24], ['for (let i = 0; i + CHUNK <= days.length; i++) avg(days.slice(i, i + CHUNK));', 7], [loop, 1], [loop, 2.5]] as const)
      assert.equal(shapeOf(miss.includes('STEP') ? 'STEP' : 'CHUNK', '', [miss], v), null, 'no batch: ' + miss + ' ' + v);
    assert.equal(shapeOf('CHUNK_M', 'm', [loop.replace(/CHUNK/g, 'CHUNK_M')], 24), null, 'a length is no count');
    assert.deepEqual(figureText({ id: 'a', name: 'CHUNK', was: 16, now: 24, unit: '', doc: '', title: 'T', shape: { kind: 'batch', of: 'cells' } }), ['T', '  ' + '■'.repeat(24) + '  24 at a time, was 16'], 'a batch as squares; the code\'s own noun (cells) never shows');
    assert.deepEqual(figureText({ id: 'a', name: 'CHUNK', now: 50, unit: '', doc: '', title: 'T', shape: { kind: 'batch', of: 'cells' } }), ['T', '  ' + '■'.repeat(24) + '…  50 at a time (new)'], 'at most 24 squares are drawn');
    assert.deepEqual(shapeOf('WAIT_MS', 'ms', ["const t: number = window.setTimeout(() => go(s.replace(/\\)/g, '')), WAIT_MS);\nclearTimeout(t);"]), { kind: 'wait', again: true }, 'a typed timer, a bracket in a regex');
    const two = valuePairs([{ id: 'a', path: 'a.ts', was: null, now: 'export const WAIT_MS = 600;\nfetchWithin(WAIT_MS);' }, { id: 'b', path: 'b.ts', was: null, now: 'const WAIT_MS = 5;\nsetTimeout(go, WAIT_MS);' }]);
    assert.deepEqual(two.map((p) => [p.id, p.shape?.kind ?? null]), [['a', null], ['b', 'wait']], "another file's own setting of that name is not this one");
    assert.equal(shapeOf('WAIT_MS', 'ms', ['// setTimeout(load, WAIT_MS); // old\nconst n = WAIT_MS;']), null, 'a call in a comment is no call');
  });
  it('draws a floor, a slope and a cap as a range, the floor read from another file', () => {
    const now = "import { STRIP_M } from './reach';\n/** How far round the start the map loads, m: at least the strip. */\nexport const WARM_MAX_M = 10_000;\nconst SHARE = 1 / 3;\n/** How far round a typed start the map loads, m: at least the strip. */\nexport function warmRadiusM(km?: number): number {\n  return Math.min(WARM_MAX_M, Math.max(STRIP_M, (km ?? 5) * 1000 * SHARE));\n}\n";
    const [r] = rangesOf([{ id: 'n1', was: null, now }], (n) => (n === 'STRIP_M' ? 3000 : undefined));
    assert.deepEqual([r.fn, r.doc, r.min, r.max, r.input, Math.round(r.min / r.k), Math.round(r.max / r.k), r.inUnit, r.names.sort()], ['warmRadiusM', 'How far round a typed start the map loads', 3000, 10000, 'km', 9, 30, 'km', ['SHARE', 'STRIP_M', 'WARM_MAX_M']]);
    assert.deepEqual(figureText({ ...r, kind: 'range', name: r.fn, title: 'How far', inputWords: 'Route length', now: 0, was: undefined, unit: 'm' } as never), ['How far',
      '  10 km ┤                             ╱──────────', '        │                       ╱─────', '        │                ╱──────', '        │         ╱──────', '  3 km  ┤─────────',
      '        └─────────┬───────────────────┬──────────', '                9 km                30 km   Route length'], 'the floor and the cap on the left, where it bends below, and what it grows with');
    assert.deepEqual(rangesOf([{ id: 'n1', was: now, now }], () => 3000), [], 'a range that stayed is not drawn');
    const moved = rangesOf([{ id: 'n1', was: now, now: now.replace('10_000', '12_000') }], () => 3000)[0];
    assert.equal(moved.was?.max, 10000, 'a range that moved says what it was');
    assert.equal(figureText({ ...moved, kind: 'range', name: moved.fn, title: 'How far', inputWords: 'km', now: 0, unit: 'm' } as never).at(-1), '  was 3 km up to 10 km');
    const two = "const MIN = 1;\nconst MAX = 90;\nexport function first(x: number) { return x; }\n/**\n * The first range.\n * Long.\n */\nexport function one(km: number) {\n  const base = (km ?? 5) * 1000;\n  return Math.min(MAX, Math.max(MIN, km * 2));\n}\n/** The second. */\nexport const two = (km: number) => Math.min(MAX, Math.max(MIN, km * 3));\n";
    assert.deepEqual(rangesOf([{ id: 'n1', was: null, now: two }]).map((x) => [x.fn, x.doc, x.k]), [['one', 'The first range', 2], ['two', 'The second', 3]], 'each range in its own function, past a long comment and a local value');
    const nested = "const MIN = 1;\nconst MAX = 90;\nexport function first(x: number) { return x; }\n/** The radius. */\nexport function warmRadiusM(km: number) {\n  const half = (v: number) => v / 2;\n  if (km) {\n    return Math.min(MAX, Math.max(MIN, km * 2));\n  }\n  return Math.min(MAX, Math.max(MIN, km * 3));\n}\nclass A {\n  /** A method. */\n  radius(km: number) {\n    return Math.min(MAX, Math.max(MIN, km * 4));\n  }\n}\n";
    assert.deepEqual(rangesOf([{ id: 'n1', was: null, now: nested }]).map((x) => [x.fn, x.doc, x.k]), [['warmRadiusM', 'The radius', 2], ['warmRadiusM', 'The radius', 3], ['radius', 'A method', 4]], 'past an if and a local arrow; a method');
    assert.deepEqual(rangesOf([{ id: 'n1', was: nested, now: nested.replace('km * 3', 'km * 5') }]).map((x) => [x.k, x.was?.k]), [[5, 3]], 'the second clamp of a function is compared with its own old one');
    assert.equal(rangesOf([{ id: 'n1', was: null, now: "const MIN = 1;\nconst MAX = 9;\nfunction warmRadiusM(km: number) { log('}'); return Math.min(MAX, Math.max(MIN, km * 2)); }\n" }])[0].fn, 'warmRadiusM', 'a brace in a text is no brace');
    for (const miss of ['const f = (x: number) => Math.min(MAX, Math.max(MIN, x * 2) + 5);', 'const f = (x: number) => Math.min(MAX, Math.max(MIN, x) * 2);', 'const f = (w: number, s: number) => Math.max(MIN, Math.min(MAX, w / s));', 'const f = (x: number) => Math.min(LOW, Math.max(HIGH, x * 2));', 'const f = (x: number) => Math.min(UNKNOWN, Math.max(1, x));', 'const f = (x: number) => Math.min(MAX, Math.max(MIN, f(x)));'])
      assert.deepEqual(rangesOf([{ id: 'n1', was: null, now: 'const MIN = 1;\nconst MAX = 9;\nconst LOW = 1;\nconst HIGH = 9;\n' + miss }]), [], 'no range: ' + miss);
  });
  it('lists where a function now does nothing, from the code reader', { skip: !parse && 'no code reader in this project' }, () => {
    const fns = (t: string | null) => (t == null ? null : readFunctions(parse!, 'a.ts', t));
    const was = "export function go(route: number[] | null, km: number) {\n  if (!route) return;\n  run(route);\n}\n";
    const now = "export function go(route: number[] | null, km: number) {\n  if (!route) return;\n  if (km < 3) return [];\n  const legs = km * 2;\n  if (legs === 7) return null;\n  run(route);\n  if (km > 9) return;\n}\n";
    assert.deepEqual(stopsOf([{ id: 'f', was: fns(was), now: fns(now) }]).map((s) => [s.key, s.stops]), [['go', [{ t: 'no route', fresh: false }, { t: 'km less than 3', fresh: true }, { t: 'legs is 7', fresh: true }]]]);
    assert.deepEqual(figureText({ id: 'f', name: 'go', title: 'Go', kind: 'stops', stops: [{ t: 'no route', fresh: false }, { t: 'km less than 3', fresh: true }] } as never), ['Go', '  It does nothing when', '    x no route', '    x km less than 3  (new)']);
    const moved = "export function go(route: number[] | null, km: number) {\n  if (!route) return;\n  if (km < 3) return;\n  run(route, km);\n}\n";
    assert.deepEqual(stopsOf([{ id: 'old', was: fns(moved), now: null }, { id: 'f', was: null, now: fns(moved.replace('go(', 'went(').replace('run(route, km)', 'walk(route)')) }]), [], 'a stop the old code had, now in a new function or file');
    for (const [miss, a, b] of [
      ['no new stop', was, was.replace('run(route)', 'run(route, km)')],
      ['a stop after work is no stop at the start', was, was.replace('run(route);', 'run(route);\n  if (km < 3) return;')],
      ['a stop that throws is no "does nothing"', was, was.replace('run(route);', "if (km < 3) throw new Error('x');\n  run(route);")],
      ['a stop that gives back a value, or a no', was, was.replace('run(route);', 'if (km < 3) return 5;\n  if (km > 50) return false;\n  run(route);')],
      ['a one-letter name says nothing', was, was.replace('run(route);', 'if (q < 3) return;\n  run(route);')],
      ['the same words on both sides', "class A {\n  key = 1;\n  on(key: number) {\n    run(key);\n  }\n}\n", "class A {\n  key = 1;\n  on(key: number) {\n    if (key === this.key) return;\n    run(key);\n  }\n}\n"],
      ['a function that did not change', now, now],
    ]) assert.deepEqual(stopsOf([{ id: 'f', was: fns(a), now: fns(b) }]), [], miss);
  });
  it('draws which one a function picks, from the code reader', { skip: !parse && 'no code reader in this project' }, () => {
    const fns = (t: string | null) => (t == null ? null : readFunctions(parse!, 'a.ts', t));
    const was = "export function routeKind(site: string) {\n  return 'hiking';\n}\n";
    const now = "export function routeKind(site: string) {\n  if (site === 'cycling') return 'bicycle';\n  return 'hiking';\n}\n";
    assert.deepEqual(picksOf([{ id: 'f', was: fns(was), now: fns(now) }]).map((p) => p.options), [[{ v: '"bicycle"', when: 'site is "cycling"', fresh: true }, { v: '"hiking"', when: '', fresh: false }]], 'the one it gave back before is not new');
    assert.deepEqual(picksOf([{ id: 'f', was: null, now: fns("export const kind = (site: string) => (site === 'cycling' ? 'bicycle' : 'hiking');\n") }]).map((p) => p.options.map((o) => o.v)), [['"bicycle"', '"hiking"']], 'one line');
    const pick = { id: 'f', name: 'routeKind', title: 'Kind', kind: 'picks', options: [{ v: '"bicycle"', when: 'site is "cycling"', fresh: true }, { v: '"hiking"', when: '', fresh: false }] };
    assert.deepEqual(figureText(pick as never), ['Kind', '  "bicycle": when site is "cycling" (new)', '  "hiking": otherwise'], 'a row per outcome, when each is picked beside it, the new one marked');
    assert.deepEqual(figureText({ ...pick, options: pick.options.map((o) => ({ ...o, fresh: true })) } as never), ['Kind', '  "bicycle": when site is "cycling"', '  "hiking": otherwise'], 'all new: the whole choice is new, so none is marked');
    for (const [miss, t] of [
      ['a yes or a no is an answer', "export function ok(site: string) {\n  if (site === 'mtb') return true;\n  return false;\n}\n"],
      ['a thing or nothing is a filter', "export function own(maker: string, route: O) {\n  if (maker === 'own') return route;\n  return null;\n}\n"],
      ['a check of a type is code', "export function trim(value: unknown) {\n  if (typeof value === 'string') return 'yes it is';\n  return 'none';\n}\n"],
      ['it does more than pick', "export function kind(site: string) {\n  log(site);\n  if (site === 'cycling') return 'bicycle';\n  return 'hiking';\n}\n"],
      ['it works out something it does not pick by', "export function kind(site: string) {\n  const sent = track(site);\n  if (site === 'cycling') return 'bicycle';\n  return 'hiking';\n}\n"],
      ['four outcomes', "export function k(count: number) {\n  if (count === 1) return 'one';\n  if (count === 2) return 'two';\n  if (count === 3) return 'three';\n  return 'more';\n}\n"],
    ]) assert.deepEqual(picksOf([{ id: 'f', was: null, now: fns(t) }]), [], miss);
    assert.deepEqual(picksOf([{ id: 'f', was: fns(now), now: fns(now) }]), [], 'the same as before');
    assert.deepEqual(picksOf([{ id: 'f', was: fns(now), now: fns(now.replace('routeKind', 'siteKind')) }]), [], 'only renamed');
    assert.equal(picksOf([{ id: 'f', was: null, now: fns("export function own(maker: string, route: O) {\n  if (maker === 'mtb') return 'bike';\n  return 'foot';\n}\n") }]).length, 1, 'the near misses fail for their own reason');
    assert.equal(picksOf([{ id: 'f', was: null, now: fns("export function kind(site: string) {\n  const ride = site === 'cycling';\n  if (ride) return 'bicycle';\n  return 'hiking';\n}\n") }]).length, 1, 'a value it picks by');
  });
  it('draws who a yes-or-no function now takes, a case named by the builder', { skip: !parse && 'no code reader in this project' }, () => {
    const fns = (t: string | null) => (t == null ? null : readFunctions(parse!, 'takes.ts', t));
    const was = "/** Whether our router takes the request. */\nexport function ownTakes(req: Ask): boolean {\n  if (isBike(req.activity) || req.trip || (req.avoid?.length ?? 0) > 0) return false;\n  if (req.waypoints.length < 2) return false;\n  for (const leg of req.legs) {\n    if (leg.km > 50) return false;\n  }\n  return true;\n}\n";
    const now = was.replace('isBike(req.activity) || ', '');
    const [t] = takesOf([{ id: 'f', was: fns(was), now: fns(now) }]);
    assert.deepEqual([t.otherwise, t.sides], ['yes', { no: [{ t: 'trip', st: 'same' }, { t: 'any avoid', st: 'same' }, { t: 'fewer than 2 waypoints', st: 'same' }], yes: [{ t: 'is bike (activity)', st: 'moved' }] }]);
    const texts = [{ id: 'f', path: 'takes.ts', was, now }], fnsOf = (p: string, x: string | null) => fns(x);
    const bare = figuresOf({ texts, brief: { named: [], cards: [] }, fnsOf });
    assert.deepEqual([bare.figures.filter((f) => f.kind === 'takes').length, bare.notes], [1, ['names: who ownTakes takes: the case "is bike (activity)" needs a name in workflow/names.json: "isBike": "<at most four words>"']], 'a case in code words is drawn as the gap, and asks for a name');
    const tk = bare.figures.find((f) => f.kind === 'takes') as unknown as { sides: Record<string, { t: string }[]> };
    assert.ok(Object.values(tk.sides).flat().some((c) => c.t === 'Name needed'), 'never in code words');
    const named = figuresOf({ texts, brief: { named: [{ code: 'isBike', t: 'Bike rides' }], cards: [] }, fnsOf });
    assert.deepEqual([named.notes, (named.figures.find((f) => f.kind === 'takes') as unknown as { sides: { yes: unknown[] } }).sides.yes], [[], [{ t: 'Bike rides', st: 'moved', by: 'brief' }]]);
    assert.deepEqual(figureText({ ...named.figures.find((f) => f.kind === 'takes'), title: 'Who it takes' } as never), ['Who it takes', '  No when: trip, any avoid, fewer than 2 waypoints', '  Yes, otherwise: Bike rides (moved here)'], 'its two answers, each with its cases; a case that moved says so');
    assert.deepEqual(figureText({ kind: 'takes', title: 'T', otherwise: 'no', sides: { yes: [{ t: 'a ride', st: 'new' }, { t: 'a trip', st: 'gone' }], no: [{ t: 'anything else', st: 'same' }] } } as never), ['T', '  Yes when: a ride (new), a trip (taken out)', '  No, otherwise: anything else']);
    assert.deepEqual(takesOf([{ id: 'f', was: fns(now), now: fns(now.replace('> 0) return false', '> 1) return false')) }]).map((x) => x.sides.no?.map((c) => c.st)), [['same', 'new', 'same', 'gone']], 'a case changed is new, the old one struck');
    assert.deepEqual(takesOf([{ id: 'f', was: fns(now), now: fns(now.replace('length < 2', 'length < 3')) }]).map((x) => [x.sides.no?.map((c) => c.t + ' ' + c.st), x.sides.yes]), [[['trip same', 'any avoid same', 'fewer than 3 waypoints new', 'fewer than 2 waypoints gone'], []]], 'an edited case is not moved');
    const not = "/** Whether it takes it. */\nexport function takes(req: Ask): boolean {\n  if (!isAllowed(req.activity) || isOneOf(req.a || req.b)) return false;\n  return true;\n}\n";
    const [w] = takesOf([{ id: 'f', was: fns(not), now: fns(not.replace('return false;', 'return false;\n  if (req.trip) return false;')) }]);
    assert.deepEqual(w.sides.no?.map((c) => c.t), ['no is allowed (activity)', 'is one of (a or b)', 'trip'], 'an or inside brackets is one case');
    const nf = figuresOf({ texts: [{ id: 'f', path: 'takes.ts', was: not, now: not.replace('return false;', 'return false;\n  if (req.trip) return false;') }], brief: { named: [{ code: 'isAllowed', t: 'a sport it knows' }], cards: [] }, fnsOf });
    assert.deepEqual(nf.notes, ['names: who takes takes: the case "is one of (a or b)" needs a name in workflow/names.json: "isOneOf": "<at most four words>"'], 'a case that stayed asks for words too; a named call keeps its no');
    assert.deepEqual(takesOf([{ id: 'f', was: fns(not), now: fns(not.replace('return false;', 'return false;\n  if (!(req.trip || req.loop)) return false;')) }])[0].sides.no?.map((c) => c.t).at(-1), 'no trip or loop', 'a no before an or stays one case');
    const cap = figuresOf({ texts: [{ id: 'f', path: 'takes.ts', was: not, now: not.replace('return false;', 'return false;\n  if (req.km > MAX_KM) return false;') }], brief: { named: [{ code: 'isAllowed', t: 'a sport it knows' }, { code: 'isOneOf', t: 'one of two' }, { code: 'MAX_KM', t: 'too long' }], cards: [] }, fnsOf });
    assert.deepEqual(cap.notes, [], 'a setting in a case is named too');
    const part = figuresOf({ texts: [{ id: 'f', path: 'takes.ts', was: not, now: not.replace('return false;', 'return false;\n  if (isOne(req.a) && isBike(req.activity)) return false;') }], brief: { named: [{ code: 'isAllowed', t: 'a sport it knows' }, { code: 'isOneOf', t: 'one of two' }, { code: 'isBike', t: 'Bike rides' }], cards: [] }, fnsOf });
    assert.deepEqual([part.figures.filter((f) => f.kind === 'takes').length, part.notes.length], [1, 1], 'a case named only in part is drawn with the gap, and asks');
    for (const [miss, a, b] of [['a yes first can overrule', "export function t(req: Ask): boolean {\n  if (req.vip) return true;\n  if (req.trip) return false;\n  return true;\n}\n", "export function t(req: Ask): boolean {\n  if (req.vip) return true;\n  if (req.trip || req.night) return false;\n  return true;\n}\n"], ['an if that does more', now, now.replace('if (req.trip || ', 'if (req.trip) {\n    log(req);\n    return false;\n  }\n  if (')], ['a loop changed', now, now.replace('leg.km > 50', 'leg.km > 60')], ['the same cases', now, now.replace('return true;', '// all checked\n  return true;')], ['no yes-or-no at the end', now.replace('return true;', 'return go(req);'), now.replace('return true;', 'return go(req);').replace('req.trip || ', '')], ['a new function', null, now]] as const)
      assert.deepEqual(takesOf([{ id: 'f', was: fns(a), now: fns(b) }]), [], miss);
  });
  it('counts how big a change really is, by kind of file', () => {
    const is = { isApp: (f: string) => f.startsWith('src/') && !f.includes('/tests/'), isTest: (f: string) => f.startsWith('tests/'), isCode: (f: string) => /\.ts$/.test(f), isMade: (f: string) => f === 'package-lock.json' };
    const row = (path: string, binary = false) => ({ path, added: binary ? 0 : 3, removed: binary ? 0 : 1, binary });
    assert.equal(sizeOf([row('src/a.ts'), row('tests/a.test.ts')], is), null, 'a small change with nothing binary needs no figure');
    const s = sizeOf([row('src/a.ts'), row('src/b.ts'), row('tests/a.test.ts'), row('tests/fixtures/x.bin', true), row('src/router/tests/fixtures/y.json'), row('README.md'), row('src/api/spec/routes.ts'), row('package-lock.json'), row('assets/logo.png', true)], is)!;
    assert.equal(s.title, '9 files, 3 of them app code', 'app code as the page counts it, even in a spec folder');
    assert.deepEqual(s.groups.map((g) => [g.label, g.files, g.lines, g.binary]), [['app code', 3, 12, 0], ['tests', 1, 4, 0], ['test data', 2, 4, 1], ['docs', 1, 4, 0], ['written by a tool', 1, 4, 0], ['the rest', 1, 0, 1]]);
    const big = sizeOf(Array.from({ length: 21 }, (_, i) => row('docs/p' + i + '.md')), is)!;
    assert.deepEqual([big.title, big.groups.length], ['21 files, none of them app code', 1], 'over 20 files');
    assert.deepEqual(figureText(s as never), ['9 files, 3 of them app code',
      '  app code           ████████████████████████  3 files  12 lines', '  tests              ░░░░░░░░                  1 file   4 lines', '  test data          ░░░░░░░░░░░░░░░░          2 files  4 lines, 1 not text',
      '  docs               ░░░░░░░░                  1 file   4 lines', '  written by a tool  ░░░░░░░░                  1 file   4 lines', '  the rest           ░░░░░░░░                  1 file   not text'], 'a bar per kind of file, as long as its count; the app\'s code full, the rest lighter');
  });
  it('says the numbers a card states that no moved value holds', () => {
    const pairs = valuePairs([{ id: 'n1', path: 'a.ts', was: 'const WAIT_MS = 1500;', now: 'const WAIT_MS = 600;' }]);
    assert.deepEqual(numbersNotRead('It waited 1.5 seconds, now 0.6, for 3 letters, 2 taps, 0 errors.', pairs), ['3', '2', '0'], 'a whole number is checked exactly');
    const steps = valuePairs([{ id: 'n1', path: 'a.ts', was: 'const GOAL_STEPS = 10000;', now: 'const GOAL_STEPS = 12500;' }]);
    assert.deepEqual(numbersNotRead('Now 12 500 steps, was 10,000.', steps), [], 'a number written as the page writes it is one number');
    const odd = valuePairs([{ id: 'n1', path: 'a.ts', was: 'const WAIT_MS = 1000;\nconst SHARE = 1 / 2;', now: 'const WAIT_MS = 1234;\nconst SHARE = 1 / 3;' }]);
    assert.deepEqual(numbersNotRead('It waits 1.23 seconds for 33% of it.', odd), [], 'a number as rounded as the page shows it');
  });
});

describe('a figure\'s title is one fixed sentence', () => {
  const names: Record<string, string> = { WARM_WAIT_MS: 'Pause before loading', CHUNK: 'Map squares per batch', warmRadiusM: 'Map loaded round start', 'warmRadiusM.km': 'Route length', ownTakes: 'Our own router', bike: 'the bike profile', isEmpty: 'Saved routes', isBike: 'Bike rides' };
  const nameOf = (k: string) => names[k] ?? null;
  it('says each kind of figure in its own pattern, from the names and the values', () => {
    assert.equal(figureSentence({ name: 'WARM_WAIT_MS', was: 1500, now: 600, unit: 'ms' }, nameOf, null), 'Pause before loading went from 1.5 s to 0.6 s');
    assert.equal(figureSentence({ name: 'CHUNK', now: 24, unit: '', shape: { kind: 'batch', of: 'cells' } }, nameOf, null), 'Map squares per batch is now 24 at a time');
    assert.equal(figureSentence({ name: 'WARM_WAIT_MS', now: 600, unit: 'ms', shape: { kind: 'wait', again: true } }, nameOf, 'The map warmer'), 'The map warmer now waits 0.6 s after the last input');
    assert.equal(figureSentence({ kind: 'range', fn: 'warmRadiusM', input: 'warmRadiusM.km', min: 3000, max: 10000, unit: 'm' }, nameOf, null), 'Map loaded round start now goes from 3 km to 10 km, depending on route length');
    assert.equal(figureSentence({ kind: 'takes', key: 'ownTakes', sides: { yes: [{ t: 'Bike rides', st: 'moved' }], no: [{ t: 'trip', st: 'same' }] } }, nameOf, null), 'Bike rides now go to our own router');
    assert.equal(figureSentence({ kind: 'picks', key: 'profileFor', options: [{ v: '"bike"', when: 'a ride', fresh: true }, { v: '"foot"', when: '', fresh: false }] }, nameOf, null), 'A ride now gets the bike profile');
    assert.equal(figureSentence({ kind: 'stops', key: 'isEmpty', stops: [{ t: 'nothing is saved', fresh: true }] }, nameOf, null), 'Saved routes now do nothing when nothing is saved');
    assert.equal(figureSentence({ kind: 'stops', key: 'isEmpty', stops: [{ t: 'the list is empty', fresh: false }, { t: 'it is offline', fresh: false }] }, nameOf, null), 'Saved routes do nothing when the list is empty or it is offline');
    assert.equal(figureSentence({ kind: 'range', fn: 'warmRadiusM', input: 'warmRadiusM.km', min: 3000, max: 10000, k: 200, unit: 'm', was: { min: 3000, max: 10000, k: 100 } }, nameOf, null), 'Map loaded round start now goes from 3 km to 10 km, depending on route length, and grows faster with it than before');
    assert.equal(figureSentence({ kind: 'picks', key: 'p', options: [{ v: '"bike"', when: 'isHike says so', fresh: true }] }, nameOf, null), 'Name needed says so now gets the bike profile', 'a code name inside a case is the gap');
  });
  it('agrees with a name of many things, and says a value that was none', () => {
    assert.equal(figureSentence({ name: 'isBike', now: 2, unit: '' }, nameOf, null), 'Bike rides are now 2');
    assert.equal(figureSentence({ name: 'WARM_WAIT_MS', was: null, now: 600, unit: 'ms' }, nameOf, null), 'Pause before loading went from none to 0.6 s');
  });
  it('says the gap where a name is missing, never the code', () => {
    assert.equal(figureSentence({ name: 'WARM_MAX_M', was: 5000, now: 10000, unit: 'm' }, nameOf, null), 'Name needed went from 5 km to 10 km');
    assert.equal(figureSentence({ kind: 'picks', key: 'p', options: [{ v: '"mtb"', when: 'off road', fresh: true }] }, nameOf, null), 'Off road now gets name needed');
    assert.equal(figureSentence({ kind: 'picks', key: 'p', options: [{ v: 'BIKE_PROFILE', when: 'a ride', fresh: true }] }, nameOf, null), 'A ride now gets name needed', 'a bare code value too');
    assert.equal(figureSentence({ kind: 'picks', key: 'p', options: [{ v: 'Bike rides', when: 'a ride', fresh: true }] }, nameOf, null), 'A ride now gets Bike rides', 'words stay words');
  });
});

describe('a figure with much to say', () => {
  it('stays within the width: a long title, many cases and a long condition go on the next line, never past 100 characters', () => {
    const long = 'a case that says a good deal about when it counts';
    const takes = { id: 'f', name: 'takes', kind: 'takes', otherwise: 'yes', sides: { no: Array.from({ length: 6 }, () => ({ t: long, st: 'new' })), yes: [{ t: 'anything else', st: 'same' }] },
      title: 'Who it takes now, said in a sentence that goes on for a good deal longer than a single line of the figure can hold', why: ('it changed because ' + long + ', ').repeat(3) };
    const picks = { id: 'f', name: 'picks', title: 'Kind', kind: 'picks', options: [{ v: '"a value with a very long name indeed"', when: (long + ' and ').repeat(3) + 'more', fresh: true }, { v: '"other"', when: '', fresh: false }] };
    for (const f of [takes, picks]) {
      const lines = figureText(f as never);
      assert.ok(lines.every((l) => [...l].length <= 100), lines.filter((l) => [...l].length > 100).join('\n'));
      assert.ok(lines.join(' ').replace(/\s+/g, ' ').includes(long), 'nothing is cut');
    }
  });
});
