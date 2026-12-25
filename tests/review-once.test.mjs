// An approval belongs to the change: the same files are never read twice, and anything else still is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { reviewContext } from '../payload/workflow/tools/lib/reviewcontext.mjs';
import { launchReview, reviewInput } from '../payload/workflow/tools/lib/reviewer.mjs';
import { nextStep, recordVerdict, requireReview, saveReview } from '../payload/workflow/tools/lib/reviewstate.mjs';
import { lookBefore, MOST_LOOKS, stands, unlooked } from '../payload/workflow/tools/lib/reviewstands.mjs';
import { recordShipPass, treeOf } from '../payload/workflow/tools/lib/shippass.mjs';
import { byHand, mergedTree } from '../payload/workflow/tools/lib/mergedtree.mjs';
import { cantReview, refusalIn } from '../payload/workflow/tools/lib/reviewers-known.mjs';

const clean = { requirements: 'plan matched', architecture: 'one home', maintainability: 'local', edgeCases: 'empty input', tests: 'covers zero', uncertainty: 'offline', findings: [] };
const blocked = { ...clean, findings: [{ action: 'block', kind: 'rule-copied', location: 'score.ts:8', evidence: 'two rounding rules' }] };
const LINES = Array.from({ length: 30 }, (_, i) => `export const l${i} = ${i};`);

/** A session on a branch with one change that was approved. */
function approved(t) {
  const root = mkdtempSync(join(tmpdir(), 'kit-once-')), dir = join(root, 'app');
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  mkdirSync(dir);
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe', encoding: 'utf8' }).trim();
  const write = (file, text) => { mkdirSync(join(dir, file, '..'), { recursive: true }); writeFileSync(join(dir, file), text); };
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
  write('.gitignore', 'workflow/specs/\n'); write('score.ts', LINES.join('\n') + '\n'); write('other.ts', 'export const o = 1;\n');
  git('add', '.'); git('commit', '-qm', 'start'); git('checkout', '-qb', 'score');
  write('score.ts', ['export const top = 1;', ...LINES].join('\n') + '\n'); git('add', '.');
  const step = (state) => nextStep(reviewContext(dir), state);
  /** Main moves on, and the session comes on top of it. */
  const mainMoves = (file, text) => {
    git('stash', '-q'); git('checkout', '-q', 'main'); write(file, text); git('add', '.'); git('commit', '-qm', 'main'); git('checkout', '-q', 'score');
    git('rebase', '-q', 'main'); git('stash', 'pop', '-q'); git('add', '.');
  };
  return { dir, git, write, step, mainMoves, state: recordVerdict(reviewContext(dir), { history: [], repairs: 0 }, clean, 1) };
}

test('a commit, other settings and a second commit ask for no new look', (t) => {
  const { dir, git, write, step, state } = approved(t);
  assert.equal(step(state), 'ready');
  git('commit', '-qm', 'score');
  assert.equal(step(state), 'ready');
  recordShipPass(dir); saveReview(dir, state);
  assert.doesNotThrow(() => requireReview(dir));
  // other settings for who reviews make another key, and the change is the same
  const ctx = { ...reviewContext(dir), key: 'other' };
  assert.equal(nextStep(ctx, state), 'ready');
  write('score.ts', LINES.join('\n') + '\n'); git('commit', '-qam', 'gone');
  assert.notEqual(step(state), 'ready');
});

test('main that moved on asks for no new look, unless the change itself is another one', (t) => {
  const { git, write, step, mainMoves, state } = approved(t);
  mainMoves('other.ts', 'export const o = 2;\n');
  assert.equal(step(state), 'ready');
  // main touched the same file somewhere else
  mainMoves('score.ts', [...LINES, 'export const end = 1;'].join('\n') + '\n');
  assert.equal(step(state), 'ready');
  write('other.ts', 'export const o = 3;\n'); git('add', '.');
  assert.equal(step(state), 'review');
});

test('a clash with main that was settled by hand is looked at', (t) => {
  const { dir, git, write, step, state } = approved(t);
  git('commit', '-qm', 'score'); git('checkout', '-q', 'main');
  write('score.ts', ['export const top = 9;', ...LINES].join('\n') + '\n'); git('commit', '-qam', 'main'); git('checkout', '-q', 'score');
  assert.throws(() => git('rebase', '-q', 'main'));
  write('score.ts', ['export const top = 10;', ...LINES].join('\n') + '\n'); git('add', '.');
  execFileSync('git', ['-c', 'core.editor=true', 'rebase', '--continue'], { cwd: dir, stdio: 'pipe' });
  assert.equal(step(state), 'review');
});

test('a clash where git keeps one side whole is looked at too', (t) => {
  const { dir, git, write, step, state } = approved(t);
  git('commit', '-qm', 'score'); git('checkout', '-q', 'main'); git('rm', '-q', 'score.ts'); git('commit', '-qm', 'main'); git('checkout', '-q', 'score');
  assert.throws(() => git('rebase', '-q', 'main'));
  write('score.ts', ['export const top = 1;', ...LINES].join('\n') + '\n'); git('add', '.');
  execFileSync('git', ['-c', 'core.editor=true', 'rebase', '--continue'], { cwd: dir, stdio: 'pipe' });
  assert.equal(step(state), 'review');
});

