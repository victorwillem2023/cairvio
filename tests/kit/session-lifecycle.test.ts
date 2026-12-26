// Session lifecycle, cleanup, and multi-session isolation tests for workflow/scripts/session*.mjs:
//   - --discard <topic> [--yes] (refuses dirty/unmerged without --yes, cleans worktree/branch/specs/logs with --yes, salvages data/)
//   - Default --copy-data isolation when main/data exists and DATA_DIR is not in session.env
//   - Diverging package-lock.json junction detection & safe detachment (never mutates main/node_modules)
//   - Configurable session.worktreesDir with full backwards compatibility for existing sibling worktrees
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { DEFAULTS, readConfig } from '../../payload/workflow/tools/lib/config.mjs';
import { detachDivergedModules, isLinkedToMain, lockDivergence, locksDiffer, packagesFix } from '../../payload/workflow/scripts/packages.mjs';

const WF = resolve(import.meta.dirname, '../../payload/workflow');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const roots: string[] = [];
const pids: string[] = [];

const freeOn = (port: number) => new Promise<boolean>((ok) => {
  const s = createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)));
  s.listen(port, '127.0.0.1');
});
let nextPort = 19100;
async function pickPort() {
  while (!(await freeOn(nextPort))) nextPort++;
  return nextPort++;
}

interface LocalRepo { root: string; main: string; env: Record<string, string>; wt: (topic: string) => string }

/** Creates a local git repo (no git clone) wired with the session scripts so tests run cleanly in any sandbox. */
function makeLocalRepo(sessionOverrides: Record<string, unknown> = {}, { withModules = false } = {}): LocalRepo {
  const root = (realpathSync.native ?? realpathSync)(mkdtempSync(join(tmpdir(), 'session-life-')));
  roots.push(root);
  const main = join(root, 'app');
  mkdirSync(main, { recursive: true });
  git(main, 'init', '-q', '-b', 'main');
  mkdirSync(join(main, 'workflow', 'scripts'), { recursive: true });
  mkdirSync(join(main, 'workflow', 'tools', 'lib'), { recursive: true });
  if (withModules) mkdirSync(join(main, 'node_modules'), { recursive: true });
  for (const s of readdirSync(resolve(WF, 'scripts'))) if (s.endsWith('.mjs')) copyFileSync(resolve(WF, 'scripts', s), join(main, 'workflow', 'scripts', s));
  copyFileSync(resolve(WF, 'tools', 'models.mjs'), join(main, 'workflow', 'tools', 'models.mjs'));
  for (const l of readdirSync(resolve(WF, 'tools', 'lib'))) if (/\.(?:mjs|json)$/.test(l)) copyFileSync(resolve(WF, 'tools', 'lib', l), join(main, 'workflow', 'tools', 'lib', l));
  writeFileSync(join(main, 'workflow/tools/lib/reviewstate.mjs'), 'export function requireReview() {}\n');
  writeFileSync(join(main, 'workflow/tools/pilot.mjs'), 'export function landed() {}\n');
  const config = { ...DEFAULTS, ...readConfig() };
  const prefix = String(sessionOverrides.prefix ?? 'app');
  writeFileSync(join(main, 'workflow/config.json'), JSON.stringify({
    ...config,
    session: { prefix, firstPort: 19000, mainPort: 18999, env: {}, ...sessionOverrides },
  }));
  writeFileSync(join(main, 'package.json'), JSON.stringify({ name: 'app', scripts: {} }));
  writeFileSync(join(main, 'package-lock.json'), JSON.stringify({ name: 'app', lockfileVersion: 3, packages: {} }));
  writeFileSync(join(main, '.gitignore'), 'node_modules\n.env\nworkflow/specs/\ndata/\n');
  writeFileSync(join(main, 'a.txt'), 'one\n');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'start');
  return { root, main, env: { CAIRVIO_HOME: join(root, 'cairvio-home') }, wt: (t) => join(root, `${prefix}-${t}`) };
}

