// One person or session at a time on a scene, model, picture or sound: git can't join two versions of one.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { oneAtATime, settle } from '../payload/workflow/tools/lib/held.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs');

function place(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-held-'))), root = join(dir, 'game');
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const { NODE_TEST_CONTEXT: _, CI: _ci, ...own } = process.env, env = { ...own, CAIRVIO_HOME: join(dir, 'home'), GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
  const put = (files, at = root) => { for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(at, f)), { recursive: true }); writeFileSync(join(at, f), text); } };
  const git = (args, cwd = root) => execFileSync('git', args, { cwd, env, encoding: 'utf8', windowsHide: true });
  const run = (args, cwd = root) => { const r = spawnSync(process.execPath, [bin, ...args], { cwd, env, encoding: 'utf8', windowsHide: true }); return { ...r, all: r.stdout + r.stderr }; };
  put({ 'project.godot': '[application]\n', 'main.tscn': '[gd_scene]\n', 'art/ball.png': 'one', 'player.gd': 'extends Node\n' });
  git(['init', '-q', '-b', 'main']); git(['config', 'user.name', 'Fixture']); git(['config', 'user.email', 'test@example.com']);
  assert.equal(run(['init']).status, 0);
  git(['add', '-A']); git(['commit', '-qm', 'init']);
  const work = (topic) => { git(['worktree', 'add', '-q', '-b', topic, join(dir, topic)]); return join(dir, topic); };
  return { dir, root, env, put, git, run, work };
}

test('the second session on one scene or picture is stopped, until the first is gone', t => {
  const { put, git, run, work } = place(t), one = work('jump'), two = work('swim');
  put({ 'main.tscn': '[gd_scene]\njump\n', 'player.gd': 'extends Node\n# jump\n' }, one);
  assert.match(run(['gate'], one).stdout, /^ok   held .*1 file that only this work changes/m);

  put({ 'main.tscn': '[gd_scene]\nswim\n', 'player.gd': 'extends Node\n# swim\n' }, two);
  const second = run(['gate'], two);
  assert.notEqual(second.status, 0);
  assert.match(second.all, /main\.tscn: session "jump" is changing it too, and had it first/);
  assert.doesNotMatch(second.all, /player\.gd: session/); // git joins two versions of code
  assert.match(run(['gate', '--fresh'], one).stdout, /^ok   held/m);
  assert.match(run(['held']).stdout, /main\.tscn: session "jump"/);

  // it put the scene back, and changes only its code: said while both can still settle it, and no stop
  git(['checkout', '-q', '--', 'main.tscn'], two);
  const code = run(['gate'], two);
  assert.equal(code.status, 0, code.all);
  assert.match(code.all, /advice: .*player\.gd.*session "jump"/);

  put({ 'main.tscn': '[gd_scene]\nswim\n' }, two);
  git(['worktree', 'remove', '--force', one]);
  assert.match(run(['gate'], two).stdout, /^ok   held/m);
});

test('cairvio held reports a scene changed in a running session even before gate has run', t => {
  const { put, git, run, work } = place(t), one = work('jump');
  put({ 'main.tscn': '[gd_scene]\njump\n', 'player.gd': 'extends Node\n# jump\n' }, one);
  git(['add', 'main.tscn', 'player.gd'], one);
  git(['commit', '-qm', 'change main scene'], one);
  const out = run(['held']).stdout;
  assert.match(out, /main\.tscn: session "jump"/);
  assert.doesNotMatch(out, /player\.gd/);
});

test('gate on main refuses editing a scene already held by a running session', t => {
  const { put, run, work, root } = place(t), one = work('jump');
  put({ 'main.tscn': '[gd_scene]\njump\n' }, one);
  assert.match(run(['gate'], one).stdout, /^ok   held/m);

  put({ 'main.tscn': '[gd_scene]\nmain edit\n' }, root);
  const onMain = run(['gate'], root);
  assert.notEqual(onMain.status, 0, onMain.all);
  assert.match(onMain.all, /main\.tscn: session "jump" is changing it too, and had it first/);
});

