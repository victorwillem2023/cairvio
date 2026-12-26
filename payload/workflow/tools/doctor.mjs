#!/usr/bin/env node
// Local diagnostics. No provider calls, package installs or updates.
import './lib/nowindow.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { readConfig } from './lib/config.mjs';
import { onboarding } from './lib/onboarding.mjs';
import { commandsFor } from './lib/capabilities.mjs';
import { readLevels } from './lib/levels.mjs';
import { readModels, resolveRoute, resolveProfile, profileList, STAGES } from './models.mjs';
import { inMode } from './lib/standalone.mjs';

const read = file => readFileSync(file, 'utf8');
const run = (bin, ...args) => spawnSync(bin, args, { encoding: 'utf8', timeout: 30000 });
function check(label, probe, fix, optional = false) {
  try {
    const value = probe();
    if (value) { console.log('OK   ' + label + (value === true ? '' : '  ' + value)); return; }
  } catch (error) { fix += ' (' + error.message + ')'; }
  console.log((optional ? 'NOTE ' : 'FIX  ') + label + '  ' + fix);
  if (!optional) process.exitCode = 1;
}

const record = existsSync('workflow/record') ? read('workflow/record') : '';
const field = key => record.split('\n').find(line => line.startsWith(key + '='))?.slice(key.length + 1).trim();
const minimal = field('profile') === 'minimal';
check('Node ' + process.version, () => Number(process.versions.node.split('.')[0]) >= 24, 'Install Node 24 or newer.');
check('Git project', () => run('git', 'rev-parse', '--show-toplevel').status === 0, 'Run in a Git project.');
check('Kit', () => field('version') && [field('version'), field('profile'), field('lang'), field('modules')].filter(Boolean).join(' / '), 'Re-run the installer from Cairvio.');
check('Settings', () => existsSync('workflow/config/project.json') && readConfig() && true, inMode`Check workflow/config and run npm run config.`);
check('Phase', () => {
  const levels = readLevels(read('workflow/levels.json'));
  if (levels.problems?.length) throw Error(levels.problems.join(', '));
  return levels.phase;
}, inMode`Check workflow/levels.json.`);
check('Gate', () => {
  if (!existsSync('workflow/tools/gate.mjs')) throw Error(inMode`Missing workflow/tools/gate.mjs. Run the installer again.`);
  const scripts = JSON.parse(read('package.json')).scripts;
  const conflicts = commandsFor(minimal).filter(c => c.file === 'workflow/tools/gate.mjs' && scripts?.[c.name] !== c.command);
  if (conflicts.length) throw Error(conflicts.map(c => c.name + ' expected ' + c.command).join(', '));
  return true;
}, 'Cannot confirm Cairvio gate. Check package.json or run the listed command directly.');
function dependencies() {
  const packages = field('packages')?.split(',');
  if (!packages?.length) throw Error('Missing package list in workflow/record. Run the installer again.');
  if (readConfig().checks?.some(c => c.command?.includes('biome') || /\blint\.mjs\b/.test(c.command ?? '')) && !packages.includes('@biomejs/biome')) packages.push('@biomejs/biome');
  // Search project and workspace node_modules, including type-only packages and packages with restricted exports.
  const dirs = createRequire(join(process.cwd(), 'package.json')).resolve.paths('typescript').filter(dir => dir.endsWith('node_modules'));
  const missing = packages.filter(name => !dirs.some(dir => existsSync(join(dir, name, 'package.json'))));
  if (missing.length) throw Error('Missing ' + missing.join(', '));
  const commands = ['tsx', 'tsc', 'knip'];
  if (packages.includes('@biomejs/biome')) commands.push('biome');
  const suffix = process.platform === 'win32' ? '.cmd' : '';
  const absent = commands.filter(name => !dirs.some(dir => existsSync(join(dir, '.bin', name + suffix))));
  if (absent.length) throw Error('Missing npm executables: ' + absent.join(', '));
  return packages.length + ' packages';
}
if (field('lang') === 'ts') check('Dependencies', dependencies, 'Run the npm install command printed by the installer, including dev dependencies.');
if (!minimal) {
  check('GitHub CLI', () => run('gh', '--version').status === 0, 'Install gh to use the board.', true);
  check('Model routes', () => {
    const c = readModels();
    if (!c) return false;
    const prof = resolveProfile(c);
    const eff = prof.effective;
    for (const task of Object.keys(eff.assignments)) resolveRoute(c, { task });
    for (const stage of Object.keys(eff.overrides)) {
      const req = { task: STAGES[stage], stage };
      if (stage === 'independentReview') req.builder = eff.assignments.build;
      resolveRoute(c, req);
    }
    const disabled = [];
    for (const name of profileList(c)) {
      if (name === prof.name) continue;
      try { resolveRoute(c, { task: 'build', profile: name }); } catch (error) { disabled.push(name + ' (' + error.message + ')'); }
    }
    return `${Object.keys(eff.assignments).length} tasks${prof.name ? ` (profile ${prof.name})` : ''}${disabled.length ? '; disabled: ' + disabled.join(', ') : ''}`;
  }, inMode`Check workflow/config/models.json and run npm run models.`);
  check('Agent files', () => {
    const h = readConfig().harness ?? {};
    const enabled = ['claude', h.codex && 'codex', h.gemini && 'antigravity', h.opencode && 'opencode'].filter(Boolean);
    if (field('agent') && !enabled.includes(field('agent'))) throw Error(field('agent') + ' is disabled in project settings');
    if (!existsSync('.claude/skills/setup/SKILL.md')) throw Error('Missing setup skill');
    const result = run(process.execPath, 'workflow/tools/harness.mjs', '--check');
    if (result.status !== 0) throw Error(result.stderr || result.stdout || 'Harness check failed');
    return enabled.map(a => onboarding(a).name).join(', ');
  }, inMode`Check workflow/config/project.json and regenerate with node workflow/tools/harness.mjs.`);
}
check('Local kit version', () => {
  const kit = run('git', 'config', '--local', '--get', 'workflow.kit').stdout?.trim();
  if (!kit || !existsSync(join(kit, 'VERSION'))) return false;
  const version = read(join(kit, 'VERSION')).trim();
  if (version.replace(/^v/, '') !== field('version')?.replace(/^v/, '')) throw Error('local kit ' + version);
  return version;
}, 'Check the local kit path and preview an update with --dry-run.', true);
if (!minimal && !process.exitCode) {
  const { name, activation, command } = onboarding(field('agent'));
  console.log(`In ${name}, start a fresh session. ${activation}First visit? Use ${command('setup')}. After setup, use ${command('next')}.`);
}
