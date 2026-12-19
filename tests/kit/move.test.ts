// Moving files without breaking their imports (workflow/tools/lib/move.mjs, npm run move), on a small made-up project.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
const WF_TOOLS = existsSync(resolve(import.meta.dirname, '..', 'tools'))
  ? resolve(import.meta.dirname, '..', 'tools')
  : resolve(import.meta.dirname, '../../payload/workflow/tools');
import { linesNaming, planDoor, planMove, renameJsonPaths } from '../../payload/workflow/tools/lib/move.mjs';
import { groupKey } from '../../payload/workflow/tools/lib/structure.mjs';
import { aliasesFrom } from '../../payload/workflow/tools/lib/graph.mjs';

const tree = (o: Record<string, string>) => new Map(Object.entries(o));
const known = (m: Map<string, string>, more: string[] = []) => new Set([...m.keys(), ...more]);

describe('moving a file rewrites its imports both ways', () => {
  const files = tree({
    'src/core/peak.ts': "import { dist } from './geo';\nimport type { Pt } from '../types.js';\nexport const peak = 1;\n",
    'src/core/geo.ts': 'export const dist = 1;\n',
    'src/types.ts': 'export type Pt = {};\n',
    'src/web/view.ts': "import { peak } from '../core/peak';\nimport { dist } from '@/core/geo';\nconst lazy = () => import('../core/peak.js');\n",
    'tests/peak.test.ts': "import { peak } from '../src/core/peak.ts';\nvi.mock('../src/core/peak');\n",
  });
  const aliases = aliasesFrom(JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }));
  it('points every importer at the new place, written the way it was (no extension, .js, .ts, an alias)', () => {
    const p = planMove(files, known(files), new Map([['src/core/peak.ts', 'src/core/climb/peak.ts']]), { aliases });
    assert.deepEqual(p.problems, []);
    assert.equal(p.texts.get('src/web/view.ts'), "import { peak } from '../core/climb/peak';\nimport { dist } from '@/core/geo';\nconst lazy = () => import('../core/climb/peak.js');\n");
    assert.equal(p.texts.get('tests/peak.test.ts'), "import { peak } from '../src/core/climb/peak.ts';\nvi.mock('../src/core/climb/peak');\n");
    // the moved file's own imports start from its new folder
    assert.equal(p.texts.get('src/core/climb/peak.ts'), "import { dist } from '../geo';\nimport type { Pt } from '../../types.js';\nexport const peak = 1;\n");
    assert.equal(p.count, 6);
  });
  it('keeps an alias an alias, and leaves alone what did not move', () => {
    const p = planMove(files, known(files), new Map([['src/core/geo.ts', 'src/core/place/geo.ts']]), { aliases });
    assert.equal(p.texts.get('src/web/view.ts'), "import { peak } from '../core/peak';\nimport { dist } from '@/core/place/geo';\nconst lazy = () => import('../core/peak.js');\n");
    assert.equal(p.texts.has('tests/peak.test.ts'), false);
  });
  it("turns an app's alias relative when the moved file leaves the app", () => {
    const app = tree({ 'apps/web/src/util/x.ts': "import { db } from '@/server/db';\n", 'apps/web/src/server/db.ts': 'export const db = 1;\n' });
    const own = aliasesFrom(JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }), 'apps/web');
    const p = planMove(app, known(app), new Map([['apps/web/src/util/x.ts', 'packages/shared/x.ts']]), { aliases: own });
    assert.equal(p.texts.get('packages/shared/x.ts'), "import { db } from '../../apps/web/src/server/db';\n");
  });
  it('refuses a move that makes an unchanged import reach another file, and follows a declaration file', () => {
    const shadow = tree({ 'src/web/view.ts': "import { g } from './geo';\n", 'src/web/geo/index.ts': 'export const g = 1;\n', 'src/util/geo.ts': 'export const h = 1;\n' });
    assert.deepEqual(planMove(shadow, known(shadow), new Map([['src/util/geo.ts', 'src/web/geo.ts']])).problems, ["src/web/view.ts: './geo'"]);
    const slash = tree({ 'src/a.ts': "import { x } from './climb/';\n", 'src/climb/index.ts': 'export const x = 1;\n' });
    assert.deepEqual(planMove(slash, known(slash), new Map([['src/climb/index.ts', 'src/hike/index.ts']])).problems, ["src/a.ts: './climb/' (not followed: point it by hand)"]);
    const decl = tree({ 'src/a.ts': "import type { X } from './types';\n", 'src/types.d.ts': 'export type X = 1;\n' });
    assert.equal(planMove(decl, known(decl), new Map([['src/types.d.ts', 'src/shared/types.d.ts']])).texts.get('src/a.ts'), "import type { X } from './shared/types';\n");
  });
  it('moves a folder whole: imports into it and out of it', () => {
    const p = planMove(files, known(files), new Map([['src/core/peak.ts', 'src/top/peak.ts'], ['src/core/geo.ts', 'src/top/geo.ts']]), { aliases });
    assert.match(p.texts.get('src/top/peak.ts')!, /from '\.\/geo';\nimport type \{ Pt \} from '\.\.\/types\.js'/);
    assert.match(p.texts.get('src/web/view.ts')!, /'\.\.\/top\/peak'[\s\S]*'@\/top\/geo'/);
  });
});

