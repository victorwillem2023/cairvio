// The style count (workflow/scripts/look.mjs): what the style allows, what the code uses, and the plain lines it prints.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { hasLook, addedLines, countLook, cssOfHtml, declarations, driftLines, driftOf, lookLines, styleNumbers, tokensOf } from '../../../modules/ui/payload/workflow/scripts/look.mjs';

describe('the first Look and per-card mockups', () => {
  it('distinguishes a real Look from starter copy, placeholders and other sections', () => {
    const skeleton = "## Look\r\nWhat the screens are like, in sentences the owner agrees with\r\n(`/ui`, `drawing.md`); every pick adds a line.\r\n- **How loud.** <work tool>, and what that means.\r\n## Colour\r\nBlue";
    assert.equal(hasLook(skeleton), false);
    assert.equal(hasLook('## Colour\nRed'), false);
    assert.equal(hasLook('## Look\n<!-- waiting -->\nTBD'), false);
    assert.equal(hasLook(skeleton.replace('<work tool>', 'Quiet and dense')), true);
    assert.equal(hasLook('## Look\nA field journal with hand-drawn markers.'), true);
  });
  it('recommends by audience before the board threshold, then follows the project levels', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'first-look-'));
    try {
      mkdirSync(join(cwd, 'workflow/config'), { recursive: true });
      mkdirSync(join(cwd, 'docs'));
      const phase = (process: object) => writeFileSync(join(cwd, 'workflow/levels.json'), JSON.stringify({ phase: 'prototype', process }));
      const run = (audience: string, effort: string) => {
        writeFileSync(join(cwd, 'workflow/config/project.json'), JSON.stringify({ project: { audience } }));
        const lookScript = existsSync(resolve(import.meta.dirname, '../scripts/look.mjs'))
    ? resolve(import.meta.dirname, '../scripts/look.mjs')
    : resolve(import.meta.dirname, '../../../modules/ui/payload/workflow/scripts/look.mjs');
  return execFileSync(process.execPath, [lookScript, '--plan', effort], { cwd, encoding: 'utf8' }).trim();
      };
      phase({});
      assert.equal(run('me', 'small'), 'Look: defer\nCard: draft');
      assert.equal(run('me', 'medium'), 'Look: choose once, recommend draft\nCard: draft');
      assert.equal(run('customers', 'medium'), 'Look: choose once, recommend look\nCard: draft');
      assert.equal(run('team', 'large'), 'Look: choose once, recommend look\nCard: mockups');
      writeFileSync(join(cwd, 'docs/STYLE.md'), '## Look\nQuiet, high contrast, large numbers.');
      assert.equal(run('me', 'medium'), 'Look: recorded\nCard: draft');
      assert.equal(run('customers', 'large'), 'Look: recorded\nCard: mockups');
      phase({ uiBoard: 'medium' });
      assert.equal(run('team', 'medium'), 'Look: recorded\nCard: mockups');
    } finally { rmSync(cwd, { recursive: true, force: true, maxRetries: 5 }); }
  });
});

const TOKENS = `:root { --ink: #10261F; --paper: #fff; --r-s: 8px; --r-m: 14px; --s1: 4px; --s2: 8px; --s3: 1rem; }
:root[data-theme='dark'] { --ink: #e4ebe7; }
body { color: var(--ink); padding: var(--s2); }`;
const STYLE = `# UI style\n\n## Type (3 sizes)\n\n| Name | Size | Voice |\n|---|---|---|\n| title | 20 | condensed |\n| body | 16 | normal |\n| caption | 12 | normal |\n\n## Shape\n\n- Radius: **8** (buttons), **14** (cards), **pill**.\n- Spacing: **4, 8, 16, 24**.\n`;

