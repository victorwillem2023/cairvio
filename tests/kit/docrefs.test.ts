// The docs check (workflow/tools/lib/docrefs.mjs): a doc that names a file or npm script that no longer exists.
// Pure function, in-memory docs; no disk.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { commentRefs, findStaleRefs, newStaleRefs, placesOf } from '../../payload/workflow/tools/lib/docrefs.mjs';

const docs = (o: Record<string, string>) => new Map(Object.entries(o));
const has = (...paths: string[]) => (p: string) => paths.includes(p);

describe('doc references', () => {
  it('a doc that names a file that does not exist fails with the doc, line and path', () => {
    const d = docs({ 'docs/GUIDE.md': 'Intro\n\nSee `src/web/ui/old.ts` and `src/web/ui/new.ts`.' });
    const stale = findStaleRefs(d, has('src/web/ui/new.ts'), []);
    assert.deepEqual(stale, [{ doc: 'docs/GUIDE.md', line: 3, ref: 'src/web/ui/old.ts' }]);
  });
  it('a path with a line number or an anchor is checked without it', () => {
    const d = docs({ 'a.md': '`src/a.ts:41` `src/a.ts#L12` `src/b.ts:3-9`' });
    const stale = findStaleRefs(d, has('src/a.ts'), []);
    assert.deepEqual(stale.map((s) => s.ref), ['src/b.ts']);
  });
  it('a glob or a <placeholder> path in a doc is not checked', () => {
    const d = docs({ 'a.md': '`src/web/ui/*.ts` `workflow/specs/<topic>.md` `tests/<name>.test.ts` `docs/{a,b}.md`' });
    assert.deepEqual(findStaleRefs(d, () => false, []), []);
  });
  it('npm run <script> in a doc fails when package.json has no such script', () => {
    const d = docs({ 'a.md': 'Use `npm run gate` or `npm run nope`.\n```sh\nnpm run gone   # old\nnpm run gate\n```' });
    const stale = findStaleRefs(d, () => true, ['gate']);
    assert.deepEqual(stale.map((s) => [s.line, s.ref]), [[1, 'npm run nope'], [3, 'npm run gone']]);
  });
  it('a bare file name without a folder is not checked', () => {
    const d = docs({ 'a.md': 'The `service.ts` file and `README.md` and `lib/x.ts`.' });
    assert.deepEqual(findStaleRefs(d, () => false, []), []);
  });
  it('a reference already in the baseline is accepted and a new one is refused', () => {
    const d = docs({ 'a.md': '`src/old.ts` `src/newer.ts`' });
    const stale = findStaleRefs(d, () => false, []);
    const fresh = newStaleRefs(stale, ['a.md|src/old.ts']);
    assert.deepEqual(fresh.map((s) => s.ref), ['src/newer.ts']);
  });
  it('a path under a root the project names is checked; one under the kit\'s workflow/ is not (a guide a module may not bring)', () => {
    const d = docs({ 'a.md': '`app/old.py` `app/new.py` `workflow/guides/API.md`' });
    const stale = findStaleRefs(d, has('app/new.py'), [], { roots: ['app', 'workflow'], tracked: ['app/new.py', 'workflow/x.md'] });
    assert.deepEqual(stale.map((s) => s.ref), ['app/old.py']);
  });
  it('a short path from a folder of the repo is gone when no tracked path ends with it; one from no such folder is left alone', () => {
    const tracked = ['src/core/bike/busy-rule.ts', 'src/pipeline/generate/loops/hunts.ts', 'dist-not/x.ts'];
    tracked.push('.github/workflows/gate.yml');
    const d = docs({ 'docs/code/bike.md': '`core/busy-rule.ts` `bike/busy-rule.ts` `generate/loops/` `generate/hunts.ts` `dist/server.mjs` `github.com/a/b` `.github/workflows/release.yml`' });
    const stale = findStaleRefs(d, () => false, [], { tracked });
    assert.deepEqual(stale.map((s) => s.ref), ['core/busy-rule.ts', 'generate/hunts.ts']);
  });
});

describe('comments that name a gone path', () => {
  const has = (...paths: string[]) => (p: string) => paths.includes(p);
  it('reads the paths in line and block comments, a folder too, and names the ones that are gone with their line', () => {
    const code = new Map([['src/web/view.ts', [
      "import { peak } from '../core/peak'; // the top, from src/core/peak.ts",
      '/* the old list: src/core/old-list.ts.',
      ' * moved to src/core/climb/ in #839 */',
      "const url = 'https://example.com/src/core/x.ts'; // see docs/HOW.md:12",
      "const s = 'src/core/gone.ts'; // not a comment above",
      '// a pattern: src/core/*.ts, a placeholder: src/<part>/index.ts',
    ].join('\n')]]);
    assert.deepEqual(commentRefs(code, has('src/core/peak.ts', 'docs/HOW.md')), [
      { doc: 'src/web/view.ts', line: 2, ref: 'src/core/old-list.ts' },
      { doc: 'src/web/view.ts', line: 3, ref: 'src/core/climb/' }]);
  });
  it('reads "# " comments, and leaves a private field (#x) alone', () => {
    assert.deepEqual(commentRefs(new Map([['src/a.py', '# reads tests/fixtures/a.json\nx = 1']]), has()), [{ doc: 'src/a.py', line: 1, ref: 'tests/fixtures/a.json' }]);
    assert.deepEqual(commentRefs(new Map([['src/a.ts', 'const n = this.#src/tests/gone.ts;']]), has()), [], 'a # in code is no comment');
    assert.deepEqual(commentRefs(new Map([['src/a.py', 'x = load()  # reads tests/fixtures/gone.json']]), has()).map((r) => r.ref), ['tests/fixtures/gone.json'], 'a # after code in Python');
    assert.deepEqual(commentRefs(new Map([['src/a.ts', "/* lint: off */ import x from 'src/legacy/x';"]]), has()), [], 'the code after a one-line block comment is no comment');
    assert.deepEqual(commentRefs(new Map([['src/a.ts', "const header = '// generated from src/schema/old.json'; // made by src/gen.ts"]]), has()), [{ doc: 'src/a.ts', line: 1, ref: 'src/gen.ts' }], 'a // inside quotes is text');
    assert.deepEqual(commentRefs(new Map([['src/a.ts', 'const s = "it\'s"; // built from src/core/gone.ts']]), has()), [{ doc: 'src/a.ts', line: 1, ref: 'src/core/gone.ts' }], 'an apostrophe in a string');
    assert.deepEqual(commentRefs(new Map([['src/a.ts', '// one per kind: src/core/geo-<kind>.ts, src/a.{ts,tsx}, src/core/geo.*']]), has()), [], 'a placeholder, a list or a glob is no path');
  });
  it('looks for a path from the file\'s own app in a monorepo too', () => {
    assert.deepEqual(placesOf('src/core/peak.ts', 'apps/web/src/view.ts', ['apps/web/', 'apps/api']), ['src/core/peak.ts', 'apps/web/src/core/peak.ts']);
    const app = new Map([['apps/web/src/view.ts', '// from src/core/peak.ts']]);
    assert.deepEqual(commentRefs(app, has('apps/web/src/core/peak.ts'), ['apps/web/']), []);
    assert.equal(commentRefs(app, has('apps/web/src/core/peak.ts')).length, 1, 'without the app it is gone');
  });
});
