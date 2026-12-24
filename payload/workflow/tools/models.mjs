// Resolve workflow roles without launching a provider or changing an active chat.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readLevels, PRESETS, needs } from './lib/levels.mjs';
import { changeSize, over } from './lib/reviewdue.mjs';
import { parseNumstat } from './lib/shipped.mjs';
import { readConfig } from './lib/config.mjs';
import { sensitiveFiles } from './lib/signoff.mjs';
import { matchesAny } from './lib/glob.mjs';
import { join } from 'node:path';
import { standalone } from './lib/standalone.mjs';
import {
  FILE, STAGES, validate, chooseProfile, effectiveConfig, resolveProfile, retryPolicy, localCodingPolicy,
  EFFORTS, EFFORT_RANK, TRIGGERS, requireValid, isObject,
} from './lib/modelconfig.mjs';
import { resolve, resolveRoute, agentOf, fieldPath, hostModelRef, preflightDispatch, profileList } from './lib/modelroute.mjs';

const file = FILE;
const stages = STAGES;
const id = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;

export {
  validate, chooseProfile, effectiveConfig, resolveProfile, retryPolicy, localCodingPolicy, resolve, resolveRoute, agentOf,
  fieldPath, hostModelRef, preflightDispatch, profileList, EFFORTS, EFFORT_RANK, TRIGGERS, STAGES,
};

export function readModels(root = '.') {
  const path = join(root, file);
  if (existsSync(path)) {
    try { return validate(JSON.parse(readFileSync(path, 'utf8'))); }
    catch (error) { throw new Error(file + ' - ' + error.message); }
  }
  if (!standalone?.home) return null;
  const userFile = join(standalone.home, 'config.json');
  if (!existsSync(userFile)) return null;
  let userDoc;
  try { userDoc = JSON.parse(readFileSync(userFile, 'utf8')); }
  catch (error) { throw new Error('~/.cairvio/config.json - ' + error.message); }
  if (!userDoc?.models || !Object.keys(userDoc.models).length) return null;
  const raw = {
    models: userDoc.models,
    assignments: userDoc.assignments ?? {},
    overrides: userDoc.overrides ?? {},
    ...(userDoc.defaultProfile ? { defaultProfile: userDoc.defaultProfile } : {}),
    ...(userDoc.profiles && Object.keys(userDoc.profiles).length ? { profiles: userDoc.profiles } : {}),
    ...(userDoc.retry ? { retry: userDoc.retry } : {}),
    ...(userDoc.localCoding ? { localCoding: userDoc.localCoding } : {}),
  };
  try { return validate(raw); }
  catch (error) { throw new Error('~/.cairvio/config.json - ' + error.message); }
}

export function buildStage(levels, size, effort, { attempts = 0, sensitive = [] } = {}) {
  if (attempts >= 2 || sensitive.length) return 'complexBuild';
  const at = levels.reviewAtSet ? levels.reviewAt : levels.reviewAt ?? PRESETS.prototype.reviewAt;
  return over(size, at) || (effort && needs(levels.process.spec, effort)) ? 'complexBuild' : undefined;
}

function autoStage(effort, attempts, projectLevels) {
  const levels = projectLevels ?? readLevels(readFileSync('workflow/levels.json', 'utf8'));
  const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
  const head = git('rev-parse', '--verify', 'HEAD').status === 0;
  const diff = git('diff', '--numstat', ...(head ? ['HEAD'] : ['--cached']));
  requireValid(diff.status === 0, diff.stderr || 'Cannot measure build size');
  const paths = readConfig().sensitive?.paths ?? [];
  let sensitive = [];
  if (paths.length) {
    const changed = git('diff', '--name-only', '--no-renames', '-z', ...(head ? ['HEAD'] : ['--cached']));
    const added = git('ls-files', '--others', '--exclude-standard', '-z');
    requireValid(changed.status === 0 && added.status === 0, 'Cannot check sensitive paths');
    sensitive = sensitiveFiles((changed.stdout + added.stdout).split('\0').filter(Boolean), paths, matchesAny);
  }
  const stage = buildStage(levels, changeSize(parseNumstat(diff.stdout)), effort, { attempts, sensitive });
  if (sensitive.length) console.log('Complex build recommended for changes under sensitive paths.');
  else if (attempts >= 2) console.log('Complex build recommended after ' + attempts + ' failed attempts.');
  return stage;
}

