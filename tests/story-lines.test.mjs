// The lines of a story for translators and voice actors: templates/plugins/story/skills/story/lines.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { linesOf, look, readPo, wordsIn } from '../templates/plugins/story/skills/story/lines.mjs';

const SCRIPT = fileURLToPath(new URL('../templates/plugins/story/skills/story/lines.mjs', import.meta.url));
const STORY = `INCLUDE storm.ink
VAR coins = 3
-> the_bell
=== the_bell ===
# scene: The bell
# place: The lighthouse
You ring the bell. // a note
bram: Evening! # as: A man
bram: You have {coins} coins, "friend".
* {coins > 2} [Pay] -> storm
+ [Wait]Wait{coins: a|b} -> END
- Then it is quiet. -> END
{coins > 1:
  Rich!
- else: Poor!
}
/* not
a line */
=== function f(x) ===
~ return x
`;
function game(t, story = STORY) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio lines '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }, text = (path) => readFileSync(join(dir, path), 'utf8');
  put('story/story.ink', story); put('story/storm.ink', '=== storm ===\r\n# scene: Storm\r\nRain.\r\n-> END\r\n');
  put('characters/bram.md', '# Bram\n\n## Who\n\nA keeper\n\n## How they talk\n\nShort.\n\n> Evening.\n');
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, args[0], dir, ...args.slice(1)], { encoding: 'utf8' });
  const idOf = (words) => linesOf(dir).lines.find((l) => l.text === words)?.id;
  return { dir, put, text, run, idOf };
}

test('finds what a player reads, and leaves logic, notes and functions alone', (t) => {
  const { dir } = game(t), { lines, loose } = linesOf(dir);
  assert.deepEqual(lines.map((l) => [l.kind, l.who, l.text]), [['told', '', 'You ring the bell.'], ['line', 'bram', 'Evening!'], ['as', 'bram', 'A man'], ['line', 'bram', 'You have {coins} coins, "friend".'], ['choice', '', 'Pay'], ['told', '', 'Then it is quiet.'], ['told', '', 'Rich!'], ['told', '', 'Poor!'], ['told', '', 'Rain.'], ['name', 'bram', 'Bram']]);
  assert.deepEqual(loose, [{ file: 'story/story.ink', row: 11, text: '+ [Wait]Wait{coins: a|b} -> END' }]);
  assert.deepEqual([wordsIn('~ x = 1'), wordsIn('-> END'), wordsIn('# scene: A'), wordsIn('\\# no tag').text], [null, null, null, '\\# no tag']);
});