describe('the paths in the config and the baseline', () => {
  it('renames a moved path wherever it stands whole, keeps the layout, and names a pattern that loses it', () => {
    const text = '{\n  "sizes": { "src/core/peak.ts": 310, "src/core/peaks.ts": 2 },\n  "functions": { "src/core/peak.ts:find": 70 },\n  "docs": ["docs/A.md|src/core/peak.ts"],\n  "seams": [{ "files": ["src/core/top-*.ts", "src/old/**"] }]\n}\n';
    const r = renameJsonPaths(text, new Map([['src/core/peak.ts', 'src/core/climb/peak.ts'], ['src/core/top-a.ts', 'src/core/climb/top-a.ts'], ['src/old/x.ts', 'src/new/x.ts']]), new Map([['src/old', 'src/new']]));
    assert.equal(r.text, '{\n  "sizes": { "src/core/climb/peak.ts": 310, "src/core/peaks.ts": 2 },\n  "functions": { "src/core/climb/peak.ts:find": 70 },\n  "docs": ["docs/A.md|src/core/climb/peak.ts"],\n  "seams": [{ "files": ["src/core/top-*.ts", "src/new/**"] }]\n}\n');
    assert.equal(r.changed, 4);
    // a line it renames is tidied; one that names no moved path keeps its order
    const sorted = renameJsonPaths('["src/z.ts <-> src/core/peak.ts", "src/y.ts <-> src/x.ts"]', new Map([['src/core/peak.ts', 'src/a.ts']]), new Map(), (s) => groupKey(s));
    assert.equal(sorted.text, '["src/a.ts <-> src/z.ts", "src/y.ts <-> src/x.ts"]');
    assert.equal(sorted.changed, 1);
    assert.deepEqual(r.globs, ['"src/core/top-*.ts" no longer names src/core/climb/top-a.ts']);
    assert.deepEqual(linesNaming('See src/core/peak.ts.\nsrc/core/peaks.ts\n', ['src/core/peak.ts']), ['1: See src/core/peak.ts.']);
  });
});