test('a git from before 2.38 puts two changes together just the same, and never settles a clash', (t) => {
  const { dir, git, write } = approved(t);
  const score = (first, last) => `${[first, ...LINES, last].filter(Boolean).join('\n')}\n`;
  write('score.ts', score('', '')); write('long name é.txt', 'a\r\nb\r\nc\r\nd\r\n'); write('own.lock', `${LINES.join('\n')}\n`); write('.gitattributes', '*.lock merge=binary\n'); git('add', '.'); git('commit', '-qm', 'from');
  const from = git('rev-parse', 'HEAD');
  const side = (name, files) => {
    git('checkout', '-q', '-B', name, from);
    for (const [file, text] of Object.entries(files)) if (text === null) git('rm', '-q', file); else write(file, text);
    git('add', '-A'); git('commit', '-qm', name);
    return git('rev-parse', 'HEAD');
  };
  const both = (mine, other) => { const a = side('mine', mine), b = side('theirs', other), status = git('status', '--porcelain'); const trees = [byHand(dir, from, a, b), mergedTree(dir, from, a, b)]; assert.equal(git('status', '--porcelain'), status); return trees; };
  for (const [mine, other] of [
    [{ 'score.ts': score('top', '') }, { 'score.ts': score('', 'end') }], [{ 'long name é.txt': 'A\r\nb\r\nc\r\nd\r\n' }, { 'long name é.txt': 'a\r\nb\r\nc\r\nD\r\n' }],
    [{ 'new.ts': 'x\n' }, { 'other.ts': null }], [{ 'other.ts': 'same\n' }, { 'other.ts': 'same\n' }],
  ]) {
    const [older, newer] = both(mine, other);
    assert.match(older ?? '', /^[0-9a-f]{40}/);
    // on this computer git itself can be that old one, and then both are the same way
    assert.equal(older, newer);
  }
  for (const [mine, other] of [
    [{ 'other.ts': 'mine\n' }, { 'other.ts': 'theirs\n' }], [{ 'other.ts': 'mine\n' }, { 'other.ts': null }], [{ 'new.ts': 'mine\n' }, { 'new.ts': 'theirs\n' }],
    [{ 'own.lock': score('top', '') }, { 'own.lock': score('', 'end') }],
  ]) assert.deepEqual(both(mine, other), [null, null]);
});

test('a page counts as written by itself only where a script writes it', (t) => {
  const { git, write, step, state } = approved(t);
  write('docs/README.md', 'Install it\n'); git('add', '.');
  assert.equal(step(state), 'review');
  // a script of their own called "map" writes something else
  write('package.json', '{"scripts":{"map":"node map.mjs"}}'); git('add', '.');
  const theirs = recordVerdict(reviewContext(git('rev-parse', '--show-toplevel')), state, clean, 1);
  write('docs/README.md', 'Install it from here\n'); git('add', '.');
  assert.equal(step(theirs), 'review');
  write('package.json', '{"scripts":{"map":"node workflow/tools/map.mjs"}}'); git('add', '.');
  const next = recordVerdict(reviewContext(git('rev-parse', '--show-toplevel')), state, clean, 1);
  write('docs/README.md', 'Install it now\n'); git('add', '.');
  assert.equal(step(next), 'ready');
});

test('files that git cleaned up since only cost a look', (t) => {
  const { git, write, step, state } = approved(t);
  write('score.ts', LINES.join('\n') + '\nexport const z = 1;\n'); git('add', '.');
  git('prune', '--expire=now');
  assert.equal(step(state), 'review');
});

test('one changed line, another plan or another approved choice is looked at again', (t) => {
  const { dir, git, write, step, state } = approved(t);
  const ctx = reviewContext(dir);
  assert.equal(nextStep({ ...ctx, key: 'x', scope: 'other plan', stands: undefined }, state), 'review');
  // the same plan with another choice the owner approved, or one that needs a security look now
  const with_ = (more) => nextStep({ ...ctx, key: 'x', stands: (look) => stands(dir, { ...ctx, ...more }, look) }, state);
  assert.equal(with_({}), 'ready');
  assert.equal(with_({ decisionRefs: [{ ref: 'D1', cardNumber: 1, decisionId: 'd', statement: 'Scores are never rounded' }] }), 'review');
  assert.equal(with_({ security: true }), 'review');
  write('workflow/specs/score.md', 'Also in red.\n');
  assert.equal(step(state), 'review');
  rmSync(join(dir, 'workflow/specs/score.md'));
  assert.equal(step(state), 'ready');
  write('score.ts', ['export const top = 2;', ...LINES].join('\n') + '\n'); git('add', '.');
  assert.equal(step(state), 'review');
});

test('a look that found something never counts as an approval, also not after a commit', (t) => {
  const { dir, git, step } = approved(t);
  const state = recordVerdict(reviewContext(dir), { history: [], repairs: 0 }, blocked, 1);
  git('commit', '-qm', 'score');
  assert.notEqual(step(state), 'ready');
});

