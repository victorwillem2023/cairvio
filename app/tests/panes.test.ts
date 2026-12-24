import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { changesOf, forgetTrees, openIn, PaneShelf, readPane, treeOfCommit, viewerOf, worthAPane } from '../src/engine/panes';
import { handlePanes } from '../src/main/panes';
import { makePane, whyNot } from '../src/pane/make.mjs';
import { differs, sentence, type Answer, type PaneOpen, type PanesNow } from '../src/shared/pane';
import type { Find, SessionInfo } from '../src/shared/types';

// what Windows does while a virus scanner reads a new folder
const hold = vi.hoisted((): { on?: ((from: string) => void) | undefined } => ({}));
vi.mock('node:fs', async (get) => { const fs = await get<typeof import('node:fs')>(); return { ...fs, renameSync: (from: string, to: string) => { hold.on?.(String(from)); fs.renameSync(from, to); } }; });

const root = mkdtempSync(join(tmpdir(), 'cairvio panes '));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const fresh = () => mkdtempSync(join(root, 'x '));
const git = (dir: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, encoding: 'utf8' }).trim();
const lay = (dir: string, files: Record<string, string>) => { for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), t); } return dir; };
const commit = (dir: string, files: Record<string, string>, say = 'x') => { lay(dir, files); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', say); return git(dir, 'rev-parse', 'HEAD'); };
const builder = (high: number) => `import { readFileSync } from 'node:fs';\nimport { wide } from './wide';\nimport half from 'half';\nimport table from './table.bin';\nexport const load = (f: string) => readFileSync(f);\nexport const build = (n: number): [number, number][] => [[0, 0], [wide, n * ${high}], [half(wide), table[0]!]];\n`;
const project = () => {
  const dir = fresh();
  git(dir, 'init', '-qb', 'main');
  commit(dir, { '.gitignore': 'node_modules\n', 'package.json': '{ "name": "maps", "scripts": { "test": "node --test" } }', 'src/map/build.ts': builder(1), 'src/map/wide.ts': 'export const wide = 100;\n', 'src/map/table.bin': '\x07', 'src/list.ts': 'export const list = 1;\n' }, 'Start');
  lay(dir, { 'node_modules/half/package.json': '{ "name": "half", "main": "index.js" }', 'node_modules/half/index.js': 'module.exports = (n) => n / 2;' });
  return dir;
};
const LOOK = `import { build } from 'part/src/map/build';
export const view = { x: 0, y: 0, width: 200, height: 200 };
export const controls = [{ id: 'n', label: 'Height', kind: 'slider', min: 0, max: 9, step: 1 }];
export const examples = [{ name: 'Low', state: { n: 1 } }];
export const tries = [{ n: 0 }, { n: 2 }];
export const run = (_: unknown, s: { n: number }) => ({ shapes: [{ line: build(s.n) }] });
`;
const pane = (dir: string, look = LOOK, more: Record<string, string> = {}) => lay(dir, { 'window.json': '{ "title": "Map builder", "does": "What the map looks like." }', 'look.ts': look, ...more });
const runs = (code: string, n: number) => { const g = globalThis as unknown as { cairvioLook: { run: (p: unknown, s: object) => Answer } }; (0, eval)(code); return g.cairvioLook.run(undefined, { n }); };
const find = (dir: string, more: Partial<Find> = {}): Find => ({ id: 'f', project: dir, kind: 'part', name: 'Map builder', does: 'Builds the map.', files: ['src/map/build.ts'], used: [], shows: 'the map it builds', ...more });
const line = (...line: [number, number][]) => ({ shapes: [{ line }] });

describe('what differs between two drawings', () => {
  it('lights up only the lines that are new, however they are cut up', () => {
    const d = differs(line([0, 0], [10, 0], [10, 10]), line([10, 0], [0, 0], [0, 30]), 0.01);
    expect(d).toMatchObject({ kind: 'moved', gone: [{ line: [[10, 0], [10, 10]] }], fresh: [{ line: [[0, 0], [0, 30]] }], length: 30 });
    expect(sentence(d, line(), { name: 'km', is: 10 })).toBe('3.0 km is new.');
  });
  it('knows the same lines the other way round, a dot that came in, and numbers that changed', () => {
    expect(differs(line([0, 0], [10, 0], [10, 10]), line([10, 10], [10, 0], [0, 0]), 0.01).kind).toBe('turned');
    const dots = (...n: number[]): Answer => ({ shapes: n.map((x) => ({ dot: [x, 0] })) });
    expect(sentence(differs(dots(1, 1), dots(1, 1, 1, 5), 0.01), dots())).toBe('2 things came in.');
    expect(sentence(differs({ ...dots(1), facts: { A: 1 } }, { ...dots(1), facts: { A: 2 } }, 0.01), dots())).toBe('It looks the same, but the numbers below it changed.');
    expect(differs(dots(1), dots(1.000001), 0.01).kind).toBe('same');
  });
  it('sees a line that is drawn in another way, and a picture that moved', () => {
    const d = differs({ shapes: [{ line: [[0, 0], [9, 0]], tone: 'way' }] }, { shapes: [{ line: [[0, 0], [9, 0]], tone: 'water' }] }, 0.01);
    expect(d).toMatchObject({ kind: 'moved', length: 0, restyled: 1 });
    expect(sentence(d, line(), { name: 'km', is: 1 })).toBe('Some lines are drawn in another way.');
    const pic = (x: number): Answer => ({ shapes: [{ pixels: new Uint8ClampedArray(4), across: 1, at: [x, 0], size: [2, 2] }] });
    expect([differs(pic(0), pic(5), 0.01).kind, differs(pic(0), pic(0), 0.01).kind]).toEqual(['moved', 'same']);
  });
  it('takes no other order, no other cut and no rounding for a change', () => {
    const two: Answer = { shapes: [{ line: [[0, 0], [5, 0]] }, { line: [[5, 0], [5, 5]] }] };
    for (const same of [{ shapes: [...two.shapes].reverse() }, line([0, 0], [5, 0], [5, 5])]) expect(differs(two, same, 0.01).kind).toBe('same');
    expect(differs(line([30.06, 0], [90, 0]), line([30.059999999, 0], [90, 0]), 0.12).kind).toBe('same');
    expect(differs({ shapes: [{ dot: [30.06, 0] }] }, { shapes: [{ dot: [30.059999999, 0] }] }, 0.12).kind).toBe('same');
  });
  it('says so when only one of the two gives something', () => {
    const d = differs(line([0, 0], [1, 1]), { why: 'none' }, 0.01);
    expect([d.kind, sentence(d, line())]).toEqual(['one', 'Only the old version gives something here.']);
  });
  it('compares pictures by their pixels', () => {
    const pic = (...p: number[]): Answer => ({ shapes: [{ pixels: new Uint8ClampedArray(p.flatMap((v) => [v, v, v, 255])), across: 2, at: [0, 0], size: [2, 2] }] });
    expect(differs(pic(1, 2, 3, 4), pic(1, 2, 3, 4), 1).kind).toBe('same');
    expect(sentence(differs(pic(1, 2, 3, 4), pic(1, 2, 3, 99), 1), pic())).toBe('25% of the picture changed.');
  });
});

describe('the code in a window', () => {
  it('is the real code with its packages and data, and names every file of the project it runs', async () => {
    const dir = project(), { code, files } = await makePane({ look: pane(fresh()), root: dir });
    expect(files).toEqual(['src/map/build.ts', 'src/map/table.bin', 'src/map/wide.ts']);
    expect(runs(code, 3)).toEqual(line([0, 0], [100, 3], [50, 7]));
  });
  it('is the code of an earlier commit too, without a change to the project or its git', async () => {
    const dir = project(), before = git(dir, 'rev-parse', 'HEAD');
    commit(dir, { 'src/map/build.ts': builder(2) }, 'Map: twice as high');
    writeFileSync(join(dir, 'src/list.ts'), 'mine');
    const was = git(dir, 'status', '--porcelain'), tree = (await treeOfCommit(dir, before, join(root, 'trees'))).path;
    const { code } = await makePane({ look: pane(fresh()), root: tree, modules: [join(dir, 'node_modules')] });
    expect(runs(code, 3)).toEqual(line([0, 0], [100, 3], [50, 7]));
    expect(existsSync(join(tree, '.git'))).toBe(false);
    expect(git(dir, 'status', '--porcelain')).toBe(was);
  });
  it('brings along the code and what is small, what the window runs, and never more than the limit', async () => {
    const dir = project(), home = join(fresh(), 'trees'), at = commit(dir, { 'model.glb': 'x'.repeat(300_000), 'sky.glb': 'y'.repeat(300_000), 'é ü/small.txt': 'z' });
    const a = await treeOfCommit(dir, at, home, ['sky.glb']);
    expect([a.left, ...['model.glb', 'sky.glb', 'é ü/small.txt'].map((f) => readFileSync(join(a.path, f), 'utf8').length)]).toEqual([['model.glb'], 0, 300_000, 1]);
    const again = await treeOfCommit(dir, at, home, ['sky.glb']);
    expect(again.left).toEqual(['model.glb']);
    const b = await treeOfCommit(dir, at, home, ['model.glb', 'sky.glb'], { code: 2_000_000, other: 1000, all: 400_000 });
    expect(b.left).toHaveLength(1);
    // the first is still being read, the others are done with
    for (let n = 0; n < 9; n++) (await treeOfCommit(dir, commit(dir, { 'n.txt': `${n}` }), home)).done();
    expect(existsSync(a.path)).toBe(true);
    for (const t of [a, a, b]) t.done();
    expect(existsSync(a.path)).toBe(true); // it was asked for twice
    again.done();
    (await treeOfCommit(dir, commit(dir, { 'n.txt': 'last' }), home)).done();
    expect(existsSync(a.path)).toBe(false);
    expect(readdirSync(home).filter((n) => !n.endsWith('.left')).length).toBe(6);
    expect(readdirSync(home).length).toBe(12);
    forgetTrees('/another', home);
    expect(readdirSync(home).length).toBe(12);
    forgetTrees(dir, home);
    expect(readdirSync(home)).toEqual([]);
  });
  it('has the project’s own packages as they were in that version', async () => {
    const dir = project(), core = (n: number) => ({ 'packages/core/package.json': '{ "name": "@me/core", "main": "index.js" }', 'packages/core/index.js': `exports.high = ${n};\n` });
    const before = commit(dir, { ...core(1), 'src/map/high.ts': "import { high } from '@me/core';\nexport const up = high;\n" });
    commit(dir, core(2));
    mkdirSync(join(dir, 'node_modules/@me'));
    symlinkSync(join(dir, 'packages/core'), join(dir, 'node_modules/@me/core'), 'junction');
    const look = pane(fresh(), "import { up } from 'part/src/map/high';\nexport const run = () => up;"), modules = [join(dir, 'node_modules')];
    const old = await makePane({ look, root: (await treeOfCommit(dir, before, join(root, 'trees'))).path, modules, project: dir }), now = await makePane({ look, root: dir, modules });
    expect([runs(old.code, 1), runs(now.code, 1)]).toEqual([1, 2]);
    expect(old.files).toContain('packages/core/index.js');
  });
  it('brings in no file from outside the project', async () => {
    const dir = project(), secret = join(fresh(), 'secret.txt');
    writeFileSync(secret, 'mine');
    const go = (look: string) => makePane({ look: pane(fresh(), look), root: dir }).then(() => 'made', whyNot);
    expect(await go(`import s from ${JSON.stringify(secret)};\nexport const run = () => s;`)).toMatch(/outside the project/);
    expect(await go(`import s from ${JSON.stringify(`${secret}?raw`)};\nexport const run = () => s;`)).toMatch(/outside the project/);
    expect(await go("import s from 'part/src/gone';\nexport const run = () => s;")).toMatch(/This project has no src\/gone/);
  });
});

describe('a window that is kept', () => {
  it('needs a title and a look, holds no key and no link, and a newer one takes its place', () => {
    const shelf = new PaneShelf(join(fresh(), 'kept')), a = join(fresh(), 'map');
    pane(a);
    shelf.keep('/p', readPane(a, 'map'));
    writeFileSync(join(a, 'window.json'), '{ "title": "Map", "does": "Now better." }');
    shelf.keep('/p', readPane(a, 'map'));
    expect(shelf.of('/p').map((p) => p.does)).toEqual(['Now better.']);
    expect(shelf.of('/q')).toEqual([]);
    expect(() => readPane(pane(join(fresh(), 'b'), `const k = 'sk-ant-api03-${'a1B2'.repeat(12)}';`), 'b')).toThrow(/key/);
    const c = pane(join(fresh(), 'c'));
    if (process.platform !== 'win32') { symlinkSync(root, join(c, 'out')); expect(() => readPane(c, 'c')).toThrow(/link/); }
    expect(() => readPane(lay(fresh(), { 'window.json': '{ "title": "A", "does": "b" }' }), 'd')).toThrow(/look\.ts/);
  });
});

describe('a window that Windows holds on to', () => {
  const held = (path: (from: string) => boolean, times: number) => { let n = 0; hold.on = (from) => { if (path(from) && n++ < times) throw Object.assign(Error('EPERM: held'), { code: 'EPERM' }); }; return () => n; };
  const two = () => { const at = join(fresh(), 'kept'), shelf = new PaneShelf(at), a = join(fresh(), 'map'); pane(a); shelf.keep('/p', readPane(a, 'map')); writeFileSync(join(a, 'window.json'), '{ "title": "Map", "does": "Now better." }'); return { at, shelf, a }; };
  const inIt = (at: string) => readdirSync(join(at, readdirSync(at)[0]!));
  afterEach(() => { hold.on = undefined; });
  it('takes its place once it is let go', () => {
    const { at, shelf, a } = two(), n = held((f) => f.includes('.making-'), 2);
    shelf.keep('/p', readPane(a, 'map'));
    expect([n(), shelf.of('/p').map((p) => p.does), inIt(at)]).toEqual([3, ['Now better.'], ['map']]);
  });
  it('leaves the old one standing when it stays held', () => {
    const { at, shelf, a } = two();
    held((f) => f.includes('.making-'), 99);
    expect(() => shelf.keep('/p', readPane(a, 'map'))).toThrow('EPERM');
    // before anything looks at the shelf, because that repairs too
    expect(inIt(at)).toEqual(['map']);
    expect(shelf.of('/p').map((p) => p.does)).toEqual(['What the map looks like.']);
  });
  it('gets the old one back later when even that could not be put back', () => {
    const { at, shelf, a } = two();
    held((f) => /\.(?:making|before)-/.test(f), 999);
    expect(() => shelf.keep('/p', readPane(a, 'map'))).toThrow('EPERM');
    expect(shelf.of('/p')).toEqual([]);
    hold.on = undefined;
    expect([shelf.of('/p').map((p) => p.does), inIt(at)]).toEqual([['What the map looks like.'], ['map']]);
  });
});

describe('when a window is worth it', () => {
  const often = (dir: string) => { for (const n of [2, 3, 4, 5]) commit(dir, { 'src/map/build.ts': builder(n) }); return dir; };
  it('is for a part that shows something, changes often, runs in a page and has no viewer', async () => {
    const quiet = project(), dir = often(project());
    expect(await worthAPane(quiet, find(quiet))).toBeNull();
    expect(await worthAPane(dir, find(dir))).toBe(5);
    const { shows: _, ...plain } = find(dir);
    expect(await worthAPane(dir, plain)).toBeNull();
    expect(await worthAPane(dir, find(dir, { files: ['src/map/table.bin'] }))).toBeNull();
  });
  it('is not for one the project can show already', async () => {
    const dir = often(project()), scripts = (s: object) => commit(dir, { 'package.json': JSON.stringify({ scripts: s }) });
    commit(dir, { 'tools/see.ts': "import { build } from '../src/map/build';\nbuild(1);\n", 'tools/other.ts': "import { list } from '../src/list';\nlist;\n" });
    scripts({ 'view:list': 'tsx tools/other.ts' });
    expect(await viewerOf(dir, find(dir).files)).toBeUndefined();
    scripts({ 'view:map': 'tsx tools/see.ts' });
    expect(await viewerOf(dir, find(dir).files)).toBe('view:map');
    scripts({ inspector: 'vite tools' });
    expect(await worthAPane(dir, find(dir))).toBeNull();
    scripts({});
    commit(dir, { 'tools/viewer/index.html': '<script type="module" src="./main.ts"></script>', 'tools/viewer/main.ts': "import '../see';\n" });
    expect(await viewerOf(dir, find(dir).files)).toBe('tools/viewer/index.html');
  });
});

describe('the windows of a project', () => {
  const setUp = (dir: string, finds: Find[] = []) => {
    const at = fresh(), calls = new Map<string, (...a: never[]) => unknown>(), sessions: SessionInfo[] = [], told: string[] = [], sent: string[] = [];
    const tools = handlePanes((name, run) => { calls.set(name, run as never); }, {
      data: join(at, 'data'), trees: join(at, 'trees'), home: join(at, 'home'), notes: join(at, 'notes'), demo: false, scheme: 'cairvio-drawing', script: 'start();\r\n', known: (p) => p, mayChange: (p) => p,
      sessions: () => sessions, finds: () => finds, tell: (p) => told.push(p),
      start: (p, _w, title, send) => { const s = { id: `s${sessions.length + 1}`, project: p, title, state: 'working', stages: [] } as unknown as SessionInfo; sessions.push(s); sent.push(send(s.id)); return s.id; },
    });
    const call = async <T>(name: string, ...a: unknown[]) => (await (calls.get(name) as (...x: unknown[]) => unknown)(...a)) as T;
    const code = async (page: string, side: 'was' | 'now') => { const r = tools.answer(new URL(`${page}/${side}`).pathname); return r.status === 200 ? r.text() : null; };
    return { tools, call, sessions, told, sent, code, notes: join(at, 'notes'), dir };
  };
  it('are made by an agent after a press, and stand there once it is done', async () => {
    const dir = project();
    for (const n of [2, 3, 4, 5]) commit(dir, { 'src/map/build.ts': builder(n) }, `Map: ${n} times as high`);
    const w = setUp(dir, [find(dir)]);
    expect((await w.call<PanesNow>('panes', dir)).idea).toMatchObject({ name: 'Map builder', times: 5 });
    const id = await w.call<string>('pane-idea', dir, 'f', true), at = join(w.notes, id, 'window', 'map-builder');
    expect(w.sent[0]).toContain('part/');
    expect((await w.call<PanesNow>('panes', dir))).toMatchObject({ panes: [{ session: id }] });
    pane(at);
    // the agent can try it before it says it is ready
    expect(execFileSync(process.execPath, [join(w.notes, id, 'check-window.mjs'), at, dir], { encoding: 'utf8' })).toMatch(/Low: 1 shapes[\s\S]*It works/);
    w.sessions[0]!.state = 'quiet';
    w.tools.after(w.sessions[0]!);
    expect(w.told).toEqual([dir]);
    const now = await w.call<PanesNow>('panes', dir);
    expect(now).toEqual({ panes: [{ id: 'map-builder', title: 'Map builder', does: 'What the map looks like.' }] });
    expect(git(dir, 'status', '--porcelain')).toBe('');
  });
  it('show every change that touched the code they run, before and after', async () => {
    const dir = project();
    commit(dir, { 'src/list.ts': 'export const list = 2;\n' }, 'List: longer');
    const second = commit(dir, { 'src/map/wide.ts': 'export const wide = 60;\n' }, 'Map: smaller');
    const w = setUp(dir);
    new PaneShelf(join(w.notes, '..', 'data', 'kept')).keep(dir, readPane(pane(join(fresh(), 'map')), 'map'));
    const o = await w.call<PaneOpen>('pane-open', dir, 'map');
    // the first commit has nothing before it
    expect(o.changes.map((c) => c.title)).toEqual(['Map: smaller']);
    expect(o.change).toBe(second);
    // one that only changed the words around the code is passed by
    commit(dir, { 'src/map/wide.ts': '// how wide it is\nexport const wide = 60;\n' }, 'Map: says more');
    expect(await w.call<PaneOpen>('pane-open', dir, 'map')).toMatchObject({ change: second, changes: [{ title: 'Map: says more', same: true }, { title: 'Map: smaller' }] });
    expect(runs((await w.code(o.page, 'was'))!, 1)).toEqual(line([0, 0], [100, 1], [50, 7]));
    expect(runs((await w.code(o.page, 'now'))!, 1)).toEqual(line([0, 0], [60, 1], [30, 7]));
    const page = w.tools.answer(new URL(o.page).pathname);
    // the one script there is, known by its content: a nonce would go along to what it imports, and to a page inside it
    const [, only] = /<script>([\s\S]*?)<\/script>/.exec(await page.text())!;
    expect(/script-src ([^;]*)/.exec(page.headers.get('content-security-policy')!)![1]).toBe(`'sha256-${createHash('sha256').update(only!).digest('base64')}' 'wasm-unsafe-eval'`);
    expect(only).toBe('start();\n');
    expect(page.headers.get('content-security-policy')).toMatch(/default-src 'none'.*connect-src cairvio-drawing:\/\/window;.*sandbox allow-scripts$/);
    expect(w.tools.answer('/000000000000000000').status).toBe(404);
  });
  it('are the newest ones, and never come back from an old session', async () => {
    const dir = project(), w = setUp(dir, [find(dir, { name: 'Route picker' })]);
    for (const n of [2, 3, 4, 5]) commit(dir, { 'src/map/build.ts': builder(n) });
    const id = await w.call<string>('pane-idea', dir, 'f', true), s = w.sessions[0]!, at = join(w.notes, id, 'window', 'map');
    const done = (state: string) => { s.state = state as SessionInfo['state']; w.tools.after(s); };
    pane(at); done('quiet');
    // the agent gave it another name than the suggestion had
    expect(await w.call<PanesNow>('panes', dir)).toMatchObject({ panes: [{ id: 'map' }] });
    expect((await w.call<PanesNow>('panes', dir)).idea).toBeUndefined();
    expect(w.tools.along(dir, 'Route picker')).toContain('look/');
    const first = await w.call<PaneOpen>('pane-open', dir, 'map');
    pane(at, LOOK.replace('line: build(s.n)', 'line: build(s.n + 1)')); done('working'); done('quiet');
    const second = await w.call<PaneOpen>('pane-open', dir, 'map');
    expect([runs((await w.code(first.page, 'now'))!, 1), runs((await w.code(second.page, 'now'))!, 1)]).toEqual([line([0, 0], [100, 5], [50, 7]), line([0, 0], [100, 10], [50, 7])]);
    await w.call('pane-drop', dir, 'map');
    s.closed = 1; done('quiet');
    expect(await w.call<PanesNow>('panes', dir)).toEqual({ panes: [] });
  });
  it('show work that is still open, with what isn’t committed yet', async () => {
    const dir = project(), folder = `${dir}-lower`, w = setUp(dir);
    new PaneShelf(join(w.notes, '..', 'data', 'kept')).keep(dir, readPane(pane(join(fresh(), 'map')), 'map'));
    git(dir, 'worktree', 'add', '-qb', 'lower', folder);
    w.sessions.push({ id: 'open', project: dir, title: 'Lower hills', state: 'quiet', stages: [], changes: [{ topic: 'lower' }] } as unknown as SessionInfo);
    expect((await w.call<PaneOpen>('pane-open', dir, 'map')).changes).toEqual([]);
    writeFileSync(join(folder, 'src/map/build.ts'), builder(0.5));
    expect(await openIn(dir, folder, ['src/map/build.ts'])).toBe(git(dir, 'rev-parse', 'HEAD'));
    const o = await w.call<PaneOpen>('pane-open', dir, 'map');
    expect(o).toMatchObject({ change: 'open', changes: [{ title: 'Lower hills', session: 'open' }] });
    expect([runs((await w.code(o.page, 'was'))!, 2), runs((await w.code(o.page, 'now'))!, 2)]).toEqual([line([0, 0], [100, 2], [50, 7]), line([0, 0], [100, 1], [50, 7])]);
  });
  it('say why when the code before a change can’t run in them', async () => {
    const dir = project();
    commit(dir, { 'src/map/build.ts': builder(1).replace('const build', 'const make') }, 'Map: another name');
    commit(dir, { 'src/map/build.ts': builder(1) }, 'Map: its old name');
    const w = setUp(dir);
    new PaneShelf(join(w.notes, '..', 'data', 'kept')).keep(dir, readPane(pane(join(fresh(), 'map')), 'map'));
    const o = await w.call<PaneOpen>('pane-open', dir, 'map');
    expect(await w.code(o.page, 'was')).toBeNull();
    expect(o.note).toMatch(/nothing to compare/);
    expect((await changesOf(dir, ['src/map/build.ts'])).length).toBe(2);
  });
  it('say in plain words why nothing can be compared, and name a file that was too large', async () => {
    const dir = project(), w = setUp(dir), log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    commit(dir, { 'src/map/big.json': `"${'x'.repeat(2_100_000)}"`, 'src/map/wide.ts': "import big from './big.json';\nexport const wide = big.length;\n" });
    commit(dir, { 'src/map/wide.ts': 'export const wide = 60;\n' });
    new PaneShelf(join(w.notes, '..', 'data', 'kept')).keep(dir, readPane(pane(join(fresh(), 'map')), 'map'));
    const note = async () => (await w.call<PaneOpen>('pane-open', dir, 'map')).note;
    expect(await note()).toMatch(/^There is nothing to compare\. It needs “src\/map\/big\.json”, and that file is too large/);
    commit(dir, { 'src/map/build.ts': 'const = 1;' });
    await expect(note()).rejects.toThrow('This window doesn’t fit your project anymore. There is a mistake in the code it runs.');
    expect(log.mock.calls.at(-1)![1]).toMatch(/src\/map\/build\.ts:1/);
    log.mockRestore();
    w.tools.forget(dir);
    expect(readdirSync(join(w.notes, '..', 'trees'))).toEqual([]);
  });
  it('name no file that has nothing to do with it, and know a note of large file storage', async () => {
    const dir = project(), w = setUp(dir), log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const start = git(dir, 'rev-parse', 'HEAD'), note = async () => (await w.call<PaneOpen>('pane-open', dir, 'map')).note;
    new PaneShelf(join(w.notes, '..', 'data', 'kept')).keep(dir, readPane(pane(join(fresh(), 'map')), 'map'));
    const was = async (files: Record<string, string>) => { git(dir, 'reset', '-q', '--hard', start); commit(dir, files); commit(dir, { 'src/map/wide.ts': 'export const wide = 60;\n' }); return note(); };
    expect(await was({ 'vendor/three.js': `//${'x'.repeat(2_100_000)}`, 'src/map/wide.ts': "import three from 'three';\nexport const wide = three;\n" })).toMatch(/^The part wasn’t there yet.*It needs “three”, and that isn’t there/);
    expect(await was({ 'src/map/my map.glb': 'x'.repeat(300_000), 'src/map/wide.ts': "import map from './my map.glb';\nexport const wide = map.length;\n" })).toMatch(/^There is nothing to compare\. It needs “src\/map\/my map\.glb”, and that file is too large/);
    expect(await was({ 'src/map/t.json': 'version https://git-lfs.github.com/spec/v1\noid sha256:1\nsize 9\n', 'src/map/wide.ts': "import t from './t.json';\nexport const wide = t.n;\n" })).toMatch(/^There is nothing to compare\. It needs “src\/map\/t\.json”, and that file is in large file storage/);
    // a scanner that keeps holding the new folder
    hold.on = (from) => { if (from.includes('trees')) throw Object.assign(Error('EPERM: held'), { code: 'EPERM' }); };
    expect(await was({ 'src/map/wide.ts': 'export const wide = 7;\n' })).toBe('You see how it is now. The code of an older version can’t be laid ready right now. Open the window again in a moment.');
    hold.on = undefined;
    log.mockRestore();
  });
  it.skipIf(process.platform !== 'linux')('show a project with a file name that is no UTF-8', async () => {
    const dir = project(), w = setUp(dir);
    writeFileSync(Buffer.concat([Buffer.from(`${dir}/caf`), Buffer.from([0xe9]), Buffer.from('.txt')]), 'x');
    commit(dir, { 'src/map/wide.ts': 'export const wide = 60;\n' });
    new PaneShelf(join(w.notes, '..', 'data', 'kept')).keep(dir, readPane(pane(join(fresh(), 'map')), 'map'));
    expect((await w.call<PaneOpen>('pane-open', dir, 'map')).note).toBe('Both sides use the packages this project has today.');
  });
  it('are not suggested again after a no', async () => {
    const dir = project();
    for (const n of [2, 3, 4, 5]) commit(dir, { 'src/map/build.ts': builder(n) });
    const w = setUp(dir, [find(dir)]);
    await w.call('pane-idea', dir, 'f', false);
    expect(await w.call<PanesNow>('panes', dir)).toEqual({ panes: [] });
    expect(readFileSync(join(w.notes, '..', 'data', 'no.json'), 'utf8')).toBe('["f"]');
  });
});
