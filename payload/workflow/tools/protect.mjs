#!/usr/bin/env node
// Protects the default branch in two places, so a force push or a deleted branch cannot happen by accident (an agent's, or yours):
//   node workflow/tools/protect.mjs           the guard on this computer (a git pre-push hook) and the rule on GitHub
//   node workflow/tools/protect.mjs --local   only the guard on this computer
//   node workflow/tools/protect.mjs --check   say what is in place; changes nothing
//   node workflow/tools/protect.mjs --json    structured status output (works with --check, --local, or default apply)
// The GitHub rule needs gh, admin rights, and a public repository or a paid plan; when GitHub refuses, the local guard still works.
// A hook that is already there and is not ours is left alone and named.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { cmd, inMode } from './lib/standalone.mjs';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { checksOf, githubRepoFromUrl, hookGuardsBranch, hookText, isCairvioHook, needsApproval, protectStatus, repoName, ruleset, verdict } from './lib/protect.mjs';
import { ghRun } from './lib/gh.mjs';
import { pullsOf } from './lib/pulls.mjs';
import { readConfig } from './lib/config.mjs';
import { MAIN } from './lib/branch.mjs';

const args = process.argv.slice(2);
const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true }).trim();
// the hooks folder is shared by every session folder of this repository
const hook = join(resolve(root, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim()), 'hooks', 'pre-push');
const flow = (() => { try { return readConfig(root).session?.flow === 'pr' ? 'pr' : 'direct'; } catch { return 'direct'; } })();
const readHook = () => (existsSync(hook) ? readFileSync(hook, 'utf8') : null);
const ours = (text) => isCairvioHook(text);
const gh = (a, input) => ghRun(a, input); // lib/gh.mjs: no shell, gh's Windows place, WORKFLOW_GH in tests

