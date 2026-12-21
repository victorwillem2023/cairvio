// The sample answers in the skills are what agents copy when they talk to the owner. Each one reads in a minute,
// ends with what is needed from the owner, and uses none of the kit's own words (payload/workflow/guides/WORDS.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CAIRVIO_RULES_BODY } from '../src/glue.mjs';

const root = join(import.meta.dirname, '..');
// the first table only: the one after it shows how a report reads, not kit words
const words = readFileSync(join(root, 'payload/workflow/guides/WORDS.md'), 'utf8').split('## How a report reads')[0]
  .split('\n')
  .filter((l) => l.startsWith('| ') && !l.startsWith('| Kit word') && !l.startsWith('| ---'))
  .map((l) => l.split('|')[1].trim());

function mdFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...mdFiles(p));
    else if (name.endsWith('.md')) out.push(p);
  }
  return out;
}

const skillDirs = [join(root, 'payload/.claude/skills')];
for (const m of readdirSync(join(root, 'modules'))) {
  try { if (statSync(join(root, 'modules', m, 'payload/.claude/skills')).isDirectory()) skillDirs.push(join(root, 'modules', m, 'payload/.claude/skills')); } catch {}
}

// A sample answer: a run of "> " lines with a "Needed from you:" line in it (briefs to subagents have none).
function samples(file) {
  const found = [];
  let block = [];
  for (const line of [...readFileSync(file, 'utf8').split(/\r?\n/), '']) {
    const quoted = /^\s*> /.exec(line);
    if (quoted) { block.push(line.slice(quoted[0].length)); continue; }
    if (block.some((l) => l.startsWith('Needed from you:'))) found.push(block);
    block = [];
  }
  return found;
}

const all = skillDirs.flatMap(mdFiles).flatMap((f) => samples(f).map((lines) => ({ file: f.slice(root.length + 1), lines })));

test('the word list is read', () => {
  assert.ok(words.includes('seam') && words.includes('step back'), words.join(', '));
});

test('there are sample answers to check', () => {
  assert.ok(all.length >= 8, `found ${all.length}`);
});

for (const { file, lines } of all) {
  test(`${file}: "${lines[0].slice(0, 40)}" reads in a minute, in plain words`, () => {
    const ask = lines.findIndex((l) => l.startsWith('Needed from you:'));
    assert.ok(ask >= lines.length - 2, 'it ends with "Needed from you:" (a line, wrapped at most once)');
    const text = lines.join(' ');
    const count = text.split(/\s+/).length;
    assert.ok(lines.length <= 9 && count <= 120, `${lines.length} lines, ${count} words: at most 9 lines and 120 words`);
    const long = lines.filter((l) => l.split(/\s+/).length > 30);
    assert.deepEqual(long, [], 'a line of at most 30 words: the rest comes on "details"');
    const used = words.filter((w) => new RegExp(`(^|[^\\w])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s)?([^\\w]|$)`, 'i').test(text));
    assert.deepEqual(used, [], `kit words in a sample answer: say what they mean (payload/workflow/guides/WORDS.md)`);
  });
}

// A sample answer reads like a person talking, not a form (WORDS.md, *How a report reads*): no labels in front of
// fragments ("Now:", "Why:", "Fix:") but the last line's ask, and no arrows.
const LABEL = /^(?:\*\*)?[A-Z][a-z]+(?: [a-z]+){0,2}(?::\*\*|\*\*:|:) /;
for (const { file, lines } of all) {
  test(`${file}: "${lines[0].slice(0, 40)}" reads like sentences, not a form`, () => {
    const labelled = lines.filter((l, i) => !(i === 0 && /^\*\*.*\*\*/.test(l)) && LABEL.test(l) && !l.startsWith('Needed from you:') && !/^(?:Open|Try this|Not in this card|Goal):/.test(l));
    assert.deepEqual(labelled, [], 'a line that starts with a label: say it as a sentence');
    assert.ok(!lines.some((l) => /→|->/.test(l)), 'no arrows: say where it goes in words, or leave it to the page');
    const paths = lines.filter((l) => /(?:^|[\s`(])[\w.-]+\/[\w./-]*\.[a-z]{1,4}\b|(?:^|[\s`(])[\w-]+\.(?:m?[jt]sx?|py|rs|go|css|html|json|ya?ml)\b/.test(l) && !/^(?:Open|Try this):/.test(l));
    assert.deepEqual(paths, [], 'a file by its name in workflow/names.json, not its path (npm run names -- --say)');
  });
}

test('standalone rules block carries the plain-reply contract', () => {
  assert.match(CAIRVIO_RULES_BODY, /cairvio levels --replies/);
  assert.match(CAIRVIO_RULES_BODY, /cairvio skill guide WORDS/);
  assert.match(CAIRVIO_RULES_BODY, /Files that change/);
});
