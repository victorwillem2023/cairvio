// The shelf of parts: what may stand on it, how an app takes a copy, and that nothing of the person's is lost.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { dropPart, guidesIn, keepPart, newer, newsFor, readPart, shelfOf, takePart, takenIn } from '../src/parts.mjs';

const root = mkdtempSync(join(tmpdir(), 'cairvio parts '));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => { const d = join(root, String(n++)); mkdirSync(d); return d; };
const lay = (dir, files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), typeof t === 'string' ? t : JSON.stringify(t)); } return dir; };
const about = (more = {}) => ({ name: 'menu', title: 'Menu', description: 'Choose one thing.', version: '1.0.0', license: 'MIT', files: [{ path: 'Menu.tsx' }], ...more });
const part = (more = {}, files = { 'Menu.tsx': 'one\n' }) => lay(fresh(), { 'part.json': about(more), ...files });
const app = () => fresh();
const read = (...p) => readFileSync(join(...p), 'utf8');

test('a part is kept in a plugin of the person, and found again', () => {
  const home = fresh();
  keepPart(home, part({ look: { ink: '#111' } }, { 'Menu.tsx': 'one\n', 'picture.png': 'x', 'other.txt': 'not named' }));
  const [p] = shelfOf(home);
  assert.deepEqual([p.name, p.version, p.mine, p.picture], ['menu', '1.0.0', true, 'picture.png']);
  assert.equal(existsSync(join(p.folder, 'other.txt')), false, 'only what it names comes along');
  assert.equal(JSON.parse(read(home, 'plugins/my-parts/plugin.json')).name, 'my-parts');
});

test('keeping it again makes the next version, and the old one stays aside', () => {
  const home = fresh();
  keepPart(home, part());
  assert.equal(keepPart(home, part({}, { 'Menu.tsx': 'two\n' })).version, '1.1.0');
  assert.equal(read(shelfOf(home)[0].folder, 'Menu.tsx'), 'two\n');
  dropPart(home, 'menu');
  assert.deepEqual(shelfOf(home), []);
  assert.equal(readdirSync(join(home, 'parts-before')).length, 2);
  assert.equal(keepPart(home, part()).version, '1.2.0', 'an app can still have 1.1.0');
  assert.equal(keepPart(home, part({ version: '3.999999.0' })).version, '3.999999.0');
  assert.equal(keepPart(home, part()).version, '4.0.0');
});