test('names each line once, in the place where Ink reads it, and changes nothing else', (t) => {
  const { text, run, put, idOf } = game(t);
  assert.equal(run('give', 'nl').status, 0);
  const now = text('story/story.ink');
  assert.equal(now.replace(/ #id:[\w-]+/g, ''), STORY);
  assert.match(now, /You ring the bell\. #id:the_bell_\w{4} \/\/ a note\nbram: Evening! # as: A man #id:the_bell_\w{4}\n/);
  assert.match(now, /\[Pay #id:the_bell_\w{4}\] -> storm\n/);
  assert.match(now, /quiet\. #id:the_bell_\w{4} -> END/);
  assert.match(text('story/storm.ink'), /^=== storm ===\r\n# scene: Storm\r\nRain\. #id:storm_\w{4}\r\n-> END\r\n$/);
  run('give');
  assert.equal(text('story/story.ink'), now);
  // a line that somebody copied gets a name of its own
  const id = idOf('Rich!');
  put('story/story.ink', now.replace(`  Rich! #id:${id}`, `  Rich! #id:${id}\n  Richer! #id:${id}`));
  run('give');
  assert.equal(idOf('Rich!'), id);
  assert.ok(idOf('Richer!') && idOf('Richer!') !== id);
  // also when the duplicate id ends with a hyphen
  put('story/story.ink', '-> a\n=== a ===\nFirst. #id:intro-\nSecond. #id:intro-\n-> END\n');
  run('give');
  assert.equal(idOf('First.'), 'intro-');
  assert.ok(idOf('Second.') && idOf('Second.') !== 'intro-');
  // a choice with #id after ] keeps its tag and does not get a second one inside []
  const afterChoice = '-> a\n=== a ===\n+ [Pay] #id:the_bell_1234 -> END\n';
  assert.deepEqual(wordsIn('+ [Pay] #id:the_bell_1234 -> END').tags, ['id:the_bell_1234']);
  put('story/story.ink', afterChoice);
  run('give');
  assert.equal(text('story/story.ink'), afterChoice);
});

test('non-ASCII scene names keep a single #id across repeated give runs', (t) => {
  const { text, run } = game(t, '-> début\n\n=== début ===\n# scene: Début\nBonjour.\n-> END\n');
  assert.equal(run('give', 'nl').status, 0);
  const afterFirst = text('story/story.ink');
  assert.match(afterFirst, /Bonjour\. #id:début_\w{4}\n/);
  assert.equal(run('give').status, 0);
  assert.equal(text('story/story.ink'), afterFirst);
});

test('look on a fresh project without story.ink returns 0 lines and never falls back to cwd', (t) => {
  const other = game(t).dir;
  const empty = mkdtempSync(join(tmpdir(), 'cairvio lines-empty '));
  const temp = mkdtempSync(join(tmpdir(), 'cairvio lines-cwd '));
  t.after(() => { rmSync(empty, { recursive: true, force: true }); rmSync(temp, { recursive: true, force: true }); });
  const fromTemp = spawnSync(process.execPath, [SCRIPT, 'look', empty, '--json'], { cwd: temp, encoding: 'utf8' });
  const fromOther = spawnSync(process.execPath, [SCRIPT, 'look', empty, '--json'], { cwd: other, encoding: 'utf8' });
  assert.equal(fromTemp.status, 0, fromTemp.stderr);
  assert.equal(fromTemp.stdout.trim(), JSON.stringify(look(empty)));
  assert.equal(fromOther.status, 0, fromOther.stderr);
  assert.equal(fromOther.stdout.trim(), JSON.stringify(look(empty)));
});

test('a translation stays with its line, and says when the words changed or a value got lost', (t) => {
  const { dir, text, put, run, idOf } = game(t);
  run('give', 'nl');
  const fill = (words, to) => put('story/lines/nl.po', text('story/lines/nl.po').replace(`msgid ${JSON.stringify(words)}\nmsgstr ""`, `msgid ${JSON.stringify(words)}\nmsgstr ${JSON.stringify(to)}`));
  fill('Rich!', 'Rijk!'); fill('Rain.', 'Regen.'); fill('You have {coins} coins, "friend".', 'Je hebt {munten} munten.');
  assert.match(text('story/lines/nl.po'), /#\. Bram says this in “The bell”, The lighthouse\n#\. Just before it: Bram: Evening!\n#: story\/story\.ink\nmsgctxt "the_bell_\w{4}"\nmsgid "You have/);
  assert.deepEqual(look(dir).languages, [{ lang: 'nl', done: 2, todo: 7, again: 0, wrong: [idOf('You have {coins} coins, "friend".')], behind: false }]);
  assert.equal(run('look').status, 1);
  const rich = idOf('Rich!');
  put('story/story.ink', text('story/story.ink').replace('Rich!', 'Very rich!').replace(/^.*Poor!.*$/m, '- else: Broke!'));
  assert.equal(look(dir).languages[0].behind, true);
  put('story/storm.ink', '=== storm ===\r\n# scene: Storm\r\n-> END\r\n');
  run('give');
  assert.match(text('story/lines/nl.po'), new RegExp(`#, fuzzy\n#\\| msgid "Rich!"\nmsgctxt "${rich}"\nmsgid "Very rich!"\nmsgstr "Rijk!"`));
  assert.match(text('story/lines/nl.po'), /#~ msgctxt "storm_\w{4}"\n#~ msgid "Rain\."\n#~ msgstr "Regen\."/);
  assert.deepEqual([look(dir).languages[0].again, look(dir).languages[0].behind], [1, false]);
  // the line comes back, as with Undo: with its name, and its translation
  put('story/storm.ink', '=== storm ===\r\n# scene: Storm\r\nRain.\r\n-> END\r\n');
  run('give');
  assert.match(text('story/lines/nl.po'), /msgctxt "storm_\w{4}"\nmsgid "Rain\."\nmsgstr "Regen\."/);
  assert.doesNotMatch(text('story/lines/nl.po'), /#~/);
});

test('reads a .po file as other programs write it, and stops at a damaged one before it changes anything', (t) => {
  assert.deepEqual(readPo('# Ana\nmsgid ""\nmsgstr "Language: nl\\n"\n#. told\n#, fuzzy, c-format\n#| msgid "old"\nmsgctxt "a_1"\nmsgid ""\n"One "\n"\\"two\\""\nmsgstr "Een"\n\n#~| msgid "older"\n#~ msgctxt "b"\n#~ msgid "B"\n#~ msgstr "Bee"\n').map((e) => [e.ctx, e.id, e.str, e.flags, e.old]),
    [['', '', 'Language: nl\n', [], false], ['a_1', 'One "two"', 'Een', ['fuzzy', 'c-format'], false], ['b', 'B', 'Bee', [], true]]);
  const { put, text, run } = game(t);
  put('story/lines/nl.po', 'msgid "a\n');
  const r = run('give');
  assert.deepEqual([r.status, /nl\.po is damaged/.test(r.stderr), text('story/story.ink') === STORY], [1, true, true]);
  assert.match(run('give', '../nl').stderr, /is no language/);
});

test('knows which recordings are there, and which say older words', (t) => {
  const { dir, put, text, run, idOf } = game(t);
  assert.equal(run('voices').status, 0);
  const id = idOf('Evening!'), list = text('story/lines/voices/bram.csv');
  assert.match(list, /^\uFEFFFile,Scene,Place,Just before it,Line,Record,How Bram talks\r\n/);
  assert.ok(list.includes(`${id}.wav,The bell,The lighthouse,You ring the bell.,Evening!,yes,Short. Evening.\r\n`));
  assert.ok(list.includes('"You have {coins} coins, ""friend"".",yes,\r\n'));
  put(`voices/bram/${id}.ogg`, 'one'); put('voices/old_x.wav', 'two');
  const bram = () => { const { there, missing, again } = look(dir).voices[0]; return [there, missing, again]; };
  assert.deepEqual([bram(), look(dir).strange], [[1, 1, 0], ['voices/old_x.wav']]);
  run('voices');
  put('story/story.ink', text('story/story.ink').replace('Evening!', 'Good evening!'));
  assert.deepEqual(bram(), [0, 1, 1]);
  run('voices'); run('voices');
  assert.ok(text('story/lines/voices/bram.csv').includes('Good evening!,"again, the words changed"'), 'the old recording never counts as the new words');
  put(`voices/bram/${id}.ogg`, 'three');
  assert.deepEqual(bram(), [1, 1, 0]);
  assert.match(run('voices', '--in', '../elsewhere').stderr, /a folder of the game/);
});

test('makes the one table that the game reads, with the words of the story where nothing is finished', (t) => {
  const { dir, put, text, run, idOf } = game(t);
  put('project.godot', '');
  run('give', 'nl');
  put('story/lines/nl.po', text('story/lines/nl.po').replace('msgid "Rich!"\nmsgstr ""', 'msgid "Rich!"\nmsgstr "Rijk!"'));
  assert.equal(run('table', 'text/story.csv', '--from', 'en').status, 0);
  const rows = text('text/story.csv').split('\r\n');
  assert.equal(rows[0], 'keys,en,nl');
  assert.ok(rows.includes(`${idOf('Rich!')},Rich!,Rijk!`) && rows.includes(`${idOf('Pay')},Pay,Pay`) && rows.includes('name_bram,Bram,Bram'));
  assert.ok(existsSync(join(dir, 'story/lines/.gdignore')));
  put('story/story.ink', text('story/story.ink').replace('Rich!', 'Very rich!'));
  assert.deepEqual([look(dir).old, run('look').status], [true, 1]);
  assert.equal(run('give').status, 0);
  assert.deepEqual([look(dir).old, text('text/story.csv').includes('Very rich!,Very rich!')], [false, true]);
  rmSync(join(dir, 'project.godot'));
  run('give');
  assert.match(text('text/story.csv'), /^Key,English\(en\),Dutch\(nl\)\r\n/);
  put('game/project.godot', '');
  run('give');
  assert.match(text('text/story.csv'), /^keys,en,nl\r\n/);
  assert.match(run('table', '../out.csv', '--from', 'en').stderr, /in the folder of the game/);
  assert.match(run('table', 'a.csv', '--from', 'nl').stderr, /there is a translation into nl too/);
});