export function providerModels(run = spawnSync) {
  const win = process.platform === 'win32';
  const result = run(win ? 'cmd.exe' : 'opencode', win ? ['/d', '/c', 'opencode models'] : ['models'], { encoding: 'utf8', timeout: 15000 });
  requireValid(result.status === 0, 'Cannot list OpenCode models. Run opencode models or supply available=<ids>.');
  const ids = result.stdout.split(/\s+/).filter(name => id.test(name) && name.includes('/'));
  requireValid(ids.length, 'OpenCode returned no provider/model IDs');
  return new Set(ids);
}

function parseOptions(task, options, config, profile) {
  let stage, builder, available, effort, attempts, kind, json = false;
  for (let i = 0; i < options.length; i++) {
    const option = options[i];
    if (option.startsWith('builder=') && !builder && option.length > 8) builder = option.slice(8);
    else if (option === '--opencode' && !available) available = providerModels();
    else if (/^available=[^,]+(,[^,]+)*$/.test(option) && !available) available = new Set(option.slice(10).split(','));
    else if (option === '--json' && !json) json = true;
    else if (option === '--profile') {
      const value = options[++i];
      requireValid(value && !value.startsWith('--'), '--profile needs a profile name');
      profile = value;
    } else if (option.startsWith('--profile=') && option.length > 10) profile = option.slice(10);
    else if (task === 'build' && !effort && /^effort=(small|medium|large)$/.test(option)) effort = option.slice(7);
    else if (task === 'build' && attempts === undefined && /^attempts=\d{1,4}$/.test(option)) attempts = Number(option.slice(9));
    else if (task === 'build' && !kind && /^kind=(code|creative)$/.test(option)) kind = option.slice(5);
    else if (!stage && Object.hasOwn(stages, option)) stage = option;
    else throw new Error('Unknown option ' + option);
  }
  return { stage, builder, available, effort, attempts, kind, json, profile };
}

function previewLine(key, mode, pick, available) {
  const binding = pick.agent === 'pi' ? pick.pi : pick.opencode;
  const shown = available?.has(binding) ? binding : pick.model;
  return '/' + key + ' ' + shown + ' ' + pick.effort + ' (' + pick.role + ', ' + pick.reason + ')';
}
function routeJson(pick) {
  const host = hostModelRef(pick);
  return {
    task: pick.task, stage: pick.stage, role: pick.role, roleField: pick.roleField, preferredRole: pick.preferredRole,
    fallbackFrom: pick.fallbackFrom, model: pick.model, modelIdentity: pick.modelIdentity, provider: pick.provider ?? null,
    ...(pick.pi ? { pi: pick.pi } : {}), opencode: pick.opencode ?? null, hostId: host.ok && ['opencode', 'pi'].includes(host.host) ? host.ref : (pick.opencode ?? pick.model),
    agent: pick.agent ?? null, local: pick.local, available: pick.available, availabilityEvidence: pick.availabilityEvidence,
    effort: pick.effort, requestedEffort: pick.requestedEffort, effectiveEffort: pick.effectiveEffort, effortCeiling: pick.effortCeiling ?? null,
    hostVariant: pick.hostVariant ?? null, outputCap: pick.outputCap ?? null, outputCapReason: pick.outputCapReason,
    contextTokens: pick.contextTokens ?? null, timeoutSeconds: pick.timeoutSeconds ?? null, reason: pick.reason,
  };
}

