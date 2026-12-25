import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { codeMapOf } from '../src/engine/code-map';
import { CodeAtlas, type CodeMap } from '../src/shared/code-map';
import { codeAt } from '../src/engine/ideas';
import { handleCodeMap } from '../src/main/code-map';
import { lay, line } from '../src/renderer/code-layout';
import { numbersAt, stopsOf } from '../src/renderer/code-way';
import type { Idea } from '../src/shared/types';

const repo = (name: string, files: Record<string, string>) => {
  const folder = join(mkdtempSync(join(tmpdir(), 'cairvio-map-')), name);
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(folder, f)), { recursive: true }); writeFileSync(join(folder, f), text); }
  for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x']]) execFileSync('git', args, { cwd: folder });
  return folder;
};

describe('the map of the code', () => {
  let map: CodeMap, atlas: CodeAtlas, app = '';
  const id = (name: string) => map.places.find((p) => p.name === name)!.id;
  beforeAll(async () => {
    app = repo('app', {
      'package.json': '{"name":"app","description":"Finds a loop."}',
      '.cairvio/names.json': '{"src":{"screens":{"name":"The screens","list.ts":"The list"}}}',
      'src/screens/list.ts': "import { plan } from '../plan/plan';\nimport { leg } from 'engine/leg';\nimport { x } from 'engine/hidden';\n",
      'src/screens/card.ts': "import type { Plan } from '../plan/plan';\n",
      'src/plan/plan.ts': 'export const plan = 1;\nexport type Plan = 1;\n',
      'src/plan/deep/a.ts': "import { plan } from '../plan';\n",
      'src/plan/b.ts': '', 'src/plan/c.ts': '',
      'tools/build.ts': "import { plan } from '../src/plan/plan';\n",
      'tests/plan.test.ts': "import { plan } from '../src/plan/plan';\n",
    });
    const engine = repo('engine', { 'package.json': '{"name":"engine","exports":{"./leg":{"import":"./src/legs/leg.ts"}}}', 'README.md': '# Engine\n\nIt plans **legs** on the device. More.\n', 'src/legs/leg.ts': 'export const leg = 1;\n', 'rust/src/lib.rs': 'mod one;\n', 'rust/src/one.rs': '', 'rust/src/two.rs': 'use crate::one::A;\n' });
    map = await codeMapOf([{ name: 'app', path: app, root: true }, { name: 'engine', path: engine, at: 'v1.0.0' }, { name: 'elsewhere' }]);
    atlas = new CodeAtlas(map);
  });

  it('starts with every repo, in what each says about itself, also one that isn’t on this computer', () => {
    expect(map.repos).toMatchObject([{ name: 'app', about: 'Finds a loop.', root: true }, { name: 'engine', about: 'It plans legs on the device.', at: 'v1.0.0' }, { name: 'elsewhere' }]);
    expect(atlas.shown(null)).toEqual([0, 1, 2]);
    expect(atlas.files[2]).toBe(0);
  });
  it('gives the folders the names of the project, with its tools and without its tests', () => {
    expect(atlas.inside[0]!.map((i) => atlas.place(i).name).sort()).toEqual(['Plan', 'The screens', 'Tools']);
    expect(atlas.place(id('The list')).path).toBe('src/screens/list.ts');
    expect(map.places.some((p) => /test/.test(p.path))).toBe(false);
    expect(atlas.inside[id('Plan')]!.map((i) => atlas.place(i).name).sort()).toEqual(['Deep', 'Plan itself']);
  });
  it('joins repos at the file that is handed out, and at the repo when nobody can tell which file that is', () => {
    expect(map.uses).toContainEqual([id('The list'), id('Leg')]);
    expect(map.uses).toContainEqual([id('The list'), 1]);
    expect(atlas.between([0, 1, 2])).toEqual([{ from: 0, to: 1, files: 1 }]);
  });
  it('counts the files behind a line, also those that only know the shape of the other', () => {
    expect(atlas.between(atlas.shown(0)).sort((a, b) => b.files - a.files)).toEqual([{ from: id('The screens'), to: id('Plan'), files: 2 }, { from: id('Tools'), to: id('Plan'), files: 1 }]);
  });
  it('says what a place hangs together with, as high as the ways part', () => {
    const { uses, usedBy } = atlas.around(id('Plan itself'));
    expect(uses).toEqual([]);
    expect(usedBy.map((l) => atlas.place(l.from).name).sort()).toEqual(['Deep', 'The screens', 'Tools']);
    expect(atlas.around(id('The list')).uses.map((l) => atlas.place(l.to).name).sort()).toEqual(['Plan', 'engine']);
  });
  it('reads Rust too, under the name of its own folder', () => {
    expect(atlas.inside[1]!.map((i) => atlas.place(i).name).sort()).toEqual(['Legs', 'Rust']);
    expect(map.uses).toContainEqual([id('Two'), id('One')]);
  });
  it('finds the place of a step, and nothing when it isn’t there', () => {
    expect(atlas.find(0, 'src/plan/plan.ts:2')).toBe(map.places.find((p) => p.path === 'src/plan/plan.ts')!.id);
    expect(atlas.find(0, 'src/gone.ts:1')).toBeUndefined();
    expect(atlas.find(0)).toBeUndefined();
  });
  it('opens at the smallest place that holds a folder, however it is written', () => {
    expect(atlas.holding(0, 'src/plan/')).toBe(id('Plan'));
    expect(atlas.holding(0, '.\\src\\plan\\deep\\a.ts')).toBe(map.places.find((p) => p.path === 'src/plan/deep/a.ts')!.id);
    expect(atlas.holding(0, 'src/plan/deep')).toBe(id('Deep'));
    expect(atlas.holding(1, '')).toBe(1);
    expect(atlas.holding(0, 'src/pla')).toBeUndefined();
    expect(atlas.holding(2, '')).toBeUndefined();
  });
  it('sees work that isn’t committed yet', async () => {
    writeFileSync(join(app, 'src/plan/fresh.ts'), '');
    expect((await codeMapOf([{ name: 'app', path: app, root: true }])).places.some((p) => p.path === 'src/plan/fresh.ts')).toBe(true);
  });
});

