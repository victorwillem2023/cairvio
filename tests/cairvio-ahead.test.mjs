import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { clearOld, envFiles, shares } from '../payload/workflow/tools/lib/ahead.mjs';
import { alive } from '../payload/workflow/tools/lib/turntree.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (what, ms = 20_000) => { for (const end = Date.now() + ms; !what(); await sleep(50)) if (Date.now() > end) throw Error('it took too long'); };

/** A project with a session folder whose work isn't committed yet. Its test writes a line each time it runs, and goes on for as long as `hold` is there. */
function session(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-ahead-test-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  // the copies of the files are made in here too, so a test sees whether one was left
  const temp = join(dir, 'temp'), log = join(dir, 'ran.txt'), hold = join(dir, 'hold'), home = join(dir, 'home');
  mkdirSync(temp); mkdirSync(home);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'), CAIRVIO_HOME: home, TMPDIR: temp, TEMP: temp, TMP: temp };
  for (const k of Object.keys(env)) if ((k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') || k.startsWith('CAIRVIO_TURN') || k === 'NODE_TEST_CONTEXT' || k === 'CI') delete env[k];
  writeFileSync(join(dir, 'gitconfig'), '[user]\n\tname = Fixture\n\temail = test@example.com\n[core]\n\tautocrlf = false\n');
  const main = join(dir, 'app'), work = join(dir, 'app-idea');
  mkdirSync(join(main, 'src'), { recursive: true }); mkdirSync(join(main, 'tests')); mkdirSync(join(main, 'node_modules/thing'), { recursive: true });
  writeFileSync(join(main, 'node_modules/thing/index.js'), 'kept');
  const git = (at, ...args) => execFileSync('git', args, { cwd: at, env, encoding: 'utf8', windowsHide: true }).trim();
  writeFileSync(join(main, 'check.mjs'), `import { appendFileSync, existsSync } from 'node:fs';
import 'thing';
appendFileSync(${JSON.stringify(log)}, process.cwd() + '\\n');
if (existsSync('broken')) process.exit(1);
while (existsSync(${JSON.stringify(hold)})) await new Promise((ok) => setTimeout(ok, 50));
`);
  writeFileSync(join(main, 'node_modules/thing/package.json'), '{"name":"thing","main":"index.js"}');
  writeFileSync(join(main, 'node_modules/thing/index.js'), 'module.exports = 1;');
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node check.mjs', typecheck: 'node --version' } }, null, 2) + '\n');
  writeFileSync(join(main, '.gitignore'), 'node_modules\n.env\n.cairvio/specs/\n');
  writeFileSync(join(main, 'src/index.ts'), 'export const ok = 1;\n');
  git(main, 'init', '-q', '-b', 'main'); git(main, 'add', '-A'); git(main, 'commit', '-qm', 'first');
  git(main, 'worktree', 'add', '-q', '-b', 'idea', work);
  symlinkSync(join(main, 'node_modules'), join(work, 'node_modules'), 'junction');
  writeFileSync(join(work, '.env'), 'PORT=8801\n');
  appendFileSync(join(work, 'src/index.ts'), 'export const more = 2;\n');
  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', work, ...args], { cwd: work, env, encoding: 'utf8', windowsHide: true });
  const start = (...args) => {
    const p = spawn(process.execPath, [bin, '--project', work, ...args], { cwd: work, env, windowsHide: true });
    t.after(() => p.kill('SIGKILL'));
    let said = '';
    p.stdout.on('data', (b) => { said += b; }); p.stderr.on('data', (b) => { said += b; });
    return { p, over: new Promise((ok) => p.on('close', (code) => ok({ code, said }))) };
  };
  const ran = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  const copies = () => readdirSync(temp).filter((f) => f.startsWith('cairvio-ahead-'));
  return { main, work, home, hold, git, cli, start, ran, copies };
}

test('a final check that ran ahead in a copy counts for exactly these files, also after the commit', (t) => {
  const s = session(t);
  assert.match(s.cli('ahead').stdout, /ahead: the final check passed/);
  assert.equal(s.ran().length, 1);
  assert.notEqual(s.ran()[0], s.work, 'it doesn’t work in the folder of the person');
  assert.deepEqual(s.copies(), []);
  assert.ok(existsSync(join(s.main, 'node_modules/thing/index.js')), 'the packages are still there');
  s.git(s.work, 'add', '-A'); s.git(s.work, 'commit', '-qm', 'idea');
  const g = s.cli('gate', '--ship');
  assert.equal(g.status, 0, g.stdout + g.stderr);
  assert.match(g.stdout, /^gate passed on exactly these files already: not run again/m);
  assert.equal(s.ran().length, 1);
  assert.equal(s.git(s.main, 'worktree', 'list').split('\n').length, 2);
  // what it needs is looked at again as soon as something is different
  for (const change of [() => appendFileSync(join(s.work, '.env'), 'KEY=1\n'), () => appendFileSync(join(s.work, 'src/index.ts'), 'export const third = 3;\n')]) {
    const before = s.ran().length;
    change();
    assert.equal(s.cli('gate', '--ship').status, 0);
    assert.equal(s.ran().length, before + 1);
  }
});

test('one that fails ahead leaves no pass, and the check itself says what is wrong', (t) => {
  const s = session(t);
  writeFileSync(join(s.work, 'broken'), '');
  assert.match(s.cli('ahead').stdout, /did not pass here/);
  const g = s.cli('gate', '--ship');
  assert.equal(g.status, 1);
  assert.match(g.stdout, /FAIL tests/);
  assert.equal(s.ran().length, 2);
});

test('the check waits for the one that is busy on the same files, and then has its answer', async (t) => {
  const s = session(t);
  writeFileSync(s.hold, '');
  const ahead = s.start('ahead');
  await until(() => s.ran().length === 1);
  const check = s.start('gate', '--ship');
  await sleep(2500);
  rmSync(s.hold);
  const { code, said } = await check.over;
  assert.equal(code, 0, said);
  assert.match(said, /already runs in the background on exactly these files[\s\S]*not run again/);
  assert.match((await ahead.over).said, /passed/);
  assert.equal(s.ran().length, 1);
});

test('it stops when the code changes, and what it saw doesn’t count', async (t) => {
  const s = session(t);
  writeFileSync(s.hold, '');
  const ahead = s.start('ahead');
  await until(() => s.ran().length === 1);
  appendFileSync(join(s.work, 'src/index.ts'), 'export const later = 3;\n');
  rmSync(s.hold);
  assert.match((await ahead.over).said, /did not pass here|the code changed/);
  assert.equal(s.cli('gate', '--ship').status, 0);
  assert.equal(s.ran().length, 2);
});

test('it gives way to someone who waits for the computer, and leaves nothing running', async (t) => {
  const s = session(t);
  writeFileSync(s.hold, '');
  const ahead = s.start('ahead');
  await until(() => s.ran().length === 1);
  // another project comes and waits its turn
  const turn = s.start('turn', '--for', 'Tests of another project', '--', process.execPath, '-e', '');
  assert.equal((await turn.over).code, 0);
  assert.equal(ahead.p.exitCode, null, 'it tries again later');
  await until(() => s.copies().length === 0);
  ahead.p.kill('SIGKILL');
});

test('a check whose files change while it runs keeps no pass', async (t) => {
  const s = session(t);
  writeFileSync(s.hold, '');
  const check = s.start('gate', '--ship');
  await until(() => s.ran().length === 1);
  appendFileSync(join(s.work, 'src/index.ts'), 'export const later = 3;\n');
  rmSync(s.hold);
  assert.match((await check.over).said, /files changed while this ran/);
  assert.equal(s.cli('gate', '--ship').status, 0);
  assert.equal(s.ran().length, 2);
});

test('the app a check opened ends when that check is killed', async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-endwith-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  writeFileSync(join(dir, 'app.mjs'), "import { createServer } from 'node:http'; createServer((q, r) => r.end('ok')).listen(process.env.PORT, 'localhost'); console.log(process.pid); (await import('node:fs')).writeFileSync('pid', String(process.pid));");
  writeFileSync(join(dir, 'check.mjs'), `const { startApp } = await import(${JSON.stringify(new URL('../payload/workflow/tools/lib/startapp.mjs', import.meta.url).href)}); await startApp('node app.mjs && node app.mjs'); console.log('open'); setInterval(() => {}, 1000);`);
  const check = spawn(process.execPath, ['check.mjs'], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await new Promise((ok) => check.stdout.once('data', ok));
  const app = Number(readFileSync(join(dir, 'pid'), 'utf8'));
  assert.ok(alive(app));
  // a look has to have seen what runs
  await sleep(1500);
  check.kill('SIGKILL');
  await until(() => !alive(app), 30_000);
});

test('a project whose own packages are linked isn’t checked ahead: the copy would run the code of the folder', (t) => {
  const s = session(t);
  mkdirSync(join(s.work, 'packages/shared'), { recursive: true });
  writeFileSync(join(s.work, 'packages/shared/index.js'), 'module.exports = 1;');
  mkdirSync(join(s.main, 'node_modules/@own'));
  symlinkSync(join(s.work, 'packages/shared'), join(s.main, 'node_modules/@own/shared'), 'junction');
  assert.match(s.cli('ahead').stdout, /could not run \(the packages of this project use each other through links\)/);
  assert.equal(s.ran().length, 0);
  assert.deepEqual(s.copies(), []);
});

test('what the copy would share with the app that is open keeps the check for later', () => {
  for (const env of ['API_PORT=4000', 'DATABASE_URL="postgres://localhost/app"', 'DATA=/srv/data', 'DATA=C:\\data', 'export DATA=../data', "DATA='D:/x'"]) assert.ok(shares(env), env);
  for (const env of ['PORT=8790', 'HOST=127.0.0.1', '# DATA=/srv', 'API=https://example.com', 'DATA_DIR=./data', 'TLS_CERT=/etc/cert.pem', 'API_PORT=', '']) assert.equal(shares(env), '', env);
  assert.equal(shares('DATA_DIR=/srv/data', ['DATA_DIR']), '');
});

test('settings in .env.local count too, and copies left by a computer that stopped go without what they point at', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio ahead old '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of ['.env', '.env.local', 'env.txt']) writeFileSync(join(dir, f), '');
  assert.deepEqual(envFiles(dir), ['.env', '.env.local']);
  assert.equal(shares('DB_HOST=localhost'), 'DB_HOST');
  const own = join(dir, 'own'), old = join(dir, 'cairvio-ahead-old'), busy = join(dir, 'cairvio-ahead-busy');
  for (const d of [own, old, busy]) mkdirSync(d);
  writeFileSync(join(own, 'kept.js'), 'kept');
  symlinkSync(own, join(old, 'node_modules'), 'junction');
  const long = new Date(Date.now() - 10 * 3_600_000);
  utimesSync(old, long, long);
  clearOld(dir);
  assert.deepEqual([existsSync(old), existsSync(busy), readFileSync(join(own, 'kept.js'), 'utf8')], [false, true, 'kept']);
});

test('a check that fails meanwhile ends the one that runs ahead, so no pass comes over it', async (t) => {
  const s = session(t);
  writeFileSync(s.hold, '');
  const ahead = s.start('ahead');
  await until(() => s.ran().length === 1);
  // something git leaves out, so the copy doesn't have it. The copy is held until the check here has failed
  appendFileSync(join(s.main, '.git/info/exclude'), 'broken\n');
  writeFileSync(join(s.work, 'broken'), '');
  const gate = s.start('gate');
  const { code, said } = await gate.over;
  assert.notEqual(code, 0, said);
  rmSync(s.hold, { force: true });
  assert.match((await ahead.over).said, /the check itself runs now/);
  assert.doesNotMatch(s.cli('gate', '--ship').stdout, /passed on exactly these files/);
});

test('a fresh check stops the one that runs ahead and does the work itself', async (t) => {
  const s = session(t);
  writeFileSync(s.hold, '');
  const ahead = s.start('ahead');
  await until(() => s.ran().length === 1);
  const check = s.start('gate', '--ship', '--fresh');
  assert.match((await ahead.over).said, /the check itself runs now/);
  rmSync(s.hold);
  assert.equal((await check.over).code, 0);
  assert.equal(s.ran().length, 2);
  assert.deepEqual(s.copies(), []);
});
