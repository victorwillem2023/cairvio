// What was decided, shared with the team through the project itself (payload/workflow/tools/lib/decided.mjs).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { asFile, DECIDED, decidedStep, fromFile, SHARED, sharedIn, startSharing, toShare, withTeam } from '../payload/workflow/tools/lib/decided.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const cairvio = (dir, ...a) => spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), ...a], { cwd: dir, encoding: 'utf8' });
const lay = (dir, ...all) => writeFileSync(join(dir, '.git', DECIDED), all.map((d) => `${JSON.stringify({ talk: 'A talk', topic: '', saved: true, ...d })}\n`).join(''));
const place = (t) => { const temp = realpathSync(mkdtempSync(join(tmpdir(), 'decided-'))); t.after(() => rmSync(temp, { recursive: true, force: true })); return temp; };

test('a decision reads back as it was written, and no word of it can become a line of its own', () => {
  const d = { about: 'Which colour?\nBy: the boss', chose: 'Red\r\n# Other', was: 'Blue', at: '2026-12-24T10:00:00.000Z', by: 'Sam' };
  assert.deepEqual(fromFile(asFile(d)), { about: 'Which colour? By: the boss', chose: 'Red # Other', was: 'Blue', at: d.at, by: 'Sam' });
  assert.deepEqual(fromFile(asFile(d).replaceAll('\n', '\r\n')), fromFile(asFile(d)), 'Windows can change the line ends');
  for (const text of ['', '# What was decided\n\nText', '# A\n\nChosen: b\nOn: once']) assert.equal(fromFile(text), null);
});

test('about the same thing the newest counts, and it says what it was before', () => {
  const own = [{ about: 'Colour', chose: 'Red', at: 20 }, { about: 'Font', chose: 'Big', at: 10 }, { about: 'Size', chose: 'Small', at: 10, state: 'left' }];
  const team = [{ about: 'colour?', chose: 'Blue', at: 10 }, { about: 'Font', chose: 'Thin', at: 30, by: 'Sam' }, { about: 'Size', chose: 'Large', at: 5, by: 'Sam' }, { about: 'Map', chose: 'On top', at: 1, by: 'Sam' }];
  assert.deepEqual(withTeam(own, team).map((d) => [d.about, d.chose, d.was]), [['Font', 'Thin', 'Big'], ['Colour', 'Red', undefined], ['Size', 'Large', undefined], ['Map', 'On top', undefined]]);
});

test('two people share what they decided, git joins it by itself, and each hears the other', (t) => {
  const temp = place(t), hub = join(temp, 'hub.git'), [sam, kim] = ['sam', 'kim'].map((n) => join(temp, n));
  git(temp, 'init', '-q', '--bare', '-b', 'main', hub);
  git(temp, 'clone', '-q', hub, sam);
  const as = (dir, name) => { git(dir, 'config', 'user.name', name); git(dir, 'config', 'user.email', 't@t'); };
  as(sam, 'Sam');
  writeFileSync(join(sam, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node --version', typecheck: 'node --version' } }));
  lay(sam, { about: 'Which colour?', chose: 'Red', at: '2026-12-24T10:00:00Z' }, { about: 'Unsaved', chose: 'Yes', at: '2026-12-24T10:00:00Z', saved: false });
  assert.equal(decidedStep(sam), false, 'nothing is shared before somebody asks for it');
  assert.notEqual(cairvio(sam, 'decided', '--write').status, 0);
  assert.match(cairvio(sam, 'decided').stdout, /Which colour\?: Red \[2026-12-24, on this computer\][\s\S]+Only this computer knows/);
  const on = cairvio(sam, 'decided', '--share');
  assert.equal(on.status, 0, on.stderr);
  assert.match(on.stdout, /Everyone who can read the project can read them[\s\S]+1 decision from before is only on this computer/);
  assert.match(cairvio(sam, 'decided', '--write', '--all').stdout, /docs\/decided\/2026-12-24-which-colour-[0-9a-f]{8}\.md/);
  assert.match(cairvio(sam, 'decided', '--write', '--all').stdout, /has them all already/, 'nothing is written twice');
  git(sam, 'add', '-A'); git(sam, 'commit', '-qm', 'x'); git(sam, 'push', '-q', 'origin', 'main');
  git(temp, 'clone', '-q', hub, kim); as(kim, 'Kim');
  assert.match(cairvio(kim, 'status').stdout, /Decided by the owner or the team[\s\S]+Which colour\?: Red \(Sam, 2026-12-24\)/);

  // both go on at the same time: Kim about the same thing, in a session of its own
  const work = join(temp, 'kim-look');
  git(kim, 'worktree', 'add', '-q', '-b', 'look', work);
  lay(kim, { about: 'Which colour?', chose: 'Green', at: '2026-12-25T10:00:00Z', topic: 'look', saved: false }, { about: 'Other work', chose: 'Yes', at: '2026-12-25T10:00:00Z', topic: 'other', saved: false });
  const [name, step] = decidedStep(work);
  assert.equal(name, 'decided');
  assert.match(step().out, /"Which colour\?"\.\nRun: cairvio decided --write/);
  assert.equal(cairvio(work, 'decided', '--write').status, 0);
  assert.equal(step().ok, true);
  assert.deepEqual(toShare(work), []);
  git(work, 'add', '-A'); git(work, 'commit', '-qm', 'x'); git(kim, 'merge', '-q', 'look');
  lay(sam, { about: 'Which font?', chose: 'Big', at: '2026-12-25T09:00:00Z' });
  cairvio(sam, 'decided', '--write', '--all');
  git(sam, 'add', '-A'); git(sam, 'commit', '-qm', 'x'); git(sam, 'push', '-q', 'origin', 'main');
  git(kim, 'pull', '-q', '--no-rebase', '--no-edit'); git(kim, 'push', '-q', 'origin', 'main'); git(sam, 'pull', '-q', '--no-rebase');
  assert.deepEqual(sharedIn(sam).map((d) => `${d.about} ${d.chose} ${d.by}`).sort(), ['Which colour? Green Kim', 'Which font? Big Sam']);
  assert.equal(readdirSync(join(sam, SHARED)).length, 4, 'the old answer stays, beside the page that says what this is');
});

test('starting twice keeps the page as the team wrote it, and a damaged file is passed over', (t) => {
  const dir = place(t);
  startSharing(dir);
  writeFileSync(join(dir, SHARED, 'README.md'), 'ours');
  writeFileSync(join(dir, SHARED, '2026-01-01-x.md'), 'half');
  mkdirSync(join(dir, SHARED, '2026-01-02-y.md'));
  startSharing(dir);
  assert.equal(readFileSync(join(dir, SHARED, 'README.md'), 'utf8'), 'ours');
  assert.deepEqual(sharedIn(dir, join(dir, 'gone')), []);
  assert.ok(existsSync(join(dir, SHARED)));
});
