import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

const SERVER_JS = `
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const port = Number(process.argv[2] || process.env.PORT || 4173);
const root = process.cwd();
const server = createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(readFileSync(join(root, 'src/web/index.html'), 'utf8'));
    return;
  }
  const asset = join(root, 'src/web', url.slice(1));
  if (existsSync(asset)) {
    res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
    res.end(readFileSync(asset, 'utf8'));
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
});
server.listen(port, '127.0.0.1', () => {
  console.log('listening on http://127.0.0.1:' + port);
});
`;

function makeWebApp(t, startsConfig = { dev: 'node server.mjs {port}', see: 'Hello Trail' }) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-starts-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src/web'), { recursive: true });
  mkdirSync(join(app, 'tests/smoke'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const cfg = {
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: ['ui'],
    commands: { test: 'node --version', typecheck: 'node --version' },
    ...(startsConfig ? { starts: startsConfig } : {}),
  };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');
  writeFileSync(join(app, 'server.mjs'), SERVER_JS);
  writeFileSync(join(app, 'src/web/index.html'), '<!doctype html><html><body><h1>Hello Trail</h1><script src="/app.js"></script></body></html>\n');
  writeFileSync(join(app, 'src/web/app.js'), 'document.body.dataset.ready = "1";\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const ok = 1;\n');
  writeFileSync(join(app, 'tests/index.test.ts'), 'export {};\n');
  writeFileSync(join(app, 'tests/smoke/home.json'), JSON.stringify({
    critical: true,
    steps: [{ go: '/' }, { see: 'Hello Trail' }],
  }, null, 2) + '\n');
  const commit = (msg = 'commit') => {
    git('add', '-A');
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', msg);
  };
  commit('init');
  const cli = (args) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  return { dir, app, commit, cli };
}

test('critical walks with no start command fail starts instead of passing with not checked', t => {
  const { cli } = makeWebApp(t, null);
  const res = cli(['gate', '--all']);
  assert.notEqual(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /FAIL starts/);
});

test('starts fails on missing script file, fails on broken critical walk, and passes on working app with "the app opens on"', t => {
  const { app, cli } = makeWebApp(t);

  // 1. Working app passes and prints "the app opens on"
  const ok = cli(['gate', '--all']);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /the app opens on/);

  // 2. Missing script file (404 on /app.js) fails the gate
  rmSync(join(app, 'src/web/app.js'));
  const missingScript = cli(['gate', '--all', '--fresh']);
  assert.notEqual(missingScript.status, 0, missingScript.stdout + missingScript.stderr);
  assert.match(missingScript.stdout, /FAIL starts/);

  // 3. Restore script, break critical walk text -> fails the gate
  writeFileSync(join(app, 'src/web/app.js'), 'document.body.dataset.ready = "1";\n');
  writeFileSync(join(app, 'tests/smoke/home.json'), JSON.stringify({
    critical: true,
    steps: [{ go: '/' }, { see: 'Text That Does Not Exist' }],
  }, null, 2) + '\n');
  const badWalk = cli(['gate', '--all', '--fresh']);
  assert.notEqual(badWalk.status, 0, badWalk.stdout + badWalk.stderr);
  assert.match(badWalk.stdout, /FAIL starts/);
});
