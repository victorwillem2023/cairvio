// cairvio code: where a project's code goes, and the first push to a place that is still empty.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cleanAddress } from '../src/places.mjs';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');
const version = readFileSync(join(runtimeRoot, 'VERSION'), 'utf8').trim();
function place(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio code ')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const app = join(dir, 'app');
  mkdirSync(app);
  const env = { ...process.env, CAIRVIO_HOME: join(dir, 'home'), GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const git = (...a) => execFileSync('git', a, { cwd: app, env, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main');
  writeFileSync(join(app, 'cairvio.json'), `${JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [] }, null, 2)}\n`);
  git('add', '-A'); git('commit', '-qm', 'Start');
  const run = (args, more = {}) => spawnSync(process.execPath, [bin, '--project', app, ...args], { cwd: dir, env: { ...env, ...more }, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const cli = (...args) => run(args);
  const text = () => readFileSync(join(app, 'cairvio.json'), 'utf8');
  return { dir, git, run, cli, text, repo: () => JSON.parse(text()).repo, now: () => JSON.parse(cli('code', '--json').stdout) };
}

test('an address is kept without a name or password, and what git cannot send to is refused', () => {
  for (const [typed, url, service] of [
    ['https://github.com/me/app/', 'https://github.com/me/app', 'github'], [' https://me:secret@gitlab.com/group/sub/app.git ', 'https://gitlab.com/group/sub/app.git', 'gitlab'],
    ['https://token@github.com/me/app?tab=x#y', 'https://github.com/me/app', 'github'], ['git@bitbucket.org:me/app.git', 'git@bitbucket.org:me/app.git', 'bitbucket'],
    ['https://me@dev.azure.com/me/app/_git/app', 'https://dev.azure.com/me/app/_git/app', 'azure'], ['ssh://git@git.example.com:2222/me/app.git', 'ssh://git@git.example.com:2222/me/app.git', null],
  ]) { const a = cleanAddress(typed); assert.deepEqual([a.url, a.service], [url, service], typed); }
  for (const wrong of ['', 'my app', '--upload-pack=x', '-oProxyCommand=x:y', '/srv/app.git', 'https://github.com/me', 'https://github.com/me/app/tree/main', 'ext::sh -c x', 'ext::sh']) assert.throws(() => cleanAddress(wrong), /address/, wrong);
});

test('a project on this computer gets an address and loses it again, and its cards stay on its own board', t => {
  const p = place(t);
  assert.deepEqual(p.now(), { code: { value: 'here', name: 'this computer' }, cards: 'cairvio', work: { by: 'main', approval: false } });
  assert.equal(p.cli('code', '--to', 'https://github.com/me/app').status, 0);
  assert.equal(p.git('remote', 'get-url', 'origin'), 'https://github.com/me/app');
  assert.equal(p.repo(), 'me/app');
  assert.equal(p.now().cards, 'cairvio', 'nobody is asked again where the cards are');
  assert.equal(p.cli('code', '--to', 'https://gitlab.com/me/app').status, 0);
  assert.equal(p.repo(), undefined, 'the repo on GitHub is not its place anymore');
  assert.equal(p.cli('code', '--here').status, 0);
  assert.equal(p.git('remote'), '');
  for (const bad of [['--to'], ['--to', 'https://gitlab.com/a/b', '--here'], ['--cards', 'cairvio'], ['--to', 'https://gitlab.com/a/b', '--cards', 'github'], ['--to', 'https://gitlab.com/a/b', '--cards', 'jira']]) assert.notEqual(p.cli('code', ...bad).status, 0, bad.join(' '));
  assert.equal(p.git('remote'), '', 'a refused one changes nothing');
});

test('when the board on GitHub cannot be made, everything is as it was', t => {
  const p = place(t);
  p.cli('code', '--to', 'https://gitlab.com/me/app');
  const before = p.text();
  // a gh without a sign-in, and no way out to the network
  const dead = 'http://127.0.0.1:9';
  const r = p.run(['code', '--to', 'https://github.com/me/app', '--cards', 'github'], { GH_CONFIG_DIR: join(p.dir, 'none'), GH_TOKEN: '', GITHUB_TOKEN: '', HTTPS_PROXY: dead, https_proxy: dead });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /board on GitHub could not be made/);
  assert.equal(p.text(), before);
  assert.deepEqual(p.now(), { code: { value: 'gitlab', name: 'GitLab', address: 'https://gitlab.com/me/app' }, cards: 'cairvio', work: { by: 'main', approval: false } });
});

test('cards on GitHub stay in their own repo, wherever the code goes', t => {
  const p = place(t);
  const doc = JSON.parse(p.text());
  writeFileSync(join(p.dir, 'app/cairvio.json'), JSON.stringify({ ...doc, repo: 'me/a', board: { project: 4 } }));
  p.git('remote', 'add', 'origin', 'https://github.com/me/a.git');
  const board = () => JSON.parse(p.text()).board;
  assert.equal(p.cli('code', '--to', 'https://github.com/me/b').status, 0);
  assert.equal(p.repo(), 'me/b');
  assert.deepEqual(board(), { project: 4, repo: 'me/a' });
  for (const to of [['--to', 'https://gitlab.com/me/a'], ['--here']]) {
    const r = p.cli('code', ...to);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /on GitHub \(me\/a\)/);
    assert.equal(board().repo, 'me/a');
  }
});

test('a failed one gives back an unmade choice, and what git fetched', t => {
  const p = place(t), server = join(p.dir, 'server.git'), dead = 'http://127.0.0.1:9';
  execFileSync('git', ['init', '-q', '--bare', server], { windowsHide: true });
  p.git('remote', 'add', 'origin', server); p.git('push', '-q', '-u', 'origin', 'main');
  p.git('remote', 'set-url', 'origin', 'https://github.com/me/a.git');
  assert.equal(p.now().cards, null);
  assert.notEqual(p.run(['code', '--to', 'https://github.com/me/b', '--cards', 'github'], { GH_CONFIG_DIR: join(p.dir, 'none'), GH_TOKEN: '', GITHUB_TOKEN: '', HTTPS_PROXY: dead, https_proxy: dead }).status, 0);
  assert.equal(p.now().cards, null);
  assert.equal(p.git('rev-parse', 'origin/main'), p.git('rev-parse', 'main'));
  assert.equal(p.git('config', 'branch.main.remote'), 'origin');
  assert.equal(p.cli('code', '--to', 'git@github.com:me/a.git').status, 0);
  assert.equal(p.git('rev-parse', 'origin/main'), p.git('rev-parse', 'main'), 'another way into the same project keeps it too');
});

test('a project on GitLab works through merge requests too, also on a studio\'s own', t => {
  const p = place(t), doc = () => JSON.parse(readFileSync(join(p.dir, 'app/cairvio.json'), 'utf8'));
  assert.equal(p.cli('code', '--to', 'git@gitlab.studio.be:games/hopper.git', '--cards', 'cairvio', '--commit').status, 0);
  assert.deepEqual([p.now().code.value, p.now().code.name], ['gitlab', 'GitLab']);
  const on = p.cli('code', '--work', 'pull-request', '--commit');
  assert.equal(on.status, 0, on.stderr);
  assert.equal(p.cli('code', '--to', 'https://gitlab.com/games/hopper', '--commit').status, 0);
  assert.deepEqual(doc().session, { flow: 'pr' }, 'another GitLab keeps the way of working');
  for (const url of ['https://my-gitlab.studio.be/team/hopper.git', 'https://code.gitlab.studio.be/team/hopper.git', 'ssh://git@altssh.gitlab.com:443/team/hopper.git']) {
    assert.equal(p.cli('code', '--to', url).status, 0, url);
    assert.equal(p.now().code.value, 'gitlab', url);
    assert.deepEqual(doc().session, { flow: 'pr' }, url);
  }
  p.git('config', 'cairvio.gitlab', 'code.studio.be');
  assert.equal(p.cli('code', '--to', 'https://code.studio.be/team/hopper.git').status, 0);
  assert.equal(p.now().code.value, 'gitlab');
  assert.deepEqual(doc().session, { flow: 'pr' }, 'studio GitLab in cairvio.gitlab keeps flow=pr');
  assert.equal(p.cli('code', '--work', 'main').status, 0);
  assert.equal(p.cli('code', '--work', 'pull-request').status, 0);
  assert.equal(p.cli('code', '--to', 'https://bitbucket.org/games/hopper', '--commit').status, 0);
  assert.equal(doc().session, undefined);
});

test('finished work goes through a pull request when the person says so, and only on GitHub or GitLab', t => {
  const p = place(t), doc = () => JSON.parse(readFileSync(join(p.dir, 'app/cairvio.json'), 'utf8'));
  const none = p.cli('code', '--work', 'pull-request');
  assert.notEqual(none.status, 0);
  assert.match(none.stderr, /when the code goes to GitHub or GitLab/);
  assert.equal(p.cli('code', '--to', 'https://github.com/me/a', '--cards', 'cairvio', '--commit').status, 0);
  const on = p.cli('code', '--work', 'pull-request', '--approval', 'yes', '--commit');
  assert.equal(on.status, 0, on.stderr);
  assert.deepEqual(p.now().work, { by: 'pr', approval: true });
  assert.deepEqual([doc().session, p.git('status', '--porcelain'), p.git('log', '-1', '--format=%s')], [{ flow: 'pr', approval: true }, '', 'Work through pull requests']);
  assert.match(p.cli('session', '--push').stderr, /works with pull requests/);
  for (const bad of [['--work'], ['--work', 'x'], ['--work', 'main', '--approval', 'maybe'], ['--work', 'main', '--to', 'x']]) assert.match(p.cli('code', ...bad).stderr, /Usage/);
  assert.equal(p.cli('code', '--work', 'main', '--commit').status, 0);
  assert.equal(doc().session, undefined);
  // the guard before a push follows the choice
  const hook = join(p.dir, 'app/.git/hooks/pre-push');
  p.cli('code', '--work', 'pull-request');
  assert.equal(p.cli('protect', '--local').status, 0);
  assert.match(readFileSync(hook, 'utf8'), /works with pull requests/);
  assert.match(p.cli('code', '--work', 'main').stdout, /take it off there too/);
  assert.doesNotMatch(readFileSync(hook, 'utf8'), /works with pull requests/);
  // a team can choose to need nobody
  writeFileSync(join(p.dir, 'app/cairvio.json'), JSON.stringify({ ...doc(), project: { audience: 'team' } }));
  assert.deepEqual(p.now().work, { by: 'main', approval: false });
  p.cli('code', '--work', 'pull-request', '--approval', 'no');
  assert.deepEqual(p.now().work, { by: 'pr', approval: false });
  p.cli('code', '--work', 'pull-request');
  assert.equal(p.cli('code', '--to', 'https://bitbucket.org/me/a').status, 0);
  assert.equal(p.now().work.by, 'main', 'elsewhere there is no such thing');
});

test('an online project with files of its own stops the push, not the work', t => {
  const p = place(t), server = join(p.dir, 'server.git'), other = join(p.dir, 'other');
  const run = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  run(p.dir, 'init', '-q', '--bare', '-b', 'main', server); run(p.dir, 'init', '-q', '-b', 'main', other);
  run(other, 'commit', '-q', '--allow-empty', '-m', 'README'); run(other, 'push', '-q', server, 'main');
  p.git('remote', 'add', 'origin', server);
  const clean = p.cli('session', '--check-main');
  assert.equal(clean.status, 0, clean.stderr);
  const push = p.cli('session', '--push');
  assert.notEqual(push.status, 0);
  assert.match(push.stderr, /began with files of its own/);
});

test('what a session puts in its folder never counts as work, also with an older .gitignore', t => {
  const p = place(t);
  writeFileSync(join(p.dir, 'app/.gitignore'), 'node_modules/\n'); mkdirSync(join(p.dir, 'app/node_modules'));
  p.git('add', '-A'); p.git('commit', '-qm', 'Older');
  for (const topic of ['one', 'two']) {
    const r = p.cli('session', topic);
    assert.equal(r.status, 0, r.stderr);
    const dir = join(p.dir, `app-${topic}`);
    assert.match(readFileSync(join(dir, '.env'), 'utf8'), /PORT=/);
    assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8', windowsHide: true }), '');
  }
  // on Windows the link counts as a folder, so there the older line already covers node_modules
  const noted = readFileSync(join(p.dir, 'app/.git/info/exclude'), 'utf8').split(/\r?\n/);
  assert.equal(noted.filter(l => l === '.env').length, 1, 'noted once');
  assert.ok(noted.filter(l => l === 'node_modules').length <= 1, 'noted once');
});

test('without an address nothing waits to be pushed, and the first push fills an empty one', t => {
  const p = place(t);
  assert.equal(p.cli('session', '--list').status, 0);
  const clean = p.cli('session', '--check-main');
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /on this computer only/);
  const none = p.cli('session', '--push');
  assert.notEqual(none.status, 0);
  assert.match(none.stderr, /no address to push to/);
  const server = join(p.dir, 'server.git');
  execFileSync('git', ['init', '-q', '--bare', server], { windowsHide: true });
  p.git('remote', 'add', 'origin', server);
  assert.match(p.cli('session', '--check-main').stdout, /not pushed yet/);
  const first = p.cli('session', '--push');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(execFileSync('git', ['-C', server, 'rev-parse', 'main'], { encoding: 'utf8' }).trim(), p.git('rev-parse', 'main'));
  assert.match(p.cli('session', '--push').stdout, /Nothing to push/);
});