function run(r: LocalRepo, ...args: string[]) {
  try {
    return { ok: true, out: execFileSync('node', [join(r.main, 'workflow', 'scripts', 'session.mjs'), ...args], { cwd: r.main, env: { ...ENV, ...r.env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    const x = e as { stdout?: string; stderr?: string };
    return { ok: false, out: `${x.stdout ?? ''}${x.stderr ?? ''}` };
  }
}

describe('session lifecycle, discard, isolation, and managed worktrees', () => {
  after(() => {
    for (const f of pids) { try { process.kill(Number(readFileSync(f, 'utf8'))); } catch { /* already stopped */ } }
    for (const r of roots) { try { rmSync(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* windows handle release */ } }
  });

  it('--discard refuses dirty or unmerged work without --yes, and cleans up worktree, branch, specs, and logs with --yes', () => {
    const r = makeLocalRepo();
    const created = run(r, 'abandoned');
    assert.ok(created.ok, created.out);
    const dir = r.wt('abandoned');
    // add an unmerged commit, an uncommitted file, a spec, a dev log, and untracked data/
    writeFileSync(join(dir, 'draft.txt'), 'v1\n');
    git(dir, 'add', 'draft.txt');
    git(dir, 'commit', '-q', '-m', 'unmerged work');
    writeFileSync(join(dir, 'wip.txt'), 'uncommitted\n');
    mkdirSync(join(r.main, 'workflow/specs'), { recursive: true });
    mkdirSync(join(dir, 'workflow/specs'), { recursive: true });
    writeFileSync(join(r.main, 'workflow/specs/abandoned.md'), '# spec');
    writeFileSync(join(dir, 'workflow/specs/abandoned.md'), '# spec');
    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'data', 'notes.json'), '{"keep":true}');
    const devLog = join(tmpdir(), 'app-abandoned-dev.log');
    writeFileSync(devLog, 'log line\n');

    // Without --yes: refuses with plain-English summary and deletes nothing
    const denied = run(r, '--discard', 'abandoned');
    assert.equal(denied.ok, false);
    assert.match(denied.out, /would permanently delete/i);
    assert.match(denied.out, /1 uncommitted file/i);
    assert.match(denied.out, /1 unmerged commit/i);
    assert.match(denied.out, /--discard abandoned --yes/);
    assert.ok(existsSync(dir), 'worktree stays intact without --yes');
    assert.ok(git(r.main, 'branch', '--list', 'abandoned'), 'branch stays intact without --yes');

    // With --yes: removes worktree, branch, specs, and logs, and salvages data/
    const done = run(r, '--discard', 'abandoned', '--yes');
    assert.ok(done.ok, done.out);
    assert.match(done.out, /discarded and cleaned up/i);
    assert.equal(existsSync(dir), false, 'worktree removed');
    assert.equal(git(r.main, 'branch', '--list', 'abandoned'), '', 'branch deleted');
    assert.equal(existsSync(join(r.main, 'workflow/specs/abandoned.md')), false, 'spec removed');
    assert.equal(existsSync(devLog), false, 'dev log removed');
    assert.equal(readFileSync(join(r.main, 'data', 'notes.json'), 'utf8'), '{"keep":true}', 'untracked data salvaged');
  });

  it('--discard removes a clean merged session without needing --yes and refuses main', () => {
    const r = makeLocalRepo();
    assert.equal(run(r, '--discard', 'main').ok, false);
    const created = run(r, 'empty-one');
    assert.ok(created.ok, created.out);
    const done = run(r, '--discard', 'empty-one');
    assert.ok(done.ok, done.out);
    assert.equal(existsSync(r.wt('empty-one')), false);
    assert.equal(git(r.main, 'branch', '--list', 'empty-one'), '');
  });

  it('--discard rejects path traversal, invalid topics, main/master, checked-out main branch, and detects detached-HEAD commits', () => {
    const r = makeLocalRepo();
    const bystander = join(r.root, 'bystander');
    mkdirSync(bystander, { recursive: true });
    writeFileSync(join(bystander, 'precious.txt'), 'keep\n');
    for (const bad of ['../app', '../bystander', 'a/b', 'a\\b', '-flag', 'master', 'main']) {
      const res = run(r, '--discard', bad, '--yes');
      assert.equal(res.ok, false, `expected refusal for topic "${bad}"`);
    }
    assert.equal(readFileSync(join(r.main, 'a.txt'), 'utf8'), 'one\n', 'main repo untouched');
    assert.equal(readFileSync(join(bystander, 'precious.txt'), 'utf8'), 'keep\n', 'sibling dir untouched');

    // Detached HEAD with an unmerged commit inside a session worktree must be caught without --yes
    assert.ok(run(r, 'detached').ok);
    const dir = r.wt('detached');
    git(dir, 'checkout', '--detach', 'HEAD');
    writeFileSync(join(dir, 'orphan.txt'), 'work\n');
    git(dir, 'add', 'orphan.txt');
    git(dir, 'commit', '-q', '-m', 'detached unmerged commit');
    const denied = run(r, '--discard', 'detached');
    assert.equal(denied.ok, false, 'detached unmerged commit must refuse without --yes');
    assert.match(denied.out, /1 unmerged commit/i);
    assert.ok(existsSync(dir), 'detached worktree stays intact without --yes');
    assert.ok(run(r, '--discard', 'detached', '--yes').ok);
    assert.equal(existsSync(dir), false);
  });

  it('detects diverging package-lock.json on a junctioned node_modules and breaks the junction safely without touching main', () => {
    const r = makeLocalRepo();
    const created = run(r, 'deps');
    assert.ok(created.ok, created.out);
    const dir = r.wt('deps');
    mkdirSync(join(r.main, 'node_modules'), { recursive: true });
    const mainMod = join(r.main, 'node_modules', 'shared.txt');
    writeFileSync(mainMod, 'main-copy\n');

    let realJunction = false;
    try { symlinkSync(join(r.main, 'node_modules'), join(dir, 'node_modules'), 'junction'); realJunction = true; } catch { /* sandbox blocks symlink creation */ }
    const unlinked: string[] = [];
    const mockFs = realJunction ? undefined : {
      existsSync: (p: string) => p === join(r.main, 'node_modules') || existsSync(p),
      lstatSync: (p: string) => ({ isSymbolicLink: () => p === join(dir, 'node_modules') && !unlinked.includes(p) }),
      realpathSync: (p: string) => (p === join(dir, 'node_modules') ? join(r.main, 'node_modules') : p),
      unlinkSync: (p: string) => { unlinked.push(p); },
    };

    assert.equal(isLinkedToMain(dir, r.main, mockFs), true);
    assert.equal(locksDiffer(dir, r.main), false);
    assert.equal(lockDivergence(dir, r.main, mockFs).diverged, false);

    // Mutate package-lock.json in session
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ name: 'app', lockfileVersion: 3, packages: { 'node_modules/foo': { version: '1.0.0' } } }));
    assert.equal(locksDiffer(dir, r.main), true);
    const div = lockDivergence(dir, r.main, mockFs);
    assert.equal(div.diverged, true);
    assert.match(div.reason, /package-lock\.json differs/i);
    if (realJunction) assert.match(packagesFix(dir, [{ name: 'foo', want: '1.0.0', have: null }]), /package-lock\.json differs/i);

    // Detach junction safely without deleting main's node_modules
    const detached = detachDivergedModules(dir, r.main, { fs: mockFs });
    assert.equal(detached.detached, true);
    if (realJunction) assert.equal(existsSync(join(dir, 'node_modules')), false, 'junction removed');
    else assert.deepEqual(unlinked, [join(dir, 'node_modules')]);
    assert.equal(readFileSync(mainMod, 'utf8'), 'main-copy\n', 'main node_modules untouched');
  });

  it('default --serve isolates data via a temp copy when main/data exists and DATA_DIR is not in session.env', async () => {
    const r = makeLocalRepo();
    mkdirSync(join(r.main, 'data'), { recursive: true });
    writeFileSync(join(r.main, 'data', 'items.json'), '["seed"]');
    assert.ok(run(r, 'preview').ok);
    const dir = r.wt('preview');
    const port = await pickPort();
    writeFileSync(join(dir, '.env'), readFileSync(join(dir, '.env'), 'utf8').replace(/^PORT=\d+\s*$/m, `PORT=${port}`));
    const pidFile = join(r.root, 'srv.pid');
    pids.push(pidFile);
    writeFileSync(join(dir, 'server.cjs'), `const fs=require('fs');fs.writeFileSync(${JSON.stringify(pidFile)},String(process.pid));require('http').createServer((q,s)=>s.end(process.env.DATA_DIR||'none')).listen(Number(process.env.PORT),'127.0.0.1');`);
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.cjs' } }));

    // --serve WITHOUT explicit --copy-data automatically isolates data AND does not write dev.apart (so idle --rest works)
    const served = run(r, '--serve', 'preview', '--no-ui-loop');
    assert.ok(served.ok, served.out);
    const dataDir = await (await fetch(`http://127.0.0.1:${port}`)).text();
    assert.notEqual(dataDir, 'none', 'DATA_DIR was injected automatically');
    assert.notEqual(resolve(dataDir).toLowerCase(), resolve(join(r.main, 'data')).toLowerCase(), 'not pointing at main/data');
    assert.equal(readFileSync(join(dataDir, 'items.json'), 'utf8'), '["seed"]', 'preview gets seeded copy of main/data');

    // Auto-isolated server can be rested cleanly (when OS permits process enumeration) and cleans up temp copy
    const rested = run(r, '--rest', 'preview');
    if (rested.ok) {
      assert.doesNotMatch(rested.out, /Left running: it was started with/);
      assert.match(rested.out, /The dev server of preview rests/);
      assert.equal(existsSync(dataDir), false, 'temp data copy removed on --rest');
    } else {
      assert.match(rested.out, /Get-CimInstance|powershell/i, rested.out);
    }

    // Explicit DATA_DIR in session .env (even when not in session.env config) disables auto-copy
    const rDotEnv = makeLocalRepo();
    mkdirSync(join(rDotEnv.main, 'data'), { recursive: true });
    writeFileSync(join(rDotEnv.main, 'data', 'items.json'), '["seed"]');
    assert.ok(run(rDotEnv, 'dotenv-data').ok);
    const dirDot = rDotEnv.wt('dotenv-data');
    const portDot = await pickPort();
    writeFileSync(join(dirDot, '.env'), `${readFileSync(join(dirDot, '.env'), 'utf8').replace(/^PORT=\d+\s*$/m, `PORT=${portDot}`)}\nDATA_DIR=${join(rDotEnv.root, 'custom-data')}\n`);
    const pidFileDot = join(rDotEnv.root, 'srv-dot.pid');
    pids.push(pidFileDot);
    writeFileSync(join(dirDot, 'server.cjs'), `const fs=require('fs');fs.writeFileSync(${JSON.stringify(pidFileDot)},String(process.pid));require('http').createServer((q,s)=>s.end(process.env.DATA_DIR||'none')).listen(Number(process.env.PORT),'127.0.0.1');`);
    writeFileSync(join(dirDot, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.cjs' } }));
    const servedDot = run(rDotEnv, '--serve', 'dotenv-data', '--no-ui-loop');
    assert.ok(servedDot.ok, servedDot.out);
    assert.doesNotMatch(servedDot.out, /data: +a copy of/i, 'explicit DATA_DIR in session .env disables auto-copy');
    assert.equal(await (await fetch(`http://127.0.0.1:${portDot}`)).text(), 'none');

    // Explicit DATA_DIR in session.env disables auto-copy
    const rExplicit = makeLocalRepo({ env: { DATA_DIR: '{main}/data' } });
    mkdirSync(join(rExplicit.main, 'data'), { recursive: true });
    writeFileSync(join(rExplicit.main, 'data', 'items.json'), '["shared"]');
    const created2 = run(rExplicit, 'shared-data');
    assert.ok(created2.ok, created2.out);
    const dir2 = rExplicit.wt('shared-data');
    const port2 = await pickPort();
    writeFileSync(join(dir2, '.env'), readFileSync(join(dir2, '.env'), 'utf8').replace(/^PORT=\d+\s*$/m, `PORT=${port2}`));
    const pidFile2 = join(rExplicit.root, 'srv2.pid');
    pids.push(pidFile2);
    writeFileSync(join(dir2, 'server.cjs'), `const fs=require('fs');fs.writeFileSync(${JSON.stringify(pidFile2)},String(process.pid));require('http').createServer((q,s)=>s.end(process.env.DATA_DIR||'none')).listen(Number(process.env.PORT),'127.0.0.1');`);
    writeFileSync(join(dir2, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.cjs' } }));
    const served2 = run(rExplicit, '--serve', 'shared-data', '--no-ui-loop');
    assert.ok(served2.ok, served2.out);
    assert.doesNotMatch(served2.out, /data: +a copy of/i, 'explicit DATA_DIR in session.env disables auto-copy');
    const dataDir2 = await (await fetch(`http://127.0.0.1:${port2}`)).text();
    assert.equal(dataDir2, 'none', 'auto-copy did not inject a temp DATA_DIR override');
    assert.ok(readFileSync(join(dir2, '.env'), 'utf8').includes(`DATA_DIR=${rExplicit.main}/data`), 'session .env keeps explicit DATA_DIR');
  });

  it('supports custom session.worktreesDir while keeping existing sibling worktrees discovered, listed, and cleaned up', () => {
    const r = makeLocalRepo();
    // Create an existing legacy sibling worktree BEFORE enabling worktreesDir
    assert.ok(run(r, 'legacy').ok);
    const legacyDir = r.wt('legacy');
    assert.ok(existsSync(legacyDir));

    // Switch config to custom worktreesDir
    const cfgPath = join(r.main, 'workflow/config.json');
    const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
    const customRoot = join(r.root, 'managed-wt');
    cfg.session.worktreesDir = customRoot;
    writeFileSync(cfgPath, JSON.stringify(cfg));

    // New session goes into customRoot
    const created = run(r, 'fresh');
    assert.ok(created.ok, created.out);
    const freshDir = join(customRoot, 'app-fresh');
    assert.ok(existsSync(freshDir), 'new worktree created inside configured worktreesDir');
    assert.equal(existsSync(r.wt('fresh')), false, 'not placed as a sibling');

    // --list discovers BOTH the existing sibling worktree and the managed worktree
    const listed = run(r, '--list');
    assert.ok(listed.ok, listed.out);
    assert.ok(listed.out.includes(basename(legacyDir)), 'lists legacy sibling worktree');
    assert.ok(listed.out.includes('app-fresh'), 'lists managed worktree');

    // Both can be discarded cleanly
    assert.ok(run(r, '--discard', 'legacy').ok);
    assert.ok(run(r, '--discard', 'fresh').ok);
    assert.equal(existsSync(legacyDir), false);
    assert.equal(existsSync(freshDir), false);
  });

  it('supports session.worktreesDir="managed" under CAIRVIO_HOME/worktrees/<slug>', () => {
    const r = makeLocalRepo({ worktreesDir: 'managed' });
    const created = run(r, 'tidy');
    assert.ok(created.ok, created.out);
    const wtList = git(r.main, 'worktree', 'list', '--porcelain').replace(/\\/g, '/');
    assert.ok(wtList.toLowerCase().includes('cairvio-home/worktrees/'), `expected managed path in:\n${wtList}`);
    assert.ok(run(r, '--discard', 'tidy').ok);
  });
});
