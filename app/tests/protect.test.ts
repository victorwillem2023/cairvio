import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { parseProtectOutput, practiceProtect, protectApply, protectStatus } from '../src/engine/protect';
import type { Ask } from '../src/engine/places';
import { handlePlaces } from '../src/main/places';
import { isFullyProtected, needsProtection, remotePlaceName, type ProtectApplyOptions, type ProtectStatus } from '../src/shared/protect';

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const temps: string[] = [];

beforeAll(() => {
  for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) {
    process.env[k] = v;
  }
});

afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

function makeAsk(extraEnv: Record<string, string> = {}): Ask {
  return (cwd, args) => new Promise((done, fail) => execFile(
    process.execPath,
    [join(__dirname, '../../bin/cairvio.mjs'), ...args],
    { cwd, env: { ...process.env, ...extraEnv } },
    (e, out, err) => (e ? fail(Object.assign(e, { stderr: err })) : done(out)),
  ));
}

function makeProject(branch = 'main', remoteUrl?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-protect-app-'));
  temps.push(dir);
  const version = readFileSync(join(__dirname, '../../VERSION'), 'utf8').trim();
  git(dir, 'init', '-q', '-b', branch);
  writeFileSync(join(dir, 'cairvio.json'), `${JSON.stringify({ schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [] }, null, 2)}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'Start');
  if (remoteUrl) git(dir, 'remote', 'add', 'origin', remoteUrl);
  return dir;
}

function makeFakeGh(dir: string, expectedRepo: string) {
  const stateFile = join(dir, 'gh-rulesets.json');
  writeFileSync(stateFile, '[]');
  const script = join(dir, 'fake-gh.mjs');
  writeFileSync(script, [
    'import { readFileSync, writeFileSync } from "node:fs";',
    `const stateFile = ${JSON.stringify(stateFile)};`,
    `if (!process.argv.includes("repos/${expectedRepo}/rulesets")) { console.error("unexpected repo"); process.exit(1); }`,
    'if (process.argv.includes("POST")) {',
    '  const body = JSON.parse(readFileSync(0, "utf8"));',
    '  const all = JSON.parse(readFileSync(stateFile, "utf8")); all.push(body);',
    '  writeFileSync(stateFile, JSON.stringify(all)); console.log(JSON.stringify(body)); process.exit(0);',
    '}',
    'console.log(readFileSync(stateFile, "utf8"));',
  ].join('\n'));
  return script;
}

test('protectStatus and protectApply protect main locally and on GitHub via mocked gh', async () => {
  const dir = makeProject('main', 'https://github.com/me/my-app.git');
  const ghDir = mkdtempSync(join(tmpdir(), 'cairvio-fake-gh-'));
  temps.push(ghDir);
  const ask = makeAsk({ WORKFLOW_GH: makeFakeGh(ghDir, 'me/my-app') });

  const before = await protectStatus(ask, dir);
  expect(before.branch).toBe('main');
  expect(before.local).toBe('off');
  expect(before.remote).toBe('off');
  expect(before.summary).toBe("Your main branch isn't protected yet.");
  expect(needsProtection(before)).toBe(true);
  expect(isFullyProtected(before)).toBe(false);

  const after = await protectApply(ask, dir);
  expect(after.local).toBe('on');
  expect(after.remote).toBe('on');
  expect(after.summary).toBe('Your main branch is protected on this computer and on GitHub.');
  expect(needsProtection(after)).toBe(false);
  expect(isFullyProtected(after)).toBe(true);

  const rechecked = await protectStatus(ask, dir);
  expect(rechecked.local).toBe('on');
  expect(rechecked.remote).toBe('on');
}, 60_000);

test('protectStatus and protectApply detect and protect a master branch', async () => {
  const dir = makeProject('master', 'git@github.com:me/legacy-master.git');
  const ghDir = mkdtempSync(join(tmpdir(), 'cairvio-fake-gh-'));
  temps.push(ghDir);
  const ask = makeAsk({ WORKFLOW_GH: makeFakeGh(ghDir, 'me/legacy-master') });

  const before = await protectStatus(ask, dir);
  expect(before.branch).toBe('master');
  expect(before.summary).toBe("Your master branch isn't protected yet.");

  const after = await protectApply(ask, dir);
  expect(after.branch).toBe('master');
  expect(after.local).toBe('on');
  expect(after.remote).toBe('on');
  expect(after.summary).toBe('Your master branch is protected on this computer and on GitHub.');
  expect(readFileSync(join(dir, '.git', 'hooks', 'pre-push'), 'utf8')).toContain("'refs/heads/master'");
}, 60_000);

test('custom non-Cairvio pre-push hook is reported as other and never overwritten', async () => {
  const dir = makeProject('main');
  const custom = '#!/bin/sh\n# keep my hook\nexit 0\n';
  mkdirSync(join(dir, '.git', 'hooks'), { recursive: true });
  writeFileSync(join(dir, '.git', 'hooks', 'pre-push'), custom);
  const ask = makeAsk();

  const status = await protectStatus(ask, dir);
  expect(status.local).toBe('other');
  expect(status.remote).toBe('no-remote');

  const applied = await protectApply(ask, dir, { localOnly: true });
  expect(applied.local).toBe('other');
  expect(readFileSync(join(dir, '.git', 'hooks', 'pre-push'), 'utf8')).toBe(custom);
}, 60_000);

test('parseProtectOutput falls back cleanly for plain-text output and handles non-GitHub hosts without false warnings', () => {
  const parsed = parseProtectOutput('this computer: the guard is in place\nGitLab: master is protected already\n', 'master');
  expect(parsed.branch).toBe('master');
  expect(parsed.local).toBe('on');
  expect(parsed.remote).toBe('on');
  expect(parsed.host).toBe('gitlab');
  expect(remotePlaceName(parsed)).toBe('On GitLab');

  const otherProtected: ProtectStatus = { ...parsed, host: 'other', local: 'on', remote: 'unavailable' };
  expect(remotePlaceName(otherProtected)).toBe('On your Git host');
  expect(isFullyProtected(otherProtected)).toBe(true);
  expect(needsProtection(otherProtected)).toBe(false);

  const otherUnprotected: ProtectStatus = { ...otherProtected, local: 'off' };
  expect(isFullyProtected(otherUnprotected)).toBe(false);
  expect(needsProtection(otherUnprotected)).toBe(true);
});

test('handlePlaces IPC supports practice mode without touching git or GitHub, and real mode routes through known/mayChange', async () => {
  // 1. Practice mode
  const handlers = new Map<string, (...args: never[]) => unknown>();
  const ask = vi.fn<Ask>();
  const known = vi.fn((p: string) => p);
  const mayChange = vi.fn((p: string) => p);
  handlePlaces((name, fn) => { handlers.set(name, fn); }, { ask, data: tmpdir(), demo: true, known, mayChange, saved: vi.fn() });

  const statusFn = handlers.get('protect-status') as (p: string) => ProtectStatus;
  const applyFn = handlers.get('protect-apply') as (p: string, o?: ProtectApplyOptions) => ProtectStatus;

  const s0 = statusFn('/practice/app');
  expect(s0.local).toBe('off');
  expect(s0.remote).toBe('off');
  expect(ask).not.toHaveBeenCalled();

  const s1 = applyFn('/practice/app', { localOnly: true });
  expect(s1.local).toBe('on');
  expect(s1.remote).toBe('off');

  const s2 = applyFn('/practice/app');
  expect(s2.local).toBe('on');
  expect(s2.remote).toBe('on');
  expect(ask).not.toHaveBeenCalled();

  // 2. Real mode
  const realHandlers = new Map<string, (...args: never[]) => unknown>();
  const realAsk = vi.fn<Ask>().mockResolvedValue(JSON.stringify(practiceProtect({ branch: 'master', local: 'on', remote: 'on' }).status()));
  const realKnown = vi.fn((p: string) => p);
  const realMayChange = vi.fn((p: string) => p);
  handlePlaces((name, fn) => { realHandlers.set(name, fn); }, { ask: realAsk, data: tmpdir(), demo: false, known: realKnown, mayChange: realMayChange, saved: vi.fn() });

  const rs = await (realHandlers.get('protect-status') as (p: string) => Promise<ProtectStatus>)('/real/app');
  expect(rs.branch).toBe('master');
  expect(realKnown).toHaveBeenCalledWith('/real/app');
  expect(realAsk).toHaveBeenCalledWith('/real/app', ['protect', '--check', '--json']);

  await (realHandlers.get('protect-apply') as (p: string, o?: ProtectApplyOptions) => Promise<ProtectStatus>)('/real/app');
  expect(realMayChange).toHaveBeenCalledWith('/real/app');
  expect(realAsk).toHaveBeenCalledWith('/real/app', ['protect', '--json']);
});