test('after the most looks the owner sees what nobody looked at, and it never passes by itself', (t) => {
  const { dir, git, write, step, state: first } = approved(t);
  let state = first;
  for (let i = 1; i < MOST_LOOKS; i++) {
    write('added.ts', `export const n = ${i};\n`); git('add', '.');
    assert.equal(step(state), 'review');
    state = recordVerdict(reviewContext(dir), state, clean, 1);
  }
  assert.equal(step(state), 'ready');
  write('added.ts', 'export const n = 99;\n'); git('add', '.');
  assert.equal(step(state), 'owner');
  assert.match(unlooked(dir, reviewContext(dir), state.history).evidence, /not reviewed: added\.ts/);
  recordShipPass(dir); saveReview(dir, state);
  assert.throws(() => requireReview(dir), /looked at 5 times.*added\.ts.*owner decides/);
  // their answer in the plan starts a fresh look
  write('workflow/specs/score.md', 'Look at it once more.\n');
  assert.equal(step(state), 'review');
});

test('the first look is told to be complete, and the next one gets only what was added on today’s main', (t) => {
  const { dir, git, write, mainMoves, state } = approved(t);
  assert.match(reviewInput(dir, reviewContext(dir), undefined), /name everything you find now/);
  mainMoves('other.ts', 'export const fromMain = 2;\n');
  write('added.ts', 'export const n = 1;\n'); git('add', '.');
  const ctx = reviewContext(dir), before = lookBefore(dir, ctx, state.history[0]);
  const added = git('diff', '--name-only', before.tree, ctx.tree);
  assert.equal(added, 'added.ts');
  assert.match(reviewInput(dir, ctx, before), /approved before\. Look only at what was added since/);
});

test('after another plan, other choices or a security question the reviewer checks the whole change', (t) => {
  const { dir, git, write, state } = approved(t), before = state.history[0];
  write('added.ts', 'export const n = 1;\n'); git('add', '.');
  const ctx = reviewContext(dir), only = /Look only at what was added since/, whole = /check the whole change against them as they are now/;
  assert.match(reviewInput(dir, ctx, before), only);
  for (const more of [{ scope: 'other plan' }, { security: true }, { decisionRefs: [{ ref: 'D1', cardNumber: 1, decisionId: 'd', statement: 'Scores are never rounded' }] }]) {
    const input = reviewInput(dir, { ...ctx, ...more }, before);
    assert.match(input, whole); assert.doesNotMatch(input, only);
    assert.match(input, new RegExp(`Patch from ${ctx.base}`));
  }
});

test('an answer that can’t be used is asked for once more, and only once', { skip: process.platform === 'win32' }, (t) => {
  const { dir } = approved(t), bin = join(dir, '../bin'), was = process.env.PATH, count = join(dir, '../count');
  mkdirSync(bin); mkdirSync(join(dir, 'workflow/config'), { recursive: true });
  writeFileSync(join(dir, 'workflow/config/models.json'), JSON.stringify({ models: { opus: { model: 'claude-opus-5-6', agent: 'claude', effort: 'medium' } }, assignments: { build: 'opus', review: 'opus' } }));
  const answer = (v) => JSON.stringify({ result: JSON.stringify(v), total_cost_usd: 1 });
  const says = (one, two) => { rmSync(count, { force: true }); writeFileSync(join(bin, 'claude'), `#!/bin/sh\ncat > /dev/null\necho x >> '${count}'\nif [ $(wc -l < '${count}') = 1 ]; then cat <<'E'\n${one}\nE\nelse cat <<'E'\n${two}\nE\nfi\n`, { mode: 0o755 }); };
  const asked = () => execFileSync('wc', ['-l', count], { encoding: 'utf8' }).trim().split(' ')[0];
  process.env.PATH = bin + delimiter + was; t.after(() => { process.env.PATH = was; });
  const ctx = { base: 'HEAD', tree: treeOf(dir), plans: [], security: false };
  says(answer({ ...clean, tests: '' }), answer(clean));
  const verdict = launchReview(dir, ctx, undefined, 'opus');
  assert.deepEqual([verdict.askedTwice, verdict.cost, asked()], [true, 2, '2']);
  says('nothing', 'nothing');
  assert.throws(() => launchReview(dir, ctx, undefined, 'opus'), /gave no usable answer.*still counts|no other agent/s);
  assert.equal(asked(), '2');
  // a plan that ended gives the same answer the second time
  says(JSON.stringify({ is_error: true, result: 'Your subscription has ended' }), answer(clean));
  assert.throws(() => launchReview(dir, ctx, undefined, 'opus'), /plan ended/);
  assert.equal(asked(), '1');
});

test('knows a refusal from another mistake, and what isn’t installed', () => {
  assert.match(refusalIn('You have hit your limit').why, /used up/);
  assert.match(refusalIn('Error: subscription required').why, /ended/);
  assert.equal(refusalIn('TypeError: x is not a function'), null);
  assert.equal(refusalIn('Add authentication to the api\nstream disconnected', 'Plan:\nAdd authentication to the api\n'), null);
  assert.match(cantReview('codex', 'surely-no-such-program'), /installed/);
});