function parseRulesets(stdout) {
  try {
    const parsed = JSON.parse(stdout || '[]');
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hostOf(originUrl) {
  if (!originUrl) return 'github';
  if (pullsOf(root).mainGuard) return 'gitlab';
  return githubRepoFromUrl(originUrl) ? 'github' : 'other';
}

function inspectLocal() {
  const existing = readHook();
  if (existing === null) return { state: 'off', line: `this computer: no guard (run: ${cmd('protect')})`, detail: `Not set up yet. A force-push or delete could still overwrite ${MAIN}.` };
  if (!ours(existing)) return { state: 'other', line: inMode`this computer: not set. ${hook} is someone else's hook; add the guard to it by hand (node workflow/tools/protect.mjs --print-hook)`, detail: 'You already have your own push hook here, so Cairvio left it alone.' };
  if (!hookGuardsBranch(existing, MAIN)) return { state: 'off', line: `this computer: guard does not cover ${MAIN} yet (run: ${cmd('protect')})`, detail: `The push hook on this computer doesn't guard ${MAIN} yet.` };
  const detail = flow === 'pr' ? `Blocks direct pushes, force-pushes, and deleting ${MAIN} from this computer.` : `Blocks force-pushes and deleting ${MAIN} from this computer.`;
  return { state: 'on', line: 'this computer: the guard is in place', detail };
}

function applyLocal() {
  const existing = readHook();
  if (existing !== null && !ours(existing)) return { state: 'other', line: inMode`this computer: not set. ${hook} is someone else's hook; add the guard to it by hand (node workflow/tools/protect.mjs --print-hook)`, detail: 'You already have your own push hook here, so Cairvio left it alone.' };
  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, hookText(flow, MAIN));
  chmodSync(hook, 0o755);
  const line = flow === 'pr' ? `this computer: a direct push to ${MAIN} is refused (git hook pre-push)` : `this computer: a push that deletes or rewrites ${MAIN} is refused (git hook pre-push)`;
  const detail = flow === 'pr' ? `Blocks direct pushes, force-pushes, and deleting ${MAIN} from this computer.` : `Blocks force-pushes and deleting ${MAIN} from this computer.`;
  return { state: 'on', line, detail };
}

function remoteGuard(check) {
  const originUrl = git('-C', root, 'remote', 'get-url', 'origin');
  const { mainGuard } = pullsOf(root);
  if (mainGuard) {
    const line = mainGuard();
    const state = /is protected already/.test(line) ? 'on' : /not protected|can be rewritten/.test(line) ? 'off' : 'unavailable';
    return { state, host: 'gitlab', line, detail: line.replace(/^GitLab:\s*/, '') };
  }
  const config = (() => { try { return readConfig(root); } catch { return {}; } })();
  const repo = repoName(config.board, originUrl);
  if (!repo) {
    const detail = originUrl ? 'Automatic rules on this git server aren’t set up here; the guard on this computer still works.' : 'This project is only on this computer. Connect it to GitHub to protect it there too.';
    return { state: originUrl ? 'unavailable' : 'no-remote', host: originUrl ? 'other' : 'github', line: `GitHub: ${detail}`, detail };
  }
  const team = needsApproval(config);
  const { gate } = checksOf((...a) => git('-C', root, ...a), 'HEAD');
  const rule = ruleset(flow, team, gate);
  const path = `repos/${repo}/rulesets`;
  const list = gh(['api', path]);
  if (list.error) {
    const line = 'GitHub: not set. gh is not installed (https://cli.github.com), then: gh auth login';
    return { state: 'unavailable', host: 'github', line, detail: 'Install GitHub’s command line (gh) and run "gh auth login" to protect it on GitHub too.' };
  }
  const rules = list.status === 0 ? parseRulesets(list.stdout) : null;
  if (list.status === 0 && rules === null) {
    const line = 'GitHub: not set (unexpected answer from gh)';
    return { state: 'unavailable', host: 'github', line, detail: 'GitHub returned an unreadable response.' };
  }
  if (rules?.some((r) => r?.name === rule.name && r?.enforcement === 'active')) {
    const line = `GitHub: ${MAIN} is protected already`;
    const detail = flow === 'pr' ? `Blocks force-pushes and deleting ${MAIN}, and requires ${gate ? 'passing checks and ' : ''}a pull request${team ? ' with approval' : ''}.` : `Blocks force-pushes and deleting ${MAIN} on GitHub.`;
    return { state: 'on', host: 'github', line, detail };
  }
  if (check) {
    if (list.status === 0) return { state: 'off', host: 'github', line: `GitHub: ${MAIN} is not protected (run: ${cmd('protect')})`, detail: `GitHub does not protect ${MAIN} yet.` };
    const v = verdict(list.status, list.stdout + list.stderr, MAIN);
    return { state: 'unavailable', host: 'github', line: v.line, detail: v.line.replace(/^GitHub:\s*/, '') };
  }
  const made = gh(['api', '-X', 'POST', path, '--input', '-'], JSON.stringify(rule));
  if (made.status === 0) {
    const line = flow === 'pr' && team ? `GitHub: ${MAIN} requires ${gate ? 'a passing gate and ' : ''}one approval. New commits dismiss stale approvals.` : verdict(0, '', MAIN).line;
    const detail = flow === 'pr' ? `Blocks force-pushes and deleting ${MAIN}, and requires ${gate ? 'passing checks and ' : ''}a pull request${team ? ' with approval' : ''}.` : `Blocks force-pushes and deleting ${MAIN} on GitHub.`;
    return { state: 'on', host: 'github', line, detail };
  }
  const v = verdict(made.status, made.stdout + made.stderr, MAIN);
  return { state: 'unavailable', host: 'github', line: v.line, detail: v.line.replace(/^GitHub:\s*/, '') };
}

const asJson = args.includes('--json');
const checkOnly = args.includes('--check');
const localOnly = args.includes('--local');

if (args.includes('--print-hook')) process.stdout.write(hookText(flow, MAIN));
else if (checkOnly) {
  const loc = inspectLocal(), rem = remoteGuard(true);
  if (asJson) console.log(JSON.stringify(protectStatus({ branch: MAIN, flow, local: loc.state, remote: rem.state, host: rem.host, localDetail: loc.detail, remoteDetail: rem.detail })));
  else console.log([loc.line, rem.line].join('\n'));
} else {
  const loc = applyLocal(), rem = localOnly ? null : remoteGuard(false);
  if (asJson) {
    const originUrl = git('-C', root, 'remote', 'get-url', 'origin');
    const checked = rem ?? { state: originUrl ? 'unavailable' : 'no-remote', host: hostOf(originUrl), detail: 'Only this computer was updated.' };
    console.log(JSON.stringify(protectStatus({ branch: MAIN, flow, local: loc.state, remote: checked.state, host: checked.host, localDetail: loc.detail, remoteDetail: checked.detail })));
  } else {
    console.log([loc.line, ...(rem ? [rem.line] : [])].join('\n'));
  }
}
