// A release line beside the main line (src/line.mjs).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { linesOf, lineSaid } from '../src/line.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const cairvio = (dir, ...a) => spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), ...a], { cwd: dir, encoding: 'utf8' });
const ok = r => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const save = (dir, file, text, message) => { writeFileSync(join(dir, file), text); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', message); return git(dir, 'rev-parse', 'HEAD'); };

/** A game with an online copy, version 1.0 and work after it. */
function game(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'line-')));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const hub = join(temp, 'hub.git'), top = join(temp, 'game');
  git(temp, 'init', '-q', '--bare', '-b', 'main', hub);
  git(temp, 'clone', '-q', hub, top);
  git(top, 'config', 'user.name', 'Sam'); git(top, 'config', 'user.email', 't@t');
  mkdirSync(join(top, 'src'));
  writeFileSync(join(top, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node --version', typecheck: 'node --version' } }, null, 2) + '\n');
  save(top, 'src/jump.txt', 'low\n', 'A jump');
  git(top, 'tag', 'v1.0');
  save(top, 'src/next.txt', 'new\n', 'Something for the next version');
  git(top, 'push', '-q', 'origin', 'main');
  return { temp, hub, top, line: join(temp, 'game-release-1.0') };
}

test('a line has a folder of its own from the version that is out, and work there lands on the line', t => {
  const { top, line, hub } = game(t);
  assert.match(ok(cairvio(top, 'line')), /No release line beside main/);
  ok(cairvio(top, 'line', '--new', '1.0', '--from', 'v1.0'));
  assert.equal(existsSync(join(line, 'src/next.txt')), false, 'nothing of the next version is in it');
  assert.equal(JSON.parse(readFileSync(join(line, 'cairvio.json'), 'utf8')).git.main, 'release-1.0');
  assert.deepEqual([git(line, 'remote', 'get-url', 'origin'), git(line, 'status', '--porcelain'), git(top, 'status', '--porcelain'), git(line, 'config', 'user.name')], [hub, '', '', 'Sam']);
  assert.equal(git(top, 'branch', '--list'), '* main', 'the project itself keeps one line');
  assert.equal(git(hub, 'branch', '--list', 'release-*'), '', 'nothing goes online by itself');
  // the cards are those of the project
  const cards = dir => JSON.parse(ok(cairvio(dir, 'code', '--json'))).cards;
  assert.deepEqual(cards(line), cards(top));
  // a session starts and ends on the line
  ok(cairvio(line, 'work', 'fix-jump'));
  const session = git(line, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).at(-1).slice(9);
  save(session, 'src/jump.txt', 'high\n', 'A higher jump');
  assert.match(ok(cairvio(session, 'ship', '--check')), /release-1\.0 -> fix-jump/);
  for (const [bad, why] of [[['--new', '1.0'], /already|isn’t|itself/], [['--new', '../x'], /named after its version/], [['--new', '1.0..2'], /named after its version/], [['--open', '9'], /no line release-9 online/], [['--new', '2.0', '--from', 'nothing'], /no commit/], [['--nothing'], /Usage/]]) { const r = cairvio(top, 'line', ...bad); assert.notEqual(r.status, 0, bad.join(' ')); assert.match(r.stderr, why); }
  assert.match(cairvio(line, 'line', '--new', '1.0.1').stderr, /is a release line itself/);
});

test('main says which repairs of the line it still misses, until they are brought over or made there too', t => {
  const { top, line } = game(t);
  ok(cairvio(top, 'line', '--new', '1.0', '--from', 'v1.0'));
  assert.deepEqual(linesOf(top).others.map(o => [o.name, o.lacks]), [['release-1.0', []]], 'opening it is no repair');
  assert.equal(lineSaid(top), null);
  const fix = save(line, 'src/jump.txt', 'high\n', 'A higher jump'), twin = save(line, 'src/twin.txt', 'x\n', 'Made on both');
  assert.match(lineSaid(top), /^2 repairs of release-1\.0 not on main yet/);
  assert.match(ok(cairvio(top, 'line')), new RegExp(`${fix.slice(0, 10)}  A higher jump`));
  assert.match(ok(cairvio(top, 'status')), /2 repairs of release-1\.0 not on main yet/);
  save(top, 'src/twin.txt', 'x\n', 'The same by hand');
  assert.deepEqual(linesOf(top).others[0].lacks.map(c => c.title), ['A higher jump'], 'the same change counts once');
  assert.match(cairvio(top, 'line', '--bring', fix).stderr, /in a session folder/);
  ok(cairvio(top, 'work', 'bring-over'));
  const session = git(top, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).at(-1).slice(9);
  assert.match(cairvio(session, 'line', '--bring', twin).stderr, /not one that is missing/);
  assert.match(cairvio(session, 'line', '--bring', '--force').stderr, /Usage/);
  assert.match(ok(cairvio(session, 'line', '--bring', fix.slice(0, 10))), /Brought over from release-1\.0: A higher jump/);
  git(top, 'merge', '-q', '--ff-only', 'bring-over');
  assert.equal(readFileSync(join(top, 'src/jump.txt'), 'utf8').replace(/\r\n/g, '\n'), 'high\n');
  assert.deepEqual([linesOf(top).others[0].lacks, lineSaid(top)], [[], null]);
  assert.equal(JSON.parse(readFileSync(join(top, 'cairvio.json'), 'utf8')).git, undefined, 'main stays main');
  // and on the line itself, what main has is told as something to choose from, without what came from here
  const l = linesOf(line);
  assert.deepEqual([l.line, l.others.map(o => [o.name, o.lacks.map(c => c.title)])], [true, [['main', ['Something for the next version']]]]);
});

test('a repair that doesn’t fit says in which files, and leaves the choice', t => {
  const { top, line } = game(t);
  ok(cairvio(top, 'line', '--new', '1.0', '--from', 'v1.0'));
  save(top, 'src/jump.txt', 'far\n', 'A jump that is far');
  const fix = save(line, 'src/jump.txt', 'high\n', 'A higher jump');
  ok(cairvio(top, 'work', 'bring-over'));
  const session = git(top, 'worktree', 'list', '--porcelain').split('\n').filter(l => l.startsWith('worktree ')).at(-1).slice(9);
  assert.match(cairvio(session, 'line', '--bring', fix).stderr, /doesn’t fit here as it is: src\/jump\.txt changed on both/);
  writeFileSync(join(session, 'src/jump.txt'), 'high and far\n');
  git(session, 'add', '-A'); execFileSync('git', ['cherry-pick', '--continue'], { cwd: session, stdio: 'ignore', env: { ...process.env, GIT_EDITOR: 'true' } });
  git(top, 'merge', '-q', '--ff-only', 'bring-over');
  assert.deepEqual(linesOf(top).others[0].lacks, []);
});

test('a teammate opens a line that is online', t => {
  const { temp, hub, top, line } = game(t);
  ok(cairvio(top, 'line', '--new', '1.0', '--from', 'v1.0'));
  save(line, 'src/jump.txt', 'high\n', 'A higher jump');
  git(line, 'push', '-q', '-u', 'origin', 'release-1.0');
  const kim = join(temp, 'kim');
  git(temp, 'clone', '-q', hub, kim); git(kim, 'config', 'user.name', 'Kim'); git(kim, 'config', 'user.email', 'k@k');
  assert.deepEqual(linesOf(kim).others.map(o => [o.name, o.folder, o.lacks.map(c => c.title)]), [['release-1.0', null, ['A higher jump']]]);
  assert.match(cairvio(kim, 'line', '--new', '1.0').stderr, /already\. Open it/);
  ok(cairvio(kim, 'line', '--open', '1.0'));
  const at = join(temp, 'kim-release-1.0');
  assert.deepEqual([readFileSync(join(at, 'src/jump.txt'), 'utf8').replace(/\r\n/g, '\n'), git(at, 'branch', '--show-current'), git(at, 'rev-parse', '--abbrev-ref', '@{u}'), git(at, 'status', '--porcelain')], ['high\n', 'release-1.0', 'origin/release-1.0', '']);
});

test('a new release line in a pull-request project with a push guard can be published once, then refuses direct pushes', t => {
  const { top, line } = game(t);
  const cfg = JSON.parse(readFileSync(join(top, 'cairvio.json'), 'utf8'));
  writeFileSync(join(top, 'cairvio.json'), `${JSON.stringify({ ...cfg, profile: 'team', session: { flow: 'pr' } }, null, 2)}\n`);
  git(top, 'add', 'cairvio.json'); git(top, 'commit', '-qm', 'pr flow'); git(top, 'push', '-q', 'origin', 'main');
  ok(cairvio(top, 'protect', '--local'));
  ok(cairvio(top, 'line', '--new', '1.0', '--from', 'HEAD'));
  const first = spawnSync('git', ['push', '-u', 'origin', 'release-1.0'], { cwd: line, encoding: 'utf8', windowsHide: true });
  assert.equal(first.status, 0, first.stdout + first.stderr);
  save(line, 'src/jump.txt', 'higher\n', 'Direct edit');
  const second = spawnSync('git', ['push', 'origin', 'release-1.0'], { cwd: line, encoding: 'utf8', windowsHide: true });
  assert.notEqual(second.status, 0);
  assert.match(second.stdout + second.stderr, /works with pull requests/);
});

test('a release line on a local-only project has no origin pointing at the main project folder', t => {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'line-local-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const top = join(temp, 'game'), line = join(temp, 'game-release-1.0');
  mkdirSync(join(top, 'src'), { recursive: true });
  git(top, 'init', '-q', '-b', 'main');
  git(top, 'config', 'user.name', 'Sam'); git(top, 'config', 'user.email', 't@t');
  writeFileSync(join(top, 'cairvio.json'), `${JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node --version', typecheck: 'node --version' } }, null, 2)}\n`);
  save(top, 'src/jump.txt', 'low\n', 'v1.0');
  ok(cairvio(top, 'line', '--new', '1.0'));
  assert.equal(JSON.parse(ok(cairvio(line, 'code', '--json'))).code.value, 'here');
  assert.equal(git(line, 'remote'), '');
});