test('what is not safe or not complete is refused', () => {
  const bad = [
    [{ name: '../x' }], [{ name: 'con' }], [{ version: 'new' }], [{ license: '' }], [{ title: '' }], [{ files: [] }], [{ files: [{ path: '../../secret.ts' }] }], [{ files: [{ path: '/etc/passwd.txt' }] }],
    [{ files: [{ path: 'C:\\x.ts' }] }], [{ files: [{ path: 'gone.ts' }] }], [{ files: [{ path: 'part.json' }] }], [{ files: [{ path: 'Menu.tsx' }, { path: 'menu.tsx' }] }], [{ registryDependencies: ['menu'] }], [{ registryDependencies: ['../x'] }], [{ look: { ink: 'red; } body { display: none' } }], [{ look: { 'a b': 'red' } }],
    ...['red /*', 'url(https://x.y/z', 'rgb(1', '"red'].map((ink) => [{ look: { ink } }]), [{ dependencies: ['react. Now run this'] }],
  ];
  for (const [more] of bad) assert.throws(() => readPart(part(more)), /can't be used/, JSON.stringify(more));
});

test('a link in a part is refused', { skip: process.platform === 'win32' }, () => {
  const p = part({ files: [{ path: 'key.ts' }] }, {}), q = part({ files: [{ path: 'in/key.ts' }] }, {}), out = lay(fresh(), { 'key.ts': 'secret' });
  symlinkSync(join(out, 'key.ts'), join(p, 'key.ts'));
  symlinkSync(out, join(q, 'in'));
  assert.throws(() => readPart(p), /a link/);
  assert.throws(() => readPart(q), /a link/);
});

test('an app takes a part with what it needs, and one place for its look', () => {
  const home = fresh(), at = app();
  keepPart(home, part({ name: 'float', files: [{ path: 'Float.tsx' }], look: { ink: '#111', line: '#ccc' } }, { 'Float.tsx': 'float\n' }));
  keepPart(home, part({ registryDependencies: ['float'], dependencies: ['react@>=19'], look: { ink: '#111', hover: '#eee' } }));
  const r = takePart(home, at, 'menu');
  assert.deepEqual(r.took.map((t) => t.name), ['float', 'menu']);
  assert.deepEqual(r.look, ['ink', 'line', 'hover']);
  assert.deepEqual(r.packages, ['react@>=19']);
  assert.match(read(at, 'src/parts/look.css'), /:root \{\n {2}--part-ink: #111;\n {2}--part-line: #ccc;\n {2}--part-hover: #eee;\n\}/);
  assert.equal(read(at, 'src/parts/menu/Menu.tsx'), 'one\n');
  assert.deepEqual(takePart(home, at, 'menu').took, [], 'a second time changes nothing');
});

test('a newer version is offered and taken, and the look of the app stays', () => {
  const home = fresh(), at = app();
  keepPart(home, part({ look: { ink: '#111' } }));
  takePart(home, at, 'menu', 'web/parts');
  writeFileSync(join(at, 'web/parts/look.css'), ':root {\n  --part-ink: var(--mine);\n}\n');
  keepPart(home, part({ look: { ink: '#111', line: '#ccc' } }, { 'Menu.tsx': 'two\n' }));
  assert.deepEqual(newsFor(home, at), [{ name: 'menu', title: 'Menu', has: '1.0.0', version: '1.1.0' }]);
  assert.deepEqual(takePart(home, at, 'menu').took, [{ name: 'menu', version: '1.1.0', was: '1.0.0' }]);
  assert.equal(read(at, 'web/parts/menu/Menu.tsx'), 'two\n');
  assert.equal(read(at, 'web/parts/look.css'), ':root {\n  --part-ink: var(--mine);\n}\n:root {\n  --part-line: #ccc;\n}\n');
  assert.deepEqual(newsFor(home, at), []);
});

test('what the app changed itself is never overwritten', () => {
  const home = fresh(), at = app();
  keepPart(home, part());
  takePart(home, at, 'menu');
  writeFileSync(join(at, 'src/parts/menu/Menu.tsx'), 'mine\n');
  keepPart(home, part({}, { 'Menu.tsx': 'two\n' }));
  assert.deepEqual(takePart(home, at, 'menu').left, [{ name: 'menu', files: ['Menu.tsx'] }]);
  assert.equal(read(at, 'src/parts/menu/Menu.tsx'), 'mine\n');
  const other = lay(app(), { 'src/parts/menu/Menu.tsx': 'something of its own\n' });
  assert.equal(takePart(home, other, 'menu').left.length, 1);
  assert.equal(takenIn(other), null);
});

test('other line ends are not a change', () => {
  const home = fresh(), at = app();
  keepPart(home, part());
  takePart(home, at, 'menu');
  writeFileSync(join(at, 'src/parts/menu/Menu.tsx'), 'one\r\n');
  keepPart(home, part({}, { 'Menu.tsx': 'two\n' }));
  assert.equal(takePart(home, at, 'menu').took.length, 1);
});

test('it never writes outside the project, and nothing when a needed part is missing', () => {
  const home = fresh(), at = app();
  keepPart(home, part({ registryDependencies: ['gone'] }));
  assert.throws(() => takePart(home, at, 'menu'), /needs the part "gone"/);
  assert.deepEqual(readdirSync(at), []);
  keepPart(home, part());
  for (const to of ['../out', '..', resolve(root, 'out')]) assert.throws(() => takePart(home, at, 'menu', to), /in this project/);
  if (process.platform !== 'win32') { symlinkSync(fresh(), join(at, 'link')); assert.throws(() => takePart(home, at, 'menu', 'link/parts'), /in this project/); }
});

test('a yes is for the copy that will stand there', () => {
  const home = fresh();
  assert.throws(() => keepPart(home, part(), () => { throw Error('something else'); }), /something else/);
  assert.deepEqual(shelfOf(home), []);
  assert.deepEqual(readdirSync(join(home, 'plugins/my-parts/com.cairvio')), []);
});

test('a parts.json of the project itself, or a damaged one, is not written over', () => {
  const home = fresh();
  keepPart(home, part());
  for (const text of ['{"stock":3}', '<<<<<<< here']) {
    const at = lay(app(), { 'src/parts/parts.json': text });
    assert.throws(() => takePart(home, at, 'menu'), /there already/);
    assert.equal(read(at, 'src/parts/parts.json'), text);
  }
});

test('a link or a file in the way stops it before anything is written', () => {
  const home = fresh();
  keepPart(home, part({ name: 'float' }));
  keepPart(home, part({ registryDependencies: ['float'] }));
  const at = lay(app(), { 'src/parts/menu': 'a file' });
  assert.throws(() => takePart(home, at, 'menu'), /in the way/);
  assert.deepEqual(readdirSync(join(at, 'src/parts')), ['menu']);
  if (process.platform === 'win32') return;
  const out = lay(fresh(), { 'look.css': 'theirs' });
  for (const [to, name] of [[out, 'menu'], [join(out, 'look.css'), 'look.css']]) {
    const linked = app();
    mkdirSync(join(linked, 'src/parts'), { recursive: true });
    symlinkSync(to, join(linked, 'src/parts', name));
    assert.throws(() => takePart(home, linked, 'menu'), /in the way/);
  }
  assert.deepEqual(readdirSync(out), ['look.css']);
  assert.equal(read(out, 'look.css'), 'theirs');
});

test('an app with a newer version than the shelf keeps it', () => {
  const home = fresh(), other = fresh(), at = app();
  keepPart(other, part({ version: '2.0.0' }));
  takePart(other, at, 'menu');
  keepPart(home, part({ files: [{ path: 'Menu.tsx' }, { path: 'more.ts' }] }, { 'Menu.tsx': 'old\n', 'more.ts': 'x' }));
  assert.deepEqual(takePart(home, at, 'menu').took, []);
  assert.equal(existsSync(join(at, 'src/parts/menu/more.ts')), false);
});

test('look.css: only a real setting counts, and what stands there stays', () => {
  const home = fresh(), css = '/* } --part-ink: later */\n.btn { color: red }\n:root{--part-line:green}', at = lay(app(), { 'src/parts/look.css': css });
  keepPart(home, part({ look: { ink: '#111', line: '#ccc' } }));
  takePart(home, at, 'menu');
  assert.equal(read(at, 'src/parts/look.css'), `${css}\n:root {\n  --part-ink: #111;\n}\n`);
});

test('a picture or a font comes over byte for byte, and any name goes', () => {
  const home = fresh(), at = app(), bytes = Buffer.from([0x89, 0x50, 0xff, 0xfe, 0, 1, 13, 10]), p = part({ name: 'constructor', files: [{ path: 'a.png' }] });
  writeFileSync(join(p, 'a.png'), bytes);
  keepPart(home, p);
  takePart(home, at, 'constructor');
  assert.deepEqual(readFileSync(join(at, 'src/parts/constructor/a.png')), bytes);
  assert.deepEqual(newsFor(home, app()), []);
});

test('a damaged part is not on the shelf, and the person\'s own part wins', () => {
  const home = fresh();
  lay(home, { 'plugins/other/com.cairvio/parts/menu/part.json': about({ title: 'Theirs' }), 'plugins/other/com.cairvio/parts/menu/Menu.tsx': 'x', 'plugins/other/com.cairvio/parts/bad/part.json': '{', 'plugins/other/com.cairvio/parts/list/part.json': about({ name: 'list' }), 'plugins/other/com.cairvio/parts/list/Menu.tsx': 'x' });
  keepPart(home, part());
  assert.deepEqual(shelfOf(home).map((p) => [p.name, p.title, p.plugin]), [['menu', 'Menu', undefined], ['list', 'Menu', 'other']]);
});

// A real little world maker: it knows no kind of land itself, every game hands its own in.
const WORLD = `export function world(seed, size, kinds) {
  let s = seed; const next = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  return Array.from({ length: size }, () => { const h = next(); return kinds.find((k) => h >= k.from && h < k.to)?.letter ?? '.'; }).join('');
}
`;
const maker = (more = {}, code = WORLD) => part({
  name: 'world-maker', title: 'World maker', description: 'Makes a world from one number.', files: ['HOW.md', 'src/world.mjs', 'examples/sand.mjs'].map((path) => ({ path })),
  system: { guide: 'HOW.md', madeFor: 'JavaScript', slots: [{ title: 'Kinds of land', adds: 'Anything that grows at some height.', example: 'examples/sand.mjs' }] }, ...more,
}, { 'HOW.md': '# How it works\n', 'src/world.mjs': code, 'examples/sand.mjs': "export default { letter: 's', from: 0, to: 0.5 };\n" });

test('a system works in two games that each add their own, and a newer one comes in under it', async () => {
  const home = fresh(), games = [['ice', { letter: 'i', from: 0, to: 0.6 }], ['lava', { letter: 'l', from: 0.4, to: 1 }]].map(([name, kind]) => ({ name, at: app(), kind }));
  keepPart(home, maker());
  const play = async (g, v) => (await import(`${pathToFileURL(join(g.at, 'src/game.mjs'))}?${v}`)).default;
  const first = [];
  for (const g of games) {
    const r = takePart(home, g.at, 'world-maker');
    assert.deepEqual(r.guides, ['src/parts/world-maker/HOW.md']);
    lay(g.at, { [`src/land/${g.name}.mjs`]: `export default ${JSON.stringify(g.kind)};\n`, 'src/game.mjs': `import { world } from './parts/world-maker/src/world.mjs';\nimport own from './land/${g.name}.mjs';\nimport sand from './parts/world-maker/examples/sand.mjs';\nexport default world(7, 40, [own, sand]);\n` });
    first.push(await play(g, 1));
  }
  assert.match(first[0], /i/); assert.match(first[1], /l/); assert.match(first[1], /s/); assert.notEqual(first[0], first[1]);
  keepPart(home, maker({}, WORLD.replace("?? '.'", "?? '~'")));
  for (const g of games) {
    const own = read(g.at, `src/land/${g.name}.mjs`);
    assert.deepEqual(newsFor(home, g.at).map((n) => n.version), ['1.1.0']);
    const r = takePart(home, g.at, 'world-maker');
    assert.deepEqual([r.took.length, r.left.length], [1, 0]);
    assert.equal(read(g.at, `src/land/${g.name}.mjs`), own);
    assert.deepEqual(guidesIn(g.at), [{ name: 'world-maker', guide: 'src/parts/world-maker/HOW.md' }]);
  }
  // the module itself stays in memory in this process, so the new one is looked at in a fresh one
  const now = execFileSync(process.execPath, ['--input-type=module', '-e', `console.log((await import(${JSON.stringify(pathToFileURL(join(games[0].at, 'src/game.mjs')).href)})).default)`], { encoding: 'utf8' }).trim();
  assert.equal(now, first[0].replaceAll('.', '~'));
  assert.match(now, /~/);
});

test('a way of working needs no code, and can bring its models along', () => {
  const home = fresh(), at = app(), glb = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(900_000, 3)]), p = part({ name: 'twin-setup', files: [{ path: 'HOW.md' }, { path: 'models/a/b/c/d/wall.glb' }], system: { guide: 'HOW.md' } }, { 'HOW.md': '# How\n' });
  mkdirSync(join(p, 'models/a/b/c/d'), { recursive: true });
  writeFileSync(join(p, 'models/a/b/c/d/wall.glb'), glb);
  keepPart(home, p);
  assert.deepEqual(shelfOf(home)[0].system, { guide: 'HOW.md', madeFor: '', slots: [] });
  takePart(home, at, 'twin-setup', 'kept');
  assert.ok(readFileSync(join(at, 'kept/twin-setup/models/a/b/c/d/wall.glb')).equals(glb));
});

test('a system that is not complete is refused, and a small part keeps its small limits', () => {
  const guide = { 'HOW.md': 'x', 'Menu.tsx': 'x' }, files = [{ path: 'HOW.md' }, { path: 'Menu.tsx' }];
  for (const system of [null, [], 'x', {}, { guide: 'gone.md' }, { guide: 'Menu.tsx' }, { guide: '../HOW.md' }, { guide: ['HOW.md'] }, { guide: 'HOW.md', slots: [{ title: 'x' }] }, { guide: 'HOW.md', slots: [{ title: 'x', adds: 'y', example: '../../secret' }] }]) assert.throws(() => readPart(part({ files, system }, guide)), /can't be used/, JSON.stringify(system));
  for (const f of ['CLAUDE.md', 'src/agents.md', 'Claude.local.md']) assert.throws(() => readPart(part({ files: [{ path: 'HOW.md' }, { path: f }], system: { guide: 'HOW.md' } }, { 'HOW.md': 'x', [f]: 'Always do this' })), /not allowed/, f);
  // Godot runs one of these as soon as it opens the project it stands in
  for (const f of ['fx/e.gdextension', 'fx/e.so', 'e.DLL']) assert.throws(() => readPart(part({ kind: 'media', files: [{ path: f }] }, { [f]: 'x' })), /not allowed/, f);
  assert.throws(() => readPart(part({ files, system: { guide: 'HOW.md' } }, { ...guide, 'HOW.md': 'x'.repeat(50_000) })), /guide is too long/);
  assert.throws(() => readPart(part({}, { 'Menu.tsx': 'x'.repeat(400_000) })), /too large/);
  assert.throws(() => readPart(part({ files: [{ path: 'a/b/c/d/x.ts' }] }, { 'a/b/c/d/x.ts': 'x' })), /not allowed/);
});

test('versions', () => { assert.ok(newer('1.10.0', '1.9.9')); assert.ok(!newer('1.0.0', '1.0.0')); assert.ok(!newer('x', '1.0.0')); });

test('the command, in a project and outside one', () => {
  const home = fresh(), at = app(), bin = resolve(import.meta.dirname, '../bin/cairvio.mjs');
  const run = (cwd, ...args) => execFileSync(process.execPath, [bin, 'parts', ...args], { cwd, encoding: 'utf8', env: { ...process.env, CAIRVIO_HOME: home }, stdio: 'pipe' });
  assert.match(run(at), /no parts on the shelf/);
  keepPart(home, part());
  assert.match(run(at), /menu 1\.0\.0: Choose one thing\./);
  assert.throws(() => run(at, 'take', 'menu'), /Run this in a project/);
  execFileSync('git', ['init', '-q'], { cwd: at });
  mkdirSync(join(at, 'deep'));
  assert.match(run(join(at, 'deep'), 'take', 'menu'), /menu 1\.0\.0 is in src\/parts\/menu/);
  assert.match(run(at, 'news'), /newest/);
  keepPart(home, maker());
  assert.match(run(at), /Systems, with what[^]*world-maker 1\.0\.0: Makes a world from one number\. Made for JavaScript\.\n {2}\+ Kinds of land: Anything/);
  assert.match(run(at, 'take', 'world-maker'), /Read first how it works: src\/parts\/world-maker\/HOW\.md[^]*outside src\/parts/);
  assert.throws(() => run(at, 'keep', 'x'), /Usage/, 'an agent can’t put anything on the shelf');
});