describe('what the style allows', () => {
  it('the tokens file gives its colours in both themes, and the radii and gaps its named variables hold', () => {
    const t = tokensOf(TOKENS);
    assert.deepEqual([...t.colour.keys()], ['#10261f', '#ffffff', '#e4ebe7'], 'short and upper-case hex are one colour');
    assert.deepEqual([...t.radius.keys()], [8, 14]);
    assert.deepEqual([...t.gap.keys()], [4, 8, 16], '1rem is 16 px');
  });
  it('STYLE.md gives the Size column of its Type table and the numbers on its Radius and Spacing lines', () => {
    assert.deepEqual(styleNumbers(STYLE), { size: [12, 16, 20], radius: [8, 14], gap: [4, 8, 16, 24] });
  });
});

describe('what the code uses', () => {
  it('reads rem, brackets and "and" in STYLE.md, and leaves out the words in brackets after a radius', () => {
    const md = '## Type\n\n| Name | Size |\n|---|---|\n| body | 1rem |\n| small | 0.875rem |\n\n- Radius: **8** (buttons, cards 12), 0.75rem\n- Spacing: multiples of 4 (4, 8, 16, 24), 1.5 and 3\n';
    assert.deepEqual(styleNumbers(md), { size: [14, 16], radius: [8, 12], gap: [1.5, 3, 4, 8, 16, 24] });
  });
  it('a colour that is a token inside rgb(), and a url(#id), are not colours written out', () => {
    const tokens = tokensOf(TOKENS), style = styleNumbers(STYLE);
    const r = countLook([{ path: 'a.css', css: '.a { color: rgb(var(--ink) / 50%); fill: url(#fade); background: rgba(16, 38, 31, .5); }' }], { tokens, style, tokensPath: 'x' });
    assert.deepEqual([...r.kinds.colour.values.keys()], ['rgba(16,38,31,.5)']);
  });
  it('reads declarations, not selectors, with their line', () => {
    const d = declarations('a:hover {\n  color: red;\n  /* margin: 3px */\n  margin: 3px 0;\n}');
    assert.deepEqual(d.map((x) => [x.prop, x.line]), [['color', 2], ['margin', 4]]);
  });
  it('reads an html page\'s style blocks and style attributes on their own lines', () => {
    const css = cssOfHtml('<p>\n<b style="padding: 5px">x</b>\n<style>\n.a { gap: 7px }\n</style>');
    assert.deepEqual(declarations(css).map((x) => [x.prop, x.line]), [['padding', 2], ['gap', 4]]);
  });
  it('counts what is off the style, says when a colour is a token written out, and ranks the files', () => {
    const tokens = tokensOf(TOKENS), style = styleNumbers(STYLE);
    const result = countLook([
      { path: 'src/web/styles.css', css: TOKENS },
      { path: 'src/web/a.css', css: '.a { color: #10261f; font-size: 13px; border-radius: 999px; padding: 6px 8px; margin: 0; }' },
      { path: 'src/web/b.css', css: '.b { background: rgba(0, 0, 0, .3); font: 600 12px/1.4 var(--font); gap: var(--s2); border-radius: 3px; }' },
      { path: 'src/web/c.css', css: '.c { color: var(--ink); }' },
    ], { tokens, style, tokensPath: 'src/web/styles.css' });
    assert.equal(result.kinds.colour.off, 2);
    assert.equal(result.kinds.colour.values.get('#10261f')?.sameAs, '--ink');
    assert.deepEqual([result.kinds.size.off, result.kinds.size.scale], [1, 1], '13 px is off; 12 px in the font shorthand is on the scale, 1.4 is a line height');
    assert.deepEqual([result.kinds.radius.off, result.kinds.radius.scale], [1, 1], 'a pill is always allowed');
    assert.deepEqual([result.kinds.gap.off, result.kinds.gap.scale], [1, 1], '6 px is off, 8 px on, 0 is nothing');
    assert.deepEqual(result.files.map((f) => [f.file, f.total]), [['src/web/a.css', 3], ['src/web/b.css', 2]]);
    const text = lookLines(result, { tokens, style, scanned: 4, folder: 'src' });
    assert.match(text, /Font sizes: the style says 3 \(12, 16, 20\); the code also uses 1 other, 1 time\./);
    assert.match(text, /1 of them are a token's value written out: use the token/);
    assert.match(text, /src\/web\/a\.css: 3 \(1 colour, 1 size, 1 gap\)/);
  });
  it('says so when everything keeps to the style', () => {
    const tokens = tokensOf(TOKENS), style = styleNumbers(STYLE);
    const result = countLook([{ path: 'src/web/c.css', css: '.c { color: var(--ink); padding: 8px; }' }], { tokens, style, tokensPath: 'x' });
    assert.match(lookLines(result, { tokens, style, scanned: 1, folder: 'src' }), /Every stylesheet keeps to the style\./);
  });
});

describe('style drift: what a change adds', () => {
  const DIFF = ['diff --git a/src/web/a.css b/src/web/a.css', '--- a/src/web/a.css', '+++ b/src/web/a.css', '@@ -3,0 +4,3 @@',
    '+  color: #10261f;', '+  padding: 6px;', '+  font-size: 16px;', '@@ -9 +11 @@', '-  margin: 2px;', '+  margin: 8px;',
    '+++ b/src/web/p.html', '@@ -1 +1,3 @@', '+<b style="border-radius: 3px">x</b>', '+.a { gap: 7px }', '+<p>Spacing: 5px apart</p>',
    '+++ b/src/x.ts', '@@ -1 +1 @@', '+const a = "color: red";'].join('\n');
  it('reads the added lines of stylesheets and pages, with their line in the new file', () => {
    assert.deepEqual(addedLines(DIFF).map((a) => `${a.file}:${a.line}`), ['src/web/a.css:4', 'src/web/a.css:5', 'src/web/a.css:6', 'src/web/a.css:11', 'src/web/p.html:1', 'src/web/p.html:2', 'src/web/p.html:3']);
  });
  it('names each value outside the style, and the token a written-out value already is', () => {
    const css = ['.a {', '  /* was:', '  color: #123456; */', '  color: #10261f;', '  padding:', '    6px;', '  font-size: 16px;', '  margin: 3px;', '}'].join('\n');
    const html = ['<b style="border-radius: 3px">x</b>', '<style>', '.a { gap: 7px }', '</style>', '<script>', 'const t = { color: "#abcdef" };', '</script>', 'see: #123'].join('\n');
    const tokens = '  --brand: #ff0000;\n';
    const found = driftOf([
      { file: 'src/web/a.css', text: css, added: new Set([2, 3, 4, 6, 7]) },
      { file: 'src/web/p.html', text: html, added: new Set([1, 3, 6, 8]) },
      { file: 'src/web/tokens.css', text: tokens, added: new Set([1]) },
    ], { tokens: tokensOf(TOKENS), style: styleNumbers(STYLE), tokensPath: 'src/web/tokens.css' });
    assert.deepEqual(found.map((f) => [f.file, f.line, f.kind, f.value, f.sameAs]), [
      ['src/web/a.css', 4, 'colour', '#10261f', '--ink'], ['src/web/a.css', 5, 'gap', '6', null],
      ['src/web/p.html', 1, 'radius', '3', null], ['src/web/p.html', 3, 'gap', '7', null],
    ], 'a comment, a script, a page\'s text, a line not added and the tokens themselves are not drift; 16 px is in the style');
    const text = driftLines(found);
    assert.match(text, /adds 4 values outside the style/);
    assert.match(text, /src\/web\/a\.css:4 {2}colour #10261f: that is --ink, use var\(--ink\)/);
    assert.match(text, /src\/web\/a\.css:5 {2}gap 6 px: use a token, or add it to the style first/);
  });
  it('says so when the change keeps to the style', () => {
    assert.equal(driftLines([]), 'style drift: the change keeps to the style');
  });
});
