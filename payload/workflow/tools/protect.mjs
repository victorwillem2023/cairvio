#!/usr/bin/env node
// Protects main in two places, so a force push or a deleted branch cannot happen by accident (an agent's, or yours):
//   node workflow/tools/protect.mjs           the guard on this computer (a git pre-push hook) and the rule on GitHub
//   node workflow/tools/protect.mjs --local   only the guard on this computer
//   node workflow/tools/protect.mjs --check   say what is in place; changes nothing
// The GitHub rule needs gh, admin rights, and a public repository or a paid plan; when GitHub refuses, the local guard still works.
// A hook that is already there and is not ours is left alone and named.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { cmd, inMode } from './lib/standalone.mjs';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checksOf, needsApproval, ruleset, verdict, hookText, repoName } from './lib/protect.mjs';
import { ghRun } from './lib/gh.mjs';
import { pullsOf } from './lib/pulls.mjs';
import { readConfig } from './lib/config.mjs';
import { MAIN } from './lib/branch.mjs';

const args = process.argv.slice(2);
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
// the hooks folder is shared by every session folder of this repository
const hook = join(resolve(root, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()), 'hooks', 'pre-push');
const flow = (() => { try { return readConfig(root).session?.flow; } catch { return undefined; } })();
const ours = () => existsSync(hook) && readFileSync(hook, 'utf8').includes('workflow/tools/protect.mjs');
const gh = (a, input) => ghRun(a, input); // lib/gh.mjs: no shell, gh's Windows place, WORKFLOW_GH in tests

function local() {
  if (existsSync(hook) && !ours()) return inMode`this computer: not set. ${hook} is someone else's hook; add the guard to it by hand (node workflow/tools/protect.mjs --print-hook)`;
  writeFileSync(hook, hookText(flow, MAIN));
  chmodSync(hook, 0o755);
  return flow === 'pr' ? 'this computer: a direct push to main is refused (git hook pre-push)' : 'this computer: a push that deletes or rewrites main is refused (git hook pre-push)';
}

function github(check) {
  const { mainGuard } = pullsOf(root);
  if (mainGuard) return mainGuard();
  const config = readConfig(root), { board } = config, team = needsApproval(config);
  const { gate } = checksOf((...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8' }); } catch { return ''; } }, 'HEAD');
  const rule = ruleset(flow, team, gate);
  const path = `repos/${repoName(board)}/rulesets`;
  const list = gh(['api', path]);
  if (list.error) return 'GitHub: not set. gh is not installed (https://cli.github.com), then: gh auth login';
  if (list.status === 0 && JSON.parse(list.stdout || '[]').some((r) => r.name === rule.name && r.enforcement === 'active')) return 'GitHub: main is protected already';
  if (check) return list.status === 0 ? `GitHub: main is not protected (run: ${cmd('protect')})` : verdict(list.status, list.stdout + list.stderr).line;
  const made = gh(['api', '-X', 'POST', path, '--input', '-'], JSON.stringify(rule));
  if (made.status === 0 && flow === 'pr' && team) return `GitHub: main requires ${gate ? 'a passing gate and ' : ''}one approval. New commits dismiss stale approvals.`;
  return verdict(made.status, made.stdout + made.stderr).line;
}

if (args.includes('--print-hook')) process.stdout.write(hookText(flow, MAIN));
else if (args.includes('--check')) console.log([ours() ? 'this computer: the guard is in place' : `this computer: no guard (run: ${cmd('protect')})`, github(true)].join('\n'));
else console.log([local(), ...(args.includes('--local') ? [] : [github(false)])].join('\n'));
