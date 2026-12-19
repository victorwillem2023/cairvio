// The code read aloud for the change page's steps (lib/codereader.mjs, lib/steps.mjs): sentences by fixed rules, a function's
// own comment used only when its name is the project's only one, a step marked as before, changed or new against the old
// code, code that moved found as moved, and the way a request goes read from the imports.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compareSteps, loadParser, projectWords, readFunctions } from '../../payload/workflow/tools/lib/codereader.mjs';
import { changeSteps, importersOf, leaning, wayThrough } from '../../payload/workflow/tools/lib/steps.mjs';

const parse = await loadParser(process.cwd());
const RULE = `/** Whether our router takes the request. */
export function ownTakes(req: Ask): boolean {
  if (req.trip || (req.avoid?.length ?? 0) > 0) return false;
  if (req.waypoints.length < 2) return false;
  return true;
}`;

describe('the code read aloud', () => {
  it('says how many, each one of a list, and a field by its comment', { skip: !parse && 'no @babel/parser in this project' }, () => {
    const types = "interface Route {\n  /** The route's points, in order. */\n  lines: number[][];\n}\n";
    const t = "export function go(r: Route, cards: Card[], nodes: N[]) {\n  if (!r.lines.length) return;\n  if (cards.length < 3) return [];\n  for (const c of cards) {\n    if (!c) continue;\n    show(c);\n  }\n  for (let i = 0; i < 3; i++) tick();\n  while (busy()) wait();\n  const parts = [...new Set(nodes.map((n) => n.part))];\n  const open = cards.filter((c) => c.open);\n  if (cards.some((c) => c.late)) warn();\n}\n";
    const [f] = readFunctions(parse!, 'a.ts', t, projectWords([['t.ts', types], ['a.ts', t]])) ?? [];
    const say = (code: string, more: [string, string][] = []) => (readFunctions(parse!, 'b.ts', code, projectWords([...more, ['b.ts', code]])) ?? []).map((x) => x.steps.map((s) => s.t));
    assert.deepEqual(say("function a(statuses: S[], buses: B[]) {\n  for (const s of statuses) go(s);\n  return buses.map((b) => b.id);\n}\n")[0], ['Goes over each status:', 'Go (the status)', 'Gives back the bus id of each bus']);
    assert.deepEqual(say("function a(caches: C[], houses: H[], matches: M[]) {\n  for (const c of caches) go(c);\n  for (const h of houses) go(h);\n  for (const m of matches) go(m);\n}\n")[0].filter((t) => t.startsWith('Goes')), ['Goes over each cache:', 'Goes over each house:', 'Goes over each match:']);
    assert.deepEqual(say("function f(d: Day, late: boolean) {\n  if (late) {\n    const d = plan.next();\n    show(d);\n  }\n  save(d);\n}\n")[0], ['When late:', 'Works out a value: the plan: next', 'Show (that value)', 'Save (d)'], "a block's short name ends with it");
    assert.deepEqual(say("function a(gpx: Gpx) {\n  if (!gpx.lines.length) return;\n}\n", [['t.ts', types], ['g.ts', 'class Gpx {\n  lines: string[] = []\n}\ntype H = { lines: string[], n: number }\n']])[0], ['When no lines: stops here'], 'a declaration with a value, or in a one-line type');
    assert.deepEqual(say("function a(cards: C[]) {\n  let n = cards.at(0);\n  if (n > 3) warn();\n}\n")[0], ['Works out n: the cards: at (0)', 'When n more than 3:', 'Warn'], 'a let keeps its name');
    assert.deepEqual(say("function a(e: number) {\n  try { run(); } catch (e) { log(e); }\n  emit(e);\n}\nexport const b = (e: number) => handle(e);\n"), [['Run', 'If that fails:', 'Log (the failure)', 'Emit (e)'], ['Gives back handle (e)']], 'the failure only in its catch, and only in its function');
    assert.deepEqual(say("function a(file: F) {\n  if (file.size > 1024) return;\n}\n")[0], ['When file size more than 1024: stops here'], 'a size is no count');
    assert.deepEqual(say("function a(gpx: Gpx) {\n  if (!gpx.lines.length) return;\n}\n", [['t.ts', types], ['g.ts', 'interface Gpx {\n  lines: string[];\n}\n']])[0], ['When no lines: stops here'], 'a field of that name without the comment could be either');
    assert.deepEqual(say("function a(cards: C[], password: string, res: R) {\n  for (const c of cards) c.save();\n  if (password.length < 8) return;\n  const ok = res.status === 200;\n  if (!ok) return;\n}\n")[0], ['Goes over each card:', 'The card: save', 'When password length less than 8: stops here', 'Works out ok: status is 200', 'When no ok: stops here'], 'one article; a text is no list; a test keeps its name');
    assert.deepEqual(say("function a(opts: Opts) {\n  if (opts.lines > 3) go();\n}\n", [['t.ts', types], ['o.ts', 'interface Opts {\n  /** How many lines to show. */\n  lines: number;\n}\n']])[0], ['When lines more than 3:', 'Go'], 'a field commented another way elsewhere');
    assert.deepEqual(f.steps.map((s) => s.t), ["When no route's points: stops here", 'When fewer than 3 cards: gives back an empty list', 'Goes over each card:', 'When no card: skips it', 'Show (the card)', 'Goes over each one in turn:', 'Tick', 'Goes over each one in turn:', 'Wait', 'Works out parts: the part of each node, each once', 'Works out open: the cards where open', 'When any card where late:', 'Warn']);
  });
  it('reads a function as sentences, titled by its own comment', { skip: !parse && 'no @babel/parser in this project' }, () => {
    const [f] = readFunctions(parse!, 'takes.ts', RULE) ?? [];
    assert.equal(f.key, 'ownTakes');
    assert.equal(f.title, 'whether our router takes the request');
    assert.deepEqual(f.steps.map((s) => s.t), ['When trip or any avoid: gives back no', 'When fewer than 2 waypoints: gives back no', 'Gives back yes']);
  });
  it('finds methods and functions held in an object, and says a call by the comment of a name defined once only', { skip: !parse && 'no parser' }, () => {
    const words = projectWords([['a.ts', '/** The cache key of a request. */\nfunction keyOf(r) { return 1; }\n/** The total of a basket. */\nfunction total(x) {}\n'], ['b.ts', 'function total(y) {}\n']]);
    assert.equal(words.doc.get('keyOf'), 'the cache key of a request');
    assert.equal(words.doc.has('total'), false, 'two functions called total: either could be meant');
    const fns = readFunctions(parse!, 'r.ts', 'class Router { route(r) { const key = keyOf(r); return total(key); } }\nconst api = { load: () => 1 };\n', words) ?? [];
    assert.deepEqual(fns.map((f) => f.key), ['Router.route', 'api.load']);
    assert.deepEqual(fns[0].steps.map((s) => s.t), ['Works out key: the cache key of a request', 'Gives back total (key)']);
  });
  it('says a file it cannot read is unread, never that its functions went, and reads markup in a .js file', { skip: !parse && 'no parser' }, () => {
    assert.equal(readFunctions(parse!, 'a.ts', 'export function a( {'), null);
    assert.deepEqual(readFunctions(parse!, 'Basket.js', 'export function Basket() { return <div>{1}</div>; }')?.map((f) => f.key), ['Basket']);
    const half = changeSteps(parse!, [{ path: 'a.ts', was: 'export function a() {}', now: 'export function a( {' }], {})['a.ts'];
    assert.deepEqual([half.unread, half.fns, half.order], [true, [], null]);
  });
  it('marks each step as before, changed or new, a changed one beside the line it replaced', () => {
    const was = [{ d: 0, t: 'Works out opts: a' }, { d: 0, t: 'Works out key: k' }, { d: 0, t: 'Gives back route' }];
    const now = [{ d: 0, t: 'Works out profile: p' }, { d: 0, t: 'Works out opts: b' }, { d: 0, t: 'Works out key: k2' }, { d: 0, t: 'Gives back route' }];
    const c = compareSteps(was, now);
    assert.deepEqual(c.steps.map((s) => [s.st, s.was ?? '']), [['new', ''], ['changed', 'Works out opts: a'], ['changed', 'Works out key: k'], ['same', '']]);
    assert.deepEqual(compareSteps(was, now.slice(3)).gone, ['Works out opts: a', 'Works out key: k']);
  });
  it('finds code that moved to another file, unchanged or changed, and what is gone', { skip: !parse && 'no parser' }, () => {
    const was = 'export function a(x) { return x + 1; }\nexport function b(x) { return x * 2; }\nexport function c() { return 0; }\n';
    const out = changeSteps(parse!, [{ path: 'old.ts', was, now: '' }, { path: 'new.ts', was: null, now: 'export function a(x) { return x + 1; }\nexport function b(x) { return x * 3; }\n' }], {});
    assert.deepEqual(out['new.ts'].fns.map((f) => [f.key, f.st, f.from]), [['a', 'moved', 'old.ts'], ['b', 'movedChanged', 'old.ts']]);
    assert.deepEqual(out['new.ts'].moved, [{ from: 'old.ts', same: 1, changed: ['b'] }]);
    assert.deepEqual(out['old.ts'].fns.map((f) => [f.key, f.st]), [['c', 'removed']]);
    assert.deepEqual(out['old.ts'].movedOut, [{ to: 'new.ts', n: 2 }], 'the file it left says where it went');
  });
  it('finds the way a request goes through two changed files, led in from a screen, and what leans on a file', () => {
    const imports = new Map([['web/page.ts', ['web/form.ts']], ['web/form.ts', ['core/a.ts']], ['core/a.ts', ['core/b.ts', 'core/x.ts']], ['core/b.ts', []], ['core/x.ts', []]]);
    const screen = (f: string) => f.startsWith('web/');
    assert.deepEqual(wayThrough(imports, new Set(['core/a.ts', 'core/b.ts']), screen)?.map((s) => s.path), ['web/form.ts', 'core/a.ts', 'core/b.ts']);
    assert.equal(wayThrough(imports, new Set(['core/b.ts', 'core/x.ts']), screen), null, 'two changed files no chain joins: no way');
    assert.deepEqual(leaning('core/b.ts', imports, importersOf(imports), screen), { seen: ['web/form.ts', 'web/page.ts'], askedBy: ['core/a.ts'], asks: [] });
  });
});