describe('what it may not get wrong', () => {
  it('says that a repo couldn’t be read, instead of that it is empty', async () => {
    const { repos } = await codeMapOf([{ name: 'odd', path: mkdtempSync(join(tmpdir(), 'cairvio-odd-')), root: true }]);
    expect(repos[0]).toMatchObject({ name: 'odd', unread: true });
  });
  it('draws no line for an import that is only written in a comment, and takes no description that isn’t text', async () => {
    const path = repo('told', { 'package.json': '{"description":{"en":"x"}}', 'src/a.ts': "// import { b } from './b';\n/** like\n * import { b } from './b' */\nexport const a = 1;\n", 'src/b.ts': "import { a } from './a'; // here\n" });
    const { uses, places, repos } = await codeMapOf([{ name: 'told', path, root: true }]);
    expect(uses.map((u) => u.map((n) => places[n]!.path))).toEqual([['src/b.ts', 'src/a.ts']]);
    expect(repos[0]!.about).toBeUndefined();
  });
  it('opens only files that are on the map', async () => {
    const path = repo('app', { 'src/a.ts': 'x\n'.repeat(200), '.env': 'KEY=1\n' });
    const ran = new Map<string, (...a: string[]) => Promise<unknown>>();
    handleCodeMap((name, run) => { ran.set(name, run as never); }, async () => [{ name: 'app', path, root: true }]);
    const file = ran.get('code-map-file')!;
    expect(await file(path, path, 'src/a.ts')).toMatchObject({ path: 'src/a.ts', from: 1, more: true });
    await expect(file(path, path, '.env')).rejects.toThrow();
    await expect(file(path, tmpdir(), 'src/a.ts')).rejects.toThrow();
  });
  it('follows no link out of the project, and finds a file of a project inside a bigger repo', async () => {
    const path = repo('big', { 'apps/one/src/only.ts': 'here\n' });
    expect((await codeAt(join(path, 'apps/one'), 'src/only.ts:1')).text).toBe('here');
    const outside = join(mkdtempSync(join(tmpdir(), 'cairvio-out-')), 'secret.ts');
    writeFileSync(outside, 'secret');
    symlinkSync(outside, join(path, 'link.ts'));
    await expect(codeAt(path, 'link.ts', ['--cached', '--others'])).rejects.toThrow();
    writeFileSync(join(path, '.gitignore'), '.env');
    writeFileSync(join(path, '.env'), 'KEY=1');
    symlinkSync(join(path, '.env'), join(path, 'near.ts'));
    await expect(codeAt(path, 'near.ts', ['--cached', '--others', '--exclude-standard'])).rejects.toThrow();
    const deep = `${'a-long-folder-name/'.repeat(12)}x.ts`;
    mkdirSync(dirname(join(path, deep)), { recursive: true });
    writeFileSync(join(path, deep), 'deep');
    expect((await codeAt(path, deep, ['--others'])).text).toBe('deep');
  });
});

