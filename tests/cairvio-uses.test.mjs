// "What do you use today?": what Cairvio finds in a project, the questions at setup, and what each answer sets up.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';
import { readRemote, SERVICES, serviceAt } from '../src/services.mjs';
import { askUses, findUses, readAnswer } from '../src/uses.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');
function place(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio uses ')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const app = join(dir, 'app'), tools = join(dir, 'tools');
  mkdirSync(app); mkdirSync(tools);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, windowsHide: true });
  const program = name => { const f = join(tools, process.platform === 'win32' ? `${name}.cmd` : name); writeFileSync(f, ''); chmodSync(f, 0o755); };
  const remote = url => execFileSync('git', ['remote', 'add', 'origin', url], { cwd: app, windowsHide: true });
  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', app, ...args], { cwd: dir, env: { ...process.env, CAIRVIO_HOME: join(dir, 'home') }, encoding: 'utf8', windowsHide: true });
  return { dir, app, program, remote, cli, look: () => findUses(app, { env: { PATH: tools, PATHEXT: '.CMD' } }) };
}
const doc = app => JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));

test('a git address says which service a project uses', () => {
  for (const [url, host, repo, id] of [
    ['https://github.com/me/app.git', 'github.com', 'me/app', 'github'], ['git@github.com:me/app.git', 'github.com', 'me/app', 'github'],
    ['ssh://git@ssh.github.com:443/me/app.git', 'ssh.github.com', 'me/app', 'github'], ['https://token@gitlab.com/group/sub/app/', 'gitlab.com', 'group/sub/app', 'gitlab'],
    ['git@github.com:/me/app.git', 'github.com', 'me/app', 'github'], ['https://me:p@ss@github.com/me/app.git', 'github.com', 'me/app', 'github'],
    ['https://git.example.com/me/app', 'git.example.com', 'me/app', null], ['https://notgithub.com/me/app', 'notgithub.com', 'me/app', null],
  ]) { const r = readRemote(url); assert.deepEqual([r.host, r.repo, serviceAt(r.host)], [host, repo, id], url); }
  for (const wrong of ['me:pa@ss@github.com:me/app', 'https://me:12/ss@github.com/me/app']) assert.equal(readRemote(wrong), null, wrong);
  for (const folder of ['/srv/git/app.git', 'C:\\git\\app', 'C:/git/app', '../app', '']) assert.equal(readRemote(folder), null, folder);
});

test('every service file is complete', () => {
  for (const [id, s] of SERVICES) {
    assert.ok(s.name && s.hosts.length, id);
    if (s.checks) assert.ok(s.checks.path.startsWith(`${s.checks.folder}/`) && s.checks.content.length > 100, id);
  }
});

test('Antigravity is found by the command it installs', t => {
  const { look, program } = place(t);
  program('agy');
  assert.deepEqual(look().agents.suggested, ['antigravity']);
});

test('a project on no server is offered only what works there', t => {
  const { look, program, app } = place(t);
  program('codex');
  mkdirSync(join(app, '.claude'));
  const u = look();
  assert.equal(u.code.value, 'here');
  assert.deepEqual([u.cards.choices.map(c => c.value), u.checks.choices.map(c => c.value)], [['cairvio'], ['here']]);
  assert.deepEqual(u.agents.suggested, ['claude', 'codex']);
  mkdirSync(join(app, '.agents/skills'), { recursive: true });
  assert.deepEqual(look().agents.suggested, ['claude', 'codex'], 'skills for Codex are no sign of Antigravity');
});

test('GitHub is found with its checks, and GitLab is recognised without offering what does not work yet', t => {
  const one = place(t), two = place(t);
  one.remote('git@github.com:me/app.git');
  assert.equal(one.look().checks.suggested, 'here');
  mkdirSync(join(one.app, '.github/workflows'), { recursive: true });
  writeFileSync(join(one.app, '.github/workflows/ci.yml'), 'on: push\n');
  const u = one.look();
  assert.deepEqual([u.code.value, u.code.repo, u.cards.suggested, u.checks.suggested], ['github', 'me/app', 'cairvio', 'github']);
  two.remote('https://gitlab.com/me/app.git');
  const l = two.look();
  assert.deepEqual([l.code.name, l.cards.choices.length, l.checks.choices.length], ['GitLab', 1, 1]);
});

