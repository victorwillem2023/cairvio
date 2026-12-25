// `cairvio status` as the one answer to "where am I?": read from git, the plan and the records at that moment.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { recordRun } from '../payload/workflow/tools/lib/gatelog.mjs';
import { treeOf } from '../payload/workflow/tools/lib/shippass.mjs';
import { ago, checksLine, decidedLines, jobOf } from '../payload/workflow/tools/lib/whereami.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

test('the words: the job, how long ago, and what the checks said about these files', () => {
  assert.equal(jobOf('# Spec: Show five routes\n\ntext'), 'Show five routes');
  assert.equal(jobOf(''), '');
  const now = Date.parse('2026-12-25T12:00:00Z');
  assert.deepEqual(['2026-12-25T11:59:50Z', '2026-12-25T11:20:00Z', '2026-12-25T07:00:00Z', '2026-12-20T12:00:00Z'].map((at) => ago(at, now)), ['just now', '40 min ago', '5 h ago', '5 days ago']);
  const run = (o) => ({ at: '2026-12-25T11:50:00Z', branch: 'a', took: {}, stopped: null, advised: [], ...o });
  assert.equal(checksLine([], 'a', 't', now), 'not run yet for this work');
  assert.equal(checksLine([run({ branch: 'b' })], 'a', 't', now), 'not run yet for this work');
  assert.equal(checksLine([run({ stopped: 'types' }), run({ tree: 't' })], 'a', 't', now), 'passed 10 min ago, and no file changed since');
  assert.match(checksLine([run({ stopped: 'types', tree: 'x' })], 'a', 't', now), /^stopped at types 10 min ago, and files changed since/);
  assert.equal(checksLine([run({})], 'a', 't', now), 'passed 10 min ago', 'a run from before the mark says nothing about the files');
});

test('what was decided in this work stands first, and no line runs away', () => {
  const all = [{ about: 'x'.repeat(300), chose: 'y'.repeat(300), at: '2026-12-24T10:00:00Z', talk: 'z'.repeat(99), topic: 'b', saved: true }, { about: 'Colour', chose: 'Red', at: '2026-12-01T10:00:00Z', talk: 'A', topic: 'a', saved: false }];
  const lines = decidedLines(all, 'a');
  assert.equal(lines[0], '  Colour: Red (in this work, 2026-12-01, not saved yet)');
  assert.ok(lines[1].length < 280);
});

test('status in a session folder says the job, the files outside the plan, the checks and who works beside it', (t) => {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'where-'))), app = join(temp, 'app');
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  mkdirSync(app);
  const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  const put = (dir, file, text) => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), text); };
  const status = (dir) => { const r = spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), 'status'], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  git(app, 'init', '-q', '-b', 'main');
  put(app, 'cairvio.json', JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node --version', typecheck: 'node --version' } }));
  put(app, 'src/a.ts', '1\n'); put(app, 'src/b.ts', '1\n');
  git(app, 'add', '-A'); git(app, 'commit', '-qm', 'x');
  assert.doesNotMatch(status(app), /^(?:Job|Plan|Work|Checks|Decided) /m, 'nothing of its own on main');
  for (const topic of ['one', 'two']) git(app, 'worktree', 'add', '-q', '-b', topic, join(temp, topic));
  const one = join(temp, 'one');
  put(one, '.cairvio/specs/one.md', '# Show five routes\n\nOwner approval: pending\n- Open: which font\n\n## Files that change\n\n- `src/a.ts`\n');
  assert.match(status(one), /^Checks {4}not run yet for this work$/m);
  put(one, 'src/a.ts', '2\n'); put(one, 'src/b.ts', '2\n'); put(join(temp, 'two'), 'src/b.ts', '3\n');
  recordRun(join(app, '.git/cairvio-gate-runs.jsonl'), { at: new Date().toISOString(), branch: 'one', ship: false, took: { types: 1 }, stopped: 'types', advised: [], tree: treeOf(one) });
  writeFileSync(join(app, '.git/cairvio-decided.jsonl'), `half\n${JSON.stringify({ about: 'Colour', chose: 'Red', at: '2026-12-24T10:00:00Z', talk: 'Old talk', topic: 'gone', saved: true })}\n`);
  const said = status(one);
  assert.match(said, /^Job {7}Show five routes$/m, said);
  assert.match(said, /^Plan {6}waits for a yes\nOpen {6}which font$/m, said);
  assert.match(said, /^ {10}not in the plan: src\/b\.ts$/m, said);
  assert.match(said, /^Checks {4}stopped at types just now, and no file changed since$/m);
  assert.match(said, /^Beside {4}two works on the same: src\/b\.ts$/m);
  assert.match(said, /Colour: Red \(“Old talk”, 2026-12-24\)/);
  put(one, 'src/a.ts', '3\n');
  assert.match(status(one), /files changed since, so it says nothing about them/);
});