describe('the way of something the app does', () => {
  const places: CodeMap['places'] = [{ id: 0, name: 'app', repo: 0, path: '' }, ...['a', 'b', 'c'].map((n, i) => ({ id: i + 1, name: n, up: 0, repo: 0, path: `${n}.ts`, file: true as const }))];
  const map = new CodeAtlas({ repos: [{ name: 'app', root: true }], places, uses: [] });
  const way = (steps: string[], sure?: (boolean | null)[]) => stopsOf(map, { name: '', idea: '', decisions: [], steps: steps.map((s) => ({ who: s, say: '', kind: s === 'you' ? 'you' : 'rule', ...(s === 'you' ? {} : { where: `${s}.ts:1` }) })), ...(sure ? { sure } : {}) } as Idea, 0, new Set([1, 2, 3]));
  it('draws a sure line only when the code bears it out', () => {
    expect(way(['a', 'b', 'c'], [true, false]).map((s) => s.line)).toEqual(['code', 'code', 'told']);
    expect(way(['a', 'b'], [null])[1]!.line).toBe('told');
    expect(way(['a', 'b'])[1]!.line).toBe('told');
  });
  it('draws no line over somebody doing something in between', () => { expect(way(['you', 'a', 'you', 'b', 'c'], [true, true, true, true]).map((s) => s.line)).toEqual(['person', 'person', 'code']); });
  it('keeps every number of a place the way comes back to', () => { expect(numbersAt(way(['a', 'b', 'a'], [true, true])).get(1)).toEqual([1, 3]); });
});

describe('where it lies', () => {
  const big = (parts: number, files: number): CodeAtlas => {
    const places: CodeMap['places'] = [{ id: 0, name: 'app', repo: 0, path: '' }], uses: CodeMap['uses'] = [];
    for (let p = 0; p < parts; p++) { const up = places.push({ id: places.length, name: `Part ${p}`, up: 0, repo: 0, path: `p${p}` }) - 1; for (let f = 0; f < files; f++) { const n = places.push({ id: places.length, name: `f${p}-${f}`, up, repo: 0, path: `p${p}/${f}.ts`, file: true }) - 1; if (p) uses.push([n, n - files - 1]); } }
    return new CodeAtlas({ repos: [{ name: 'app', root: true }], places, uses });
  };
  it('lays no two frames over each other, and everything in its frame', () => {
    const { frames, whole } = lay(big(14, 60), 0);
    for (const a of frames) {
      for (const b of frames) if (a !== b) expect(a.x + a.wide <= b.x || b.x + b.wide <= a.x || a.y + a.high <= b.y || b.y + b.high <= a.y).toBe(true);
      for (const t of a.rest ? [...a.tiles, a.rest] : a.tiles) expect(t.x > a.x && t.y > a.y && t.x + t.wide < a.x + a.wide && t.y + t.high < a.y + a.high).toBe(true);
      expect(a.tiles.length + a.more).toBe(60);
      expect(a.x >= whole.left && a.x + a.wide <= whole.right + 0.01 && a.y >= whole.top - 0.01 && a.y + a.high <= whole.bottom + 0.01).toBe(true);
    }
  });
  it('puts what others build on at the right', () => {
    const { frames } = lay(big(3, 2), 0, { width: 2000, height: 200 });
    const x = (n: string) => frames.find((f) => f.id === big(3, 2).map.places.find((p) => p.name === n)!.id)!.x;
    expect(x('Part 2')).toBeLessThan(x('Part 0'));
  });
  it('is empty when nothing is in it', () => { expect(lay(big(0, 0), 0)).toMatchObject({ frames: [], links: [] }); });
  it('goes around at the side between two that stand under each other', () => {
    expect(line({ x: 0, y: 0, wide: 10, high: 10 }, { x: 0, y: 50, wide: 10, high: 10 })).toBe('M10 5C46 5 46 55 10 55');
    expect(line({ x: 0, y: 0, wide: 10, high: 10 }, { x: 30, y: 0, wide: 10, high: 10 })).toBe('M10 5C20 5 20 5 30 5');
  });
});