test('the questions take numbers, names or Enter, ask again after a wrong answer, and skip what has one answer', async t => {
  const { look, remote, program } = place(t);
  program('claude');
  const run = async typed => { const said = []; const got = await askUses(look(), async () => typed.shift(), l => said.push(l)); assert.equal(typed.length, 0); return [got, said.join('\n')]; };
  assert.deepEqual((await run(['']))[0], { cards: 'cairvio', agents: ['claude'], checks: 'here' });
  remote('https://github.com/me/app');
  const [got, said] = await run(['7', '2', '2, codex 1', 'GitHub']);
  assert.deepEqual(got, { cards: 'github', agents: ['codex', 'claude'], checks: 'github' });
  assert.match(said, /from 1 to 2/);
  assert.equal(readAnswer('1 2', look().cards, false), null);
});

test('init sets up what was answered, and assumes nothing without an answer', t => {
  const own = place(t), hub = place(t), none = place(t);
  for (const p of [own, hub, none]) p.remote('https://github.com/me/app.git');
  const ok = r => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
  assert.equal(JSON.parse(ok(own.cli('init', '--found', '--json'))).code.repo, 'me/app');
  assert.equal(existsSync(join(own.app, 'cairvio.json')), false, 'looking writes nothing');
  ok(own.cli('init', '--cards', 'cairvio', '--agents', 'codex', '--checks', 'github'));
  assert.deepEqual([doc(own.app).repo, doc(own.app).board, doc(own.app).agents], ['me/app', { use: 'cairvio' }, ['codex']]);
  assert.ok(existsSync(join(own.app, '.github/workflows/cairvio-gate.yml')));
  assert.match(ok(own.cli('board', '--where')), /on this computer/);
  assert.match(ok(own.cli('board', '--add', 'One', '--label', 'feature')), /#1/);
  assert.match(ok(hub.cli('init', '--cards', 'github')), /on GitHub \(me\/app\)/);
  assert.match(ok(hub.cli('board', '--where')), /on GitHub \(me\/app\)/);
  assert.equal(existsSync(join(hub.app, '.github')), false);
  ok(none.cli('init'));
  assert.deepEqual([doc(none.app).repo, doc(none.app).board], [undefined, undefined]);
  const unsure = none.cli('board', '--add', 'One', '--label', 'feature');
  assert.equal(unsure.status, 1);
  assert.match(unsure.stderr, /nobody chose yet where its cards live/);
  assert.match(none.cli('board', '--use', 'github').stderr, /in cairvio\.json first/);
  ok(none.cli('board', '--use', 'cairvio'));
  assert.match(ok(none.cli('board', '--add', 'One', '--label', 'feature')), /#1/);
  const ci = place(t);
  ci.remote('https://github.com/me/app.git');
  ok(ci.cli('init', '--yes', '--ci', '--agents', 'codex'));
  assert.ok(existsSync(join(ci.app, '.github/workflows/cairvio-gate.yml')), '--yes takes nothing back');
  const wrong = place(t);
  const r = wrong.cli('init', '--cards', 'github');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Choose from: cairvio/);
  assert.equal(existsSync(join(wrong.app, 'cairvio.json')), false);
});

test('a new project takes the suggestions, and an answer that cannot be used leaves no folder', t => {
  const { cli, dir } = place(t);
  const r = cli('new', join(dir, 'fresh'), '--yes');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(doc(join(dir, 'fresh')).board, { use: 'cairvio' });
  assert.equal(cli('new', join(dir, 'other'), '--cards', 'github').status, 1);
  assert.equal(existsSync(join(dir, 'other')), false);
});