function profileRoutes(config, name, available) {
  const prof = resolveProfile(config, name);
  const eff = prof.effective;
  const routes = [];
  const show = (task, stage) => {
    try {
      const pick = resolveRoute(config, { task, stage, available, profile: name, ...(stage === 'independentReview' && eff.assignments.build ? { builder: eff.assignments.build } : {}) });
      routes.push({ ...routeJson(pick), profile: name, configDigest: prof.digest });
    } catch (error) {
      routes.push({
        task, stage: stage ?? null, profile: name, configDigest: prof.digest, error: error.message,
        fieldPath: fieldPath(config, name, stage ? 'overrides' : 'assignments', stage || task), disabled: true,
      });
    }
  };
  for (const task of Object.keys(eff.assignments)) show(task, undefined);
  for (const stage of Object.keys(eff.overrides)) show(stages[stage], stage);
  return routes;
}
function printProfileRoutes(name, routes, isDefault) {
  console.log(`profile ${name}${isDefault ? ' (default)' : ''}`);
  for (const r of routes) {
    const where = r.stage ? `${r.task} ${r.stage}` : r.task;
    if (r.error) { console.log(`  ${where}: disabled (${r.fieldPath}) - ${r.error}`); continue; }
    const loc = r.local ? 'local' : 'remote';
    const host = r.hostId ?? r.model;
    console.log(`  ${where} -> ${r.role}  ${host}  ${loc}  effort=${r.effort}${r.hostVariant ? '#' + r.hostVariant : ''}  cap=${r.outputCap ?? 'provider'}  timeout=${r.timeoutSeconds ?? 'role'}s  ${r.available ? 'available' : 'unavailable'}`);
  }
}
function profilesOutput(config, available, json) {
  const names = profileList(config);
  if (!names.length) {
    const routes = profileRoutes(config, undefined, available);
    if (json) { console.log(JSON.stringify({ version: 1, defaultProfile: null, profiles: [{ name: null, default: true, routes }] }, null, 2)); return; }
    printProfileRoutes('legacy', routes, true);
    return;
  }
  const profiles = names.map((name) => ({ name, default: name === config.defaultProfile, routes: profileRoutes(config, name, available) }));
  if (json) { console.log(JSON.stringify({ version: 1, defaultProfile: config.defaultProfile, profiles }, null, 2)); return; }
  for (const p of profiles) printProfileRoutes(p.name, p.routes, p.default);
}

export function runModelsCli(config, args, { levels } = {}) {
  const [name, ...rest] = args;
  const task = name?.replace(/^\//, '');
  const opts = parseOptions(task === 'profiles' ? undefined : task, rest, config, undefined);
  const profile = opts.profile;
  if (profile !== undefined) chooseProfile(config, profile);
  if (task === 'profiles') { profilesOutput(config, opts.available, opts.json); return; }
  const resolved = resolveProfile(config, profile);
  const eff = resolved.effective;
  let stage = opts.stage;
  let { builder, available, effort, attempts, kind } = opts;
  // screens, pictures, music and stories go to the model the owner picked for them, and to the one for code when they picked none
  const creative = kind === 'creative' && Object.hasOwn(eff.assignments, 'ui');
  requireValid(!(kind === 'creative' && stage), 'kind=creative takes no stage');
  if (task === 'build' && !creative && !stage && Object.hasOwn(eff.overrides, 'complexBuild')) stage = autoStage(effort, attempts, levels);
  const results = [];
  function show(key, mode) {
    if (!task && mode === 'independentReview') {
      if (opts.json) { results.push({ task: key, stage: mode, preview: '/review independentReview builder=<actual model or role> (' + eff.overrides[mode] + ')' }); return; }
      console.log('/review independentReview builder=<actual model or role> (' + eff.overrides[mode] + ')');
      return;
    }
    const pick = resolveRoute(config, { task: key, stage: mode, builder, available, profile, writing: creative });
    if (opts.json) results.push({ ...routeJson(pick), profile: resolved.name, profileSource: resolved.source, configDigest: resolved.digest });
    else console.log(previewLine(key, mode, pick, available));
  }
  const tasks = creative ? ['ui'] : task ? [task] : Object.keys(eff.assignments);
  for (const key of tasks) {
    show(key, stage);
    if (!task) for (const mode of Object.keys(eff.overrides)) if (stages[mode] === key) show(key, mode);
  }
  if (creative && (effort || attempts) && !opts.json) console.log('Creative work has one model: effort and attempts do not change it.');
  if (task === 'build' && !kind && !opts.json && Object.hasOwn(eff.assignments, 'ui')) {
    const of = (key) => { const p = resolveRoute(config, { task: key, available, profile, writing: true }); return hostModelRef(p).ref ?? p.model; };
    try { const ui = of('ui'); if (ui !== of('build')) console.log('For screens, pictures, music or stories: ' + ui + ' (build kind=creative)'); }
    catch (error) { console.log('For screens, pictures, music or stories (build kind=creative): ' + error.message); }
  }
  if (opts.json) console.log(JSON.stringify({ version: 1, profile: resolved.name ?? null, profileSource: resolved.source, configDigest: resolved.digest, results }, null, 2));
}

function main(args) {
  const config = readModels();
  requireValid(config, 'Missing ' + file);
  runModelsCli(config, args);
}

if (import.meta.main) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
