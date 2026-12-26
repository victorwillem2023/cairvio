// A computer where nobody picked who does what: the agent that works there also gets the review done, by a fresh copy of itself.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bindProject } from '../payload/workflow/tools/lib/standalone.mjs';
import { launchReview, reviewTarget, reviewerCommand } from '../payload/workflow/tools/lib/reviewer.mjs';
import { ownReviewer } from '../payload/workflow/tools/lib/ownreviewer.mjs';
import { treeOf } from '../payload/workflow/tools/lib/shippass.mjs';

const top = mkdtempSync(join(tmpdir(), 'cairvio-own-')), home = join(top, 'home'), main = join(top, 'main');
test.after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
mkdirSync(home); mkdirSync(main);
bindProject({ home, root: main, projectRoot: main });

test('the agent at work is the reviewer nobody had to pick, with the model it takes itself', () => {
  assert.equal(ownReviewer({}), null);
  assert.deepEqual(reviewerCommand({ ...ownReviewer({ CLAUDECODE: '1' }), agent: 'opencode' }), { bin: 'opencode', args: ['run', '--agent', 'plan'] });
  assert.deepEqual([ownReviewer({ CODEX_THREAD_ID: 'x' }).agent, ownReviewer({ PI_SESSION_ID: 'x' })], ['codex', null]);
  const claude = reviewerCommand(ownReviewer({ CLAUDECODE: '1' }));
  assert.equal(claude.bin, 'claude');
  assert.equal(claude.args.includes('--model'), false);
  assert.equal(reviewerCommand(ownReviewer({ CLAUDECODE: '1', CLAUDE_CODE_EXECPATH: process.execPath })).bin, process.execPath);
  assert.equal(reviewerCommand(ownReviewer({ CLAUDECODE: '1', CLAUDE_CODE_EXECPATH: join(top, 'gone') })).bin, 'claude');
});

test('a first project on a new computer gets its review', { skip: process.platform === 'win32' }, t => {
  const was = { ...process.env };
  t.after(() => { process.env = was; });
  const git = (...a) => execFileSync('git', a, { cwd: main, stdio: 'ignore' });
  git('init', '-q', '-b', 'main'); writeFileSync(join(main, 'a.ts'), 'export const a = 1;\n'); git('add', '.');
  git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'one');
  const fake = join(top, 'claude'), says = (out) => writeFileSync(fake, `#!/bin/sh\ncat > /dev/null\n${out}\n`, { mode: 0o755 });
  const clean = { requirements: 'plan matched', architecture: 'one home', maintainability: 'local', edgeCases: 'empty input', tests: 'covers zero', uncertainty: 'offline', findings: [] };
  says(`cat <<'E'\n${JSON.stringify({ result: JSON.stringify(clean) })}\nE`);
  for (const k of ['ORCA_ACP_DIRECT_MCP_AGENT', 'ANTIGRAVITY_AGENT', 'ANTIGRAVITY_CONVERSATION_ID']) delete process.env[k];
  Object.assign(process.env, { CLAUDECODE: '1', CLAUDE_CODE_EXECPATH: fake });
  const ctx = { base: 'HEAD', tree: treeOf(main), plans: [], security: false }, verdict = launchReview(main, ctx);
  assert.deepEqual([verdict.host, verdict.model, verdict.role, verdict.findings], ['claude', 'Claude Code', 'own', []]);
  // one that says nothing is no pass, and there is nobody else to name
  says('exit 0');
  assert.throws(() => launchReview(main, ctx), /gave no usable answer .*no other agent is set up to review/);
  // asked for by name, it still has to be on a list
  assert.throws(() => reviewTarget(main, undefined, { by: 'opus' }), /nobody can review/);
});
