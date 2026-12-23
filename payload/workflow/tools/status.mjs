#!/usr/bin/env node
// Local worktree summary. No network, commits, staging or gate runs.
import './lib/nowindow.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { commandsFor } from './lib/capabilities.mjs';
import { readConfig } from './lib/config.mjs';
import { readLevels } from './lib/levels.mjs';
import { standalone, inMode } from './lib/standalone.mjs';
import { onboarding } from './lib/onboarding.mjs';
import { mainOf, specOf } from './lib/sessionclaims.mjs';
import { gatePassOf, isTreeish, shipPassOf, untrackedInputs } from './lib/shippass.mjs';
import { isApproved } from './lib/endstate.mjs';
import { formatWorkspaceLines, linkedRepos, localLinkDeps, siblingStatus } from './lib/workspace.mjs';

function git(...args) {
  const result = spawnSync('git', ['--no-optional-locks', ...args], { encoding: 'utf8', maxBuffer: 32 << 20 });
  if (result.status !== 0) throw Error(result.error?.message || result.stderr.trim() || 'Git could not read ' + args[0]);
  return result.stdout;
}

function status() {
  const dir = process.cwd();
  const record = !standalone && existsSync('workflow/record') ? readFileSync('workflow/record', 'utf8') : '';
  const field = key => {
    if (standalone) {
      if (key === 'profile') return standalone.profile ?? 'solo';
      if (key === 'version') return standalone.version ?? '';
      if (key === 'agent') return 'claude';
    }
    return record.split('\n').find(line => line.startsWith(key + '='))?.slice(key.length + 1).trim();
  };
  const minimal = field('profile') === 'minimal';
  if (process.argv.includes('--commands')) {
    const scripts = existsSync('package.json') ? (JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {}) : {};
    for (const c of commandsFor(minimal)) {
      if (!standalone && !existsSync(c.file)) continue;
      const run = standalone ? (c.name === 'harness' ? 'cairvio harness --sync' : 'cairvio ' + c.name) : (scripts[c.name] === c.command ? 'npm run ' + c.name : c.command);
      console.log(run.padEnd(36), c.description);
    }
    return;
  }
  const { command } = onboarding(field('agent'));
  const levelsFile = standalone?.levelsFile ?? 'workflow/levels.json';
  const phase = readLevels(existsSync(levelsFile) ? readFileSync(levelsFile, 'utf8') : null).phase;
  const branch = git('branch', '--show-current').trim();
  const label = branch || 'detached at ' + git('rev-parse', '--short', 'HEAD').trim();
  const spec = !minimal && branch && specOf(mainOf(dir), branch, dir);
  const approved = !minimal && branch && git('config', '--default=', '--get', 'branch.' + branch + '.kitApproved').trim();
  const cards = branch && !minimal && git('config', '--default=', '--get', 'branch.' + branch + '.card').trim();
  console.log(`${standalone ? 'Cairvio' : 'Kit'} ${field('version')} / ${field('profile')} / ${phase}`);
  console.log('Branch  ' + label);
  if (!minimal) console.log('Cards   ' + (cards ? cards.split(',').map(n => '#' + n).join(', ') : 'none linked'));
  const rawOpen = spec && /^- Open:[ \t]*(.+)$/mi.exec(spec)?.[1]?.trim();
  const open = rawOpen && !/^(?:none|nothing|n\/a)\.?$/i.test(rawOpen) ? rawOpen : '';
  const specDir = standalone?.specDir ?? 'workflow/specs';
  if (approved) console.log('Plan    approved (' + approved + (cards ? ', on card ' + cards.split(',').map(n => '#' + n).join(', ') : '') + ')');
  else if (spec) console.log('Spec    ' + specDir + '/' + branch + '.md (' + (isApproved(spec) ? 'approved' : 'approval pending') + ')');
  if (open) console.log('Open    ' + open);

  const rows = git('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all').split('\0').filter(line => line && !/^\?\? node_modules\/?$/.test(line));
  const untracked = rows.filter(line => line.startsWith('??')).length;
  const staged = rows.filter(line => ![' ', '?'].includes(line[0])).length;
  const unstaged = rows.filter(line => ![' ', '?'].includes(line[1])).length;
  const conflicts = rows.some(line => /^(?:UU|AA|DD|AU|UA|DU|UD) /.test(line));
  console.log(`Changes ${staged} staged, ${unstaged} unstaged, ${untracked} untracked`);
  for (const row of rows.slice(0, 5)) console.log('  ' + row.replace(/[\r\n]/g, ' '));
  if (rows.length > 5) console.log('  ... and ' + (rows.length - 5) + ' more');
  const matches = tree => !untracked && !conflicts && isTreeish(dir, tree) && !git('diff', '--name-only', '-z', tree, '--');
  const quick = gatePassOf(dir)?.split(' ');
  const same = quick && matches(quick[0]) && quick.at(-1) === untrackedInputs(dir);
  console.log('Gate record  ' + (!quick ? 'no recorded pass' : same ? 'files match last non-ship pass' : 'previous pass unconfirmed'));
  const pass = !minimal && shipPassOf(dir);
  const current = pass && matches(pass);
  if (!minimal) console.log('Ship gate  ' + (!pass ? 'no recorded pass' : current ? 'Git files match recorded pass' : 'previous pass unconfirmed'));
  const next = conflicts ? 'Resolve Git conflicts first.'
    : minimal ? inMode`Run node workflow/tools/gate.mjs.`
    : !approved && spec && !isApproved(spec) ? 'Review the spec with the owner before building.'
    : open ? 'Review the open items in the spec.'
    : current ? 'Review the result with the owner before finishing.'
    : approved ? 'Review the approved plan and outstanding work before continuing.'
    : spec ? 'Review the spec and outstanding work before continuing.'
    : rows.length ? 'Review local changes with git status.'
    : 'Use ' + command('next') + ' to choose a card.';
  console.log('Next    ' + next);
  const appPkg = existsSync('package.json') ? (() => { try { return JSON.parse(readFileSync('package.json', 'utf8')); } catch { return null; } })() : null;
  const links = localLinkDeps(appPkg);
  if (links.length) console.log('Links   LOCAL LINK active: ' + links.map((l) => `${l.dep} -> ${l.spec}`).join(', ') + ' (unlink before finishing)');
  const root = mainOf(dir);
  const repos = linkedRepos(readConfig(root), root);
  if (repos.length) {
    const runGit = (cwd, ...args) => {
      const r = spawnSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', windowsHide: true });
      return r.status === 0 ? r.stdout.trim() : null;
    };
    const kitVer = field('version');
    const statuses = repos.map((entry) => siblingStatus(entry, { appPkg, appKitVersion: kitVer, runGit }));
    for (const line of formatWorkspaceLines(statuses)) console.log(line);
  }
}
try { status(); } catch (error) { console.error('Status unavailable: ' + error.message); process.exitCode = 1; }
