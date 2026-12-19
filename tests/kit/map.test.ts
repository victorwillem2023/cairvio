// The file map (workflow/tools/lib/map.mjs): one line per source file, from its opening comment and imports.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const WF_TOOLS = existsSync(resolve(import.meta.dirname, '..', 'tools'))
  ? resolve(import.meta.dirname, '..', 'tools')
  : resolve(import.meta.dirname, '../../payload/workflow/tools');
import { summaryOf, renderMap, sameMap, findInMap, usesInMap, withoutImports } from '../../payload/workflow/tools/lib/map.mjs';
import { buildGraph } from '../../payload/workflow/tools/lib/graph.mjs';

describe('file map', () => {
  it('takes the first sentence of a file\'s opening comment, across lines', () => {
    const src = '// The energy an outing costs (D11, board 43), from your weight\n// along the route. Pure.\nimport x from "./x";\n';
    assert.equal(summaryOf(src), 'The energy an outing costs (D11, board 43), from your weight along the route.');
  });
  it('skips a shebang and reads a block comment too', () => {
    assert.equal(summaryOf('#!/usr/bin/env node\n// The gate: one command. More.\n'), 'The gate: one command.');
    assert.equal(summaryOf('/* Styles for x.\n * more */\n'), 'Styles for x.');
  });
  it('says "(no opening comment)" for a file that has none', () => {
    assert.equal(summaryOf('export const a = 1;\n'), '(no opening comment)');
  });
  it('lists each file with the project files it imports, grouped by folder', () => {
    const files = new Map([
      ['src/core/a.ts', '// Alpha thing. Detail.\nimport { b } from "./b";\n'],
      ['src/core/b.ts', '// Beta thing.\n'],
      ['src/web/c.ts', '// Gamma.\nimport { a } from "../core/a";\nimport { b } from "../core/b";\n'],
    ]);
    const md = renderMap(buildGraph(files), ['src/core/**', 'src/web/**']);
    assert.match(md, /## src\/core\n/);
    assert.match(md, /- `a\.ts`: Alpha thing\. → b\n/);
    assert.match(md, /- `b\.ts`: Beta thing\.\n/);
    assert.match(md, /- `c\.ts`: Gamma\. → core\/a, core\/b\n/);
  });
});

describe('file map banners', () => {
  it('ignores ==== banner lines around a title', () => {
    const src = '// ==========\n// Famous recipes. Official versions.\n// ==========\n';
    assert.equal(summaryOf(src), 'Famous recipes.');
  });
});

describe('file map staleness', () => {
  it('a map that differs from what the code would write now is out of date, line endings aside', () => {
    assert.ok(sameMap('a\r\nb\r\n', 'a\nb\n'));
    assert.ok(!sameMap('a\nb\n', 'a\nc\n'));
    assert.ok(!sameMap(null, 'a\n'));
  });
});

describe('file map find', () => {
  const map = [
    '# File map', '', 'intro line', '',
    '## src/core', '- `a.ts`: Alpha route thing.', '- `b.ts`: Beta thing.', '',
    '## src/web', '- `c.ts`: Gamma Route view. \u2192 core/a', '- `d.ts`: Delta.', '',
  ].join('\n');
  it('map find returns exactly the two lines that contain the word, each under its folder heading', () => {
    const r = findInMap(map, ['route'], 40);
    assert.deepEqual(r.lines, ['## src/core', '- `a.ts`: Alpha route thing.', '## src/web', '- `c.ts`: Gamma Route view. \u2192 core/a']);
    assert.equal(r.more, 0);
  });
  it('map find needs every word and ignores case', () => {
    assert.deepEqual(findInMap(map, ['ROUTE', 'gamma'], 40).lines, ['## src/web', '- `c.ts`: Gamma Route view. \u2192 core/a']);
    assert.deepEqual(findInMap(map, ['route', 'delta'], 40).lines, []);
  });
  it('map find says nothing matches for an unknown word and exits 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'map-find-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: dir });
      mkdirSync(join(dir, 'workflow/config'), { recursive: true });
      writeFileSync(join(dir, 'workflow/config/project.json'), '{}\n');
      mkdirSync(join(dir, 'docs'));
      writeFileSync(join(dir, 'docs/MAP.md'), '# Map\n## src/core\n- `a.ts`: Alpha.\n');
      const r = spawnSync(process.execPath, [join(WF_TOOLS, 'map.mjs'), '--find', 'zzqxunknownword'], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stdout + r.stderr, /map: nothing matches zzqxunknownword/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('map find matches the description only, not the files that import a word', () => {
    assert.deepEqual(findInMap(map, ['core'], 25).lines, []);
    assert.equal(findInMap(map, ['gamma'], 25).lines.length, 2);
  });
  it('map uses lists the files that import a given file, each under its folder heading', () => {
    const m = map + '- `e.ts`: Epsilon. \u2192 core/a, core/ab\n';
    assert.deepEqual(usesInMap(m, 'core/a', 25).lines, ['## src/web', '- `c.ts`: Gamma Route view. \u2192 core/a', '- `e.ts`: Epsilon. \u2192 core/a, core/ab']);
    assert.equal(usesInMap(m, 'core/ab', 25).lines.length, 2);
    assert.deepEqual(usesInMap(m, 'core', 25).lines, []);
  });
  it('map uses says nothing matches for a file nobody imports and exits 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'map-uses-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: dir });
      mkdirSync(join(dir, 'workflow/config'), { recursive: true });
      writeFileSync(join(dir, 'workflow/config/project.json'), '{}\n');
      mkdirSync(join(dir, 'docs'));
      writeFileSync(join(dir, 'docs/MAP.md'), '# Map\n## src/core\n- `a.ts`: Alpha.\n');
      const r = spawnSync(process.execPath, [join(WF_TOOLS, 'map.mjs'), '--uses', 'core/zzqxnobody'], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stdout + r.stderr, /map: nothing matches core\/zzqxnobody/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('map find prints a line without its imports (--imports keeps them)', () => {
    assert.equal(withoutImports('- `c.ts`: Gamma Route view. \u2192 core/a'), '- `c.ts`: Gamma Route view.');
    assert.equal(withoutImports('- `d.ts`: Delta.'), '- `d.ts`: Delta.');
    assert.equal(withoutImports('## src/web'), '## src/web');
  });
  it('map find stops at 25 lines and says how many more there are', () => {
    const big = '## d\n' + Array.from({ length: 45 }, (_, i) => '- `f' + i + '.ts`: thing.').join('\n') + '\n';
    const r = findInMap(big, ['thing'], 25);
    assert.equal(r.lines.length, 24, 'heading plus 23 files; the last line is kept for the note');
    assert.equal(r.more, 22);
  });
});

describe('map --check on a Windows checkout', () => {
  it('passes when workflow/record has CRLF line endings (the kit\'s guides keep their mark in the docs index)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'map-crlf-'));
    try {
      cpSync(WF_TOOLS, join(dir, 'workflow/tools'), { recursive: true });
      mkdirSync(join(dir, 'docs'));
      writeFileSync(join(dir, 'workflow/config.json'), JSON.stringify({ map: { out: 'docs/MAP.md', folders: [] }, skipFiles: [] }));
      writeFileSync(join(dir, 'docs/GUIDE.md'), '# Guide\n\nThe kit\'s guide.\n');
      writeFileSync(join(dir, 'docs/OWN.md'), '# Own\n\nThe project\'s own page.\n');
      const record = ['kit 3.3.0', 'sha 0123abcd docs/GUIDE.md', ''];
      writeFileSync(join(dir, 'workflow/record'), record.join('\n'));
      const git = (...a: string[]) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
      git('init', '-q');
      const map = (...a: string[]) => spawnSync(process.execPath, ['workflow/tools/map.mjs', ...a], { cwd: dir, encoding: 'utf8' });
      assert.equal(map().status, 0);
      assert.match(readFileSync(join(dir, 'docs/README.md'), 'utf8'), /GUIDE\.md.*the kit's/i);
      writeFileSync(join(dir, 'workflow/record'), record.join('\r\n'));
      const r = map('--check');
      assert.equal(r.status, 0, r.stdout + r.stderr);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