test('the first keeps it, a session that stopped changing it lets go, and one it is built on may share it', () => {
  const at = (topic, ...files) => ({ topic, changed: new Set(files) });
  assert.deepEqual(settle({ 'a.png': 'x' }, 'y', ['a.png'], [at('x', 'a.png'), at('y', 'a.png')]).taken, [{ file: 'a.png', topic: 'x' }]);
  assert.deepEqual(settle({ 'a.png': 'x' }, 'y', ['a.png'], [at('x'), at('y', 'a.png')]), { now: { 'a.png': 'y' }, taken: [] });
  assert.deepEqual(settle({ 'a.png': 'x' }, 'y', ['a.png'], [at('x', 'a.png'), at('y', 'a.png')], ['x']).taken, []);
});

test('the project says itself which files count', t => {
  const { root, put } = place(t);
  put({ '.gitattributes': '*.json lockable\n*.png -lockable\n*.dat binary\n' });
  assert.deepEqual(oneAtATime(root, ['a.json', 'my art/b.png', 'c.dat', 'd.gd', 'e.blend']), [{ file: 'a.json', shared: true }, { file: 'c.dat', shared: false }, { file: 'e.blend', shared: false }]);
});

/** A small server for Git's locks, in a program of its own: these tests wait for git, and it has to answer meanwhile. */
const SERVER = `import { createServer } from 'node:http';
let locks = [{ id: '1', path: 'main.tscn', locked_at: '2026-01-01T00:00:00Z', owner: { name: 'Noor' } }], next = 2;
const s = createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
  const say = (code, what) => { res.writeHead(code, { 'content-type': 'application/vnd.git-lfs+json' }); res.end(JSON.stringify(what)); }, sent = body ? JSON.parse(body) : {};
  const id = /locks\\/(\\w+)\\/unlock/.exec(req.url)?.[1];
  if (req.url.endsWith('/locks/verify')) return say(200, { ours: locks.filter((l) => l.owner.name === 'Me'), theirs: locks.filter((l) => l.owner.name !== 'Me') });
  if (id) { const lock = locks.find((l) => l.id === id); locks = locks.filter((l) => l !== lock); return say(200, { lock }); }
  if (req.method === 'POST') { const had = locks.find((l) => l.path === sent.path); if (had) return say(409, { lock: had, message: 'already locked' }); const lock = { id: String(next++), path: sent.path, locked_at: '2026-01-01T00:00:00Z', owner: { name: 'Me' } }; locks.push(lock); return say(201, { lock }); }
  const path = new URL(req.url, 'http://x').searchParams.get('path');
  say(200, { locks: locks.filter((l) => !path || l.path === path) });
}); });
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;

test('somebody on another computer has the scene locked', { skip: spawnSync('git', ['lfs', 'version']).status !== 0 && 'Git LFS is not on this computer' }, async t => {
  const { put, git, run, work } = place(t);
  const server = spawn(process.execPath, ['--input-type=module', '-e', SERVER], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  t.after(() => server.kill());
  const port = String(await new Promise((r) => { server.stdout.once('data', r); })).trim();
  assert.match(run(['held', '--share']).stdout, /lockable/);
  assert.match(run(['held', '--share']).stdout, /already/);
  git(['add', '-A']); git(['commit', '-qm', 'one at a time']);
  git(['remote', 'add', 'origin', `http://127.0.0.1:${port}/game.git`]); git(['config', 'lfs.url', `http://127.0.0.1:${port}/lfs`]); git(['config', 'lfs.locksverify', 'false']);
  const here = work('jump');

  put({ 'main.tscn': '[gd_scene]\njump\n' }, here);
  assert.match(run(['gate'], here).all, /main\.tscn: Noor has it locked/);
  assert.match(run(['held', '--take', 'main.tscn'], here).all, /lock/i);
  git(['checkout', '-q', '--', 'main.tscn'], here);

  put({ 'level.tscn': '[gd_scene]\n' }, here);
  assert.match(run(['gate'], here).all, /level\.tscn: nobody has it locked.*cairvio held --take "level\.tscn"/);
  const take = run(['held', '--take', 'level.tscn'], here);
  assert.equal(take.status, 0, take.all);
  assert.match(run(['gate'], here).stdout, /^ok   held/m);
  assert.match(run(['held'], here).stdout, /level\.tscn: you[\s\S]*main\.tscn: Noor/);
  assert.match(run(['held', '--take', 'player.gd'], here).all, /can't be locked/);

  // without the network it says so, and never calls it settled for everyone
  server.kill();
  assert.match(run(['gate', '--fresh'], here).stdout, /^ok   held .*Git's locks could not be read/m);
});