describe('a front door', () => {
  const files = tree({
    'src/core/climb/peak.ts': "export const peak = 1; export type Top = {};\n",
    'src/core/climb/reach.ts': "import { peak } from './peak';\nexport function reach() { return peak; }\n",
    'src/web/view.ts': "import { peak } from '../core/climb/peak';\nimport type { Top } from '../core/climb/peak';\nimport { reach as r } from '../core/climb/reach';\nimport * as all from '../core/climb/reach';\nexport { reach } from '../core/climb/reach';\n",
  });
  it('re-exports what outside code imports, points those imports at the folder, and leaves what it cannot', () => {
    const d = planDoor(files, known(files), 'src/core/climb', { job: 'A hike to a top: where it starts and how far it reaches.' });
    assert.equal(d.door, 'src/core/climb/index.ts');
    assert.equal(d.text, "// A hike to a top: where it starts and how far it reaches.\nexport { peak } from './peak';\nexport type { Top } from './peak';\nexport { reach } from './reach';\n");
    assert.equal(d.texts!.get('src/web/view.ts'), "import { peak, type Top, reach as r } from '../core/climb';\nimport * as all from '../core/climb/reach';\nexport { reach } from '../core/climb';\n");
    assert.deepEqual(d.left, ["src/web/view.ts:4: imports the whole file from ../core/climb/reach"]);
    // the folder's own files keep importing each other directly
    assert.equal(d.texts!.has('src/core/climb/reach.ts'), false);
  });
  it('re-exports a type as a type though it was imported without the word, and writes Node ESM paths whole', () => {
    const types = tree({ 'src/climb/peak.ts': 'export interface Top { h: number }\nexport const peak = 1;\n', 'src/view.ts': "import { Top, peak } from './climb/peak';\n" });
    assert.equal(planDoor(types, known(types), 'src/climb', { job: 'x' }).text, "// x\nexport { peak } from './peak';\nexport type { Top } from './peak';\n");
    const esm = tree({ 'lib/climb/peak.mjs': 'export const peak = 1;\n', 'lib/view.mjs': "import { peak } from './climb/peak.mjs';\n" });
    const d = planDoor(esm, known(esm), 'lib/climb', { job: 'x' });
    assert.equal(d.door, 'lib/climb/index.mjs');
    assert.equal(d.text, "// x\nexport { peak } from './peak.mjs';\n");
    assert.equal(d.texts!.get('lib/view.mjs'), "import { peak } from './climb/index.mjs';\n");
  });
  it('takes a name passed on by export * as its own file\'s, so it is no clash', () => {
    const barrel = tree({ 'src/climb/peak.ts': 'export const peak = 1;\n', 'src/climb/all.ts': "export * from './peak';\n", 'src/a.ts': "import { peak } from './climb/all';\n", 'src/b.ts': "import { peak } from './climb/peak';\n" });
    assert.equal(planDoor(barrel, known(barrel), 'src/climb', { job: 'x' }).text, "// x\nexport { peak } from './peak';\n");
  });
  it('leaves a file the folder itself needs on its direct import, so the door makes no circle', () => {
    const loop = new Map([...files, ['src/core/pace.ts', "import { peak } from './climb/peak';\nexport const pace = peak;\n"], ['src/core/climb/reach.ts', "import { pace } from '../pace';\nexport function reach() { return pace; }\n"]]);
    const d = planDoor(loop, known(loop), 'src/core/climb', { job: 'x' });
    assert.equal(d.texts!.has('src/core/pace.ts'), false);
    assert.match(d.left!.join('\n'), /src\/core\/pace\.ts:1: the folder's own files need this file/);
  });
  it('needs the words for a new door, adds only what an old one lacks, and refuses one name from two files', () => {
    assert.match(planDoor(files, known(files), 'src/core/climb').error!, /--job/);
    const withDoor = new Map([...files, ['src/core/climb/index.ts', "// A hike to a top.\nexport * from './peak';\n"]]);
    const d = planDoor(withDoor, known(withDoor), 'src/core/climb');
    assert.equal(d.text, "// A hike to a top.\nexport * from './peak';\nexport { reach } from './reach';\n");
    const twice = new Map([...files, ['src/core/climb/other.ts', 'export const peak = 2;\n'], ['src/a.ts', "import { peak } from './core/climb/other';\n"]]);
    assert.match(planDoor(twice, known(twice), 'src/core/climb', { job: 'x' }).error!, /peak \(src\/core\/climb\/peak\.ts, src\/core\/climb\/other\.ts\)/);
  });
});

describe('npm run move on a project', () => {
  it('renames a moved path in the settings folder, in the file that holds it, a kit default too', () => {
    const dir = mkdtempSync(join(tmpdir(), 'move-'));
    try {
      cpSync(WF_TOOLS, join(dir, 'workflow/tools'), { recursive: true });
      const put = (f: string, t: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); };
      put('workflow/config/code.json', JSON.stringify({ seams: [{ name: 'to-a-top', files: ['src/core/peak.ts'] }] }, null, 2));
      put('workflow/config/gate.json', '{}\n');
      put('src/core/peak.ts', 'export const peak = 1;\n');
      put('src/variants/a.ts', 'export const a = 1;\n');
      const git = (...a: string[]) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
      git('init', '-q'); git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'start');
      const move = (...a: string[]) => spawnSync(process.execPath, ['workflow/tools/move.mjs', ...a], { cwd: dir, encoding: 'utf8' });
      for (const [from, to] of [['src/core/peak.ts', 'src/core/climb/'], ['src/variants', 'src/tries']]) { const r = move(from, to); assert.equal(r.status, 0, r.stdout + r.stderr); }
      const code = JSON.parse(readFileSync(join(dir, 'workflow/config/code.json'), 'utf8'));
      assert.deepEqual(code.seams[0].files, ['src/core/climb/peak.ts']);
      assert.equal(code.ui.variants, 'src/tries', 'the kit\'s default named the old folder: the new one is the project\'s own now');
      assert.ok(!existsSync(join(dir, 'workflow/config.json')));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('moves the files with git, rewrites the imports and the config, makes the door, and refuses another language', () => {
    const dir = mkdtempSync(join(tmpdir(), 'move-'));
    try {
      cpSync(WF_TOOLS, join(dir, 'workflow/tools'), { recursive: true });
      const put = (f: string, t: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); };
      put('workflow/config.json', JSON.stringify({ seams: [{ name: 'to-a-top', files: ['src/core/peak.ts'] }] }, null, 2));
      put('workflow/tools/baseline.json', '{ "sizes": { "src/core/peak.ts": 300 }, "cycles": ["src/core/geo.ts <-> src/core/peak.ts"], "reasons": { "x": "z = src/core/peak.ts" } }\n');
      put('workflow/tools/unused-baseline.json', '{ "unused": ["exports: src/core/peak.ts: peak"] }\n');
      put('src/core/peak.ts', "import { dist } from './geo';\nexport const peak = dist;\n");
      put('src/core/geo.ts', 'export const dist = 1;\n');
      put('src/web/view.ts', "import { peak } from '../core/peak';\n");
      put('tools/x.py', 'print(1)\n');
      const git = (...a: string[]) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
      git('init', '-q'); git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'start');
      const move = (...a: string[]) => spawnSync(process.execPath, ['workflow/tools/move.mjs', ...a], { cwd: dir, encoding: 'utf8' });
      const dry = move('src/core/peak.ts', 'src/core/climb/', '--dry');
      assert.equal(dry.status, 0, dry.stdout + dry.stderr);
      assert.match(dry.stdout, /nothing changed/);
      assert.ok(existsSync(join(dir, 'src/core/peak.ts')));
      const r = move('src/core/peak.ts', 'src/core/climb/', '--door', 'src/core/climb', '--job', 'A hike to a top.');
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /moved: 1 file: src\/core\/peak\.ts -> src\/core\/climb\/peak\.ts\nimports: 2 rewritten in 2 files/);
      assert.equal(readFileSync(join(dir, 'src/core/climb/peak.ts'), 'utf8'), "import { dist } from '../geo';\nexport const peak = dist;\n");
      assert.equal(readFileSync(join(dir, 'src/web/view.ts'), 'utf8'), "import { peak } from '../core/climb';\n");
      assert.equal(readFileSync(join(dir, 'src/core/climb/index.ts'), 'utf8'), "// A hike to a top.\nexport { peak } from './peak';\n");
      assert.match(readFileSync(join(dir, 'workflow/config.json'), 'utf8'), /"src\/core\/climb\/peak\.ts"/);
      // a circle's files stay in sorted order, so the gate still knows it; the unused baseline follows the move too
      assert.equal(readFileSync(join(dir, 'workflow/tools/baseline.json'), 'utf8'), '{ "sizes": { "src/core/climb/peak.ts": 300 }, "cycles": ["src/core/climb/peak.ts <-> src/core/geo.ts"], "reasons": { "x": "z = src/core/climb/peak.ts" } }\n');
      assert.equal(readFileSync(join(dir, 'workflow/tools/unused-baseline.json'), 'utf8'), '{ "unused": ["exports: src/core/climb/peak.ts: peak"] }\n');
      // moved with git mv: a rename, its new imports not staged
      assert.match(git('status', '--porcelain').stdout, /^RM src\/core\/peak\.ts -> src\/core\/climb\/peak\.ts$/m);
      // a new case only is a rename git keeps, on Windows too
      const cased = move('src/core/geo.ts', 'src/core/Geo.ts');
      assert.equal(cased.status, 0, cased.stdout);
      assert.match(git('ls-files', 'src/core').stdout, /src\/core\/Geo\.ts/);
      assert.equal(readFileSync(join(dir, 'src/core/climb/peak.ts'), 'utf8'), "import { dist } from '../Geo';\nexport const peak = dist;\n");
      assert.match(move('src/web/view.ts', 'src/x/', '--door').stdout, /--door needs a value/);
      const py = move('tools/x.py', 'scripts/x.py');
      assert.equal(py.status, 1);
      assert.match(py.stdout, /not yet/);
      assert.ok(existsSync(join(dir, 'tools/x.py')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
