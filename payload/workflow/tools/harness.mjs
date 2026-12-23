#!/usr/bin/env node
// Writes what other coding agents need to run the skills in .claude/skills (see lib/harness.mjs).
//   node workflow/tools/harness.mjs           writes .opencode/commands/<skill>.md, .opencode/plugins/stop-points.js,
//                                             .agents/skills.json and .agents/hooks.json (replaced each time: they are generated),
//                                             and opencode.jsonc, GEMINI.md (and AGENTS.md when agentsMd or codex is enabled) only when
//                                             missing (yours to edit). AGENTS.md is opt-in: OpenCode reads it instead of CLAUDE.md.
//   node workflow/tools/harness.mjs --check   says which generated files are missing or out of date, writes nothing (exit 1 when any)
// Settings: the "harness" block of workflow/config/project.json: { "opencode": { model, cheapModel, smallModel, exploreModel } | false,
// "gemini": true | false, "private": [".env", "data/"], "agentsMd": false }. No "harness" block: OpenCode and Gemini on with defaults.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { addMissingRules, agentsMd, claudeShim, commandFile, geminiMd, mergeAgyHooks, mergeAgySkills, modelsFromRouting, OPENCODE_PLUGIN, opencodeConfig } from './lib/harness.mjs';
import { isRulesShim, rulesFileOf } from './lib/agents.mjs';
import { codexFiles, codexHooks, managedFiles } from './lib/codex.mjs';
import { readModels, resolveRoute, effectiveConfig, hostModelRef } from './models.mjs';
import { readConfig, writeConfig } from './lib/config.mjs';
import { inMode } from './lib/standalone.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
process.chdir(root);
let config = readConfig();
if (process.argv.includes('--migrate-agents-md')) {
  if (!existsSync('CLAUDE.md')) { console.error('harness: no CLAUDE.md found to migrate.'); process.exit(1); }
  const claudeText = readFileSync('CLAUDE.md', 'utf8');
  const agentsText = existsSync('AGENTS.md') ? readFileSync('AGENTS.md', 'utf8') : '';
  if (isRulesShim(claudeText)) {
    if (agentsText.trim() && !isRulesShim(agentsText)) {
      console.log('harness: AGENTS.md is already canonical.');
    } else {
      console.error('harness: CLAUDE.md is already a shim and AGENTS.md is missing or empty.');
      process.exit(1);
    }
  } else {
    if (agentsText.trim() && !isRulesShim(agentsText)) {
      console.error('harness: AGENTS.md already has its own content; merge CLAUDE.md into AGENTS.md by hand.'); process.exit(1);
    }
    const project = config.name ?? 'This project';
    writeFileSync('AGENTS.md', claudeText);
    writeFileSync('CLAUDE.md', claudeShim(project));
    if (existsSync('GEMINI.md')) {
      const g = readFileSync('GEMINI.md', 'utf8');
      const nextG = g.replaceAll('@[CLAUDE.md](CLAUDE.md)', '@[AGENTS.md](AGENTS.md)').replace('Follow all rules in `CLAUDE.md`', 'Follow all rules in `AGENTS.md`');
      if (nextG !== g) writeFileSync('GEMINI.md', nextG);
    }
    const nextCfg = { ...config, harness: { ...(config.harness ?? {}), agentsMd: true } };
    if (typeof config.budget?.['CLAUDE.md'] === 'number' && (!(config.budget?.['AGENTS.md'] >= config.budget['CLAUDE.md']))) {
      nextCfg.budget = { ...(config.budget ?? {}), 'AGENTS.md': config.budget['CLAUDE.md'] };
    }
    if (Array.isArray(config.docs?.include) && !config.docs.include.includes('AGENTS.md')) {
      nextCfg.docs = { ...config.docs, include: [...config.docs.include, 'AGENTS.md'] };
    }
    writeConfig('.', nextCfg);
    config = readConfig();
    console.log('harness: migrated canonical rules from CLAUDE.md to AGENTS.md (CLAUDE.md is now an @AGENTS.md shim).');
  }
}
const rulesFile = rulesFileOf('.');
const routing = readModels();
function commandModel(name) {
  if (!routing) return {};
  const eff = effectiveConfig(routing);
  if (!Object.hasOwn(eff.assignments, name)) return {};
  // The actual builder is only known at review time.
  if (eff.assignments[name] === 'opposite') return {};
  const pick = resolveRoute(routing, { task: name });
  if (!pick.opencode) return {};
  const host = hostModelRef(pick);
  if (!host.ok) console.warn('harness: ' + host.reason + '; using the base model ID for /' + name);
  return { commandModel: host.ok && host.host === 'opencode' ? host.ref : pick.opencode };
}
const hasConfigDir = existsSync(join('workflow', 'config', 'project.json'));
const h = config.harness ?? {};
const check = process.argv.includes('--check');
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const same = (a, b) => a !== null && a.replace(/\r\n/g, '\n') === b;
const stale = [];
const manual = [];
const sync = (file, want) => {
  if (same(read(file), want)) return;
  stale.push(file);
  if (!check) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, want); }
};
const syncMerge = (file, mergeFn) => {
  const r = mergeFn(read(file));
  if (r.manual) { stale.push(file); manual.push(`${file} is not valid JSON: add the kit's entry by hand`); return; }
  if (!r.changed) return;
  stale.push(file);
  if (!check) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, r.text); }
};

// `null` in workflow/config/project.json deletes the key via withDefaults; legacy workflow/config.json with no harness block keeps OpenCode on
const ocOn = (hasConfigDir ? config.harness != null && h.opencode !== undefined : true) && h.opencode !== false;
const agyOn = h.gemini === true;
const codexOn = h.codex === true;
const wantAgents = codexOn || h.agentsMd === true;
if (!ocOn && !agyOn && !wantAgents) { console.log(inMode`harness: all agents are off in workflow/config/project.json`); process.exit(0); }
const skillsDir = join('.claude', 'skills');
const skills = existsSync(skillsDir) ? readdirSync(skillsDir).filter((n) => existsSync(join(skillsDir, n, 'SKILL.md'))).sort() : [];
// Switching agents can reapply an existing project model over Orca's selection.
const ocModels = { useChatModel: true, ...modelsFromRouting(routing), ...(typeof h.opencode === 'object' && h.opencode ? h.opencode : {}) };
// the stop points for OpenCode and Antigravity, and OpenCode's commands (only with skills: the minimal profile has no flow)
if (ocOn) {
  if (skills.length) sync(join('.opencode', 'plugins', 'stop-points.js'), OPENCODE_PLUGIN);
  for (const name of skills) {
    const cfg = ocModels.useChatModel ? ocModels : { ...ocModels, ...commandModel(name) };
    const skill = readFileSync(join(skillsDir, name, 'SKILL.md'), 'utf8');
    sync(join('.opencode', 'commands', `${name}.md`), commandFile(name, skill, cfg, rulesFile));
  }
}
if (agyOn && skills.length) {
  syncMerge(join('.agents', 'skills.json'), mergeAgySkills);
  syncMerge(join('.agents', 'hooks.json'), mergeAgyHooks);
}
const codexReady = codexOn && skills.length > 0 && existsSync('workflow/scripts/stop-points.mjs');
if (codexOn && !codexReady) console.warn('harness: Codex skills and hooks require an installed workflow with stop points. Skipping them.');
if (codexReady) syncCodex();
function syncCodex() {
  const files = codexFiles(skills, read, routing, rulesFile);
  const owned = new Set(managedFiles('.'));
  const hooks = '.codex/hooks.json';
  try {
    const config = JSON.parse(read(hooks) ?? '{}');
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('expected a JSON object');
    const before = JSON.stringify(config);
    if (JSON.stringify(codexHooks(config)) !== before) sync(hooks, JSON.stringify(config, null, 2) + '\n');
  } catch (error) {
    console.error('harness: could not configure ' + hooks + '. Check its JSON and hook groups. ' + error.message);
    process.exitCode = 1;
  }
  for (const [file, content] of files) {
    if (existsSync(file) && !owned.has(file)) {
      console.error('harness: kept conflicting project file ' + file);
      process.exitCode = 1;
    } else sync(file, content);
  }
  for (const file of owned) if (!files.has(file)) {
    stale.push(file);
    if (!check) unlinkSync(file);
  }
  if (check && existsSync('CLAUDE.md') && !existsSync('AGENTS.md')) stale.push('AGENTS.md');
}
const parts = [codexReady && 'ChatGPT (Codex) skills + agents + hooks', ocOn && `${skills.length} OpenCode commands`, agyOn && skills.length && 'Antigravity skills + hooks'].filter(Boolean).join(', ') || 'nothing to generate';
if (check) {
  if (stale.length) { console.log(inMode`harness: out of date (npm run harness rewrites them): ${stale.join(', ')}`); process.exit(1); }
  if (process.exitCode) process.exit(process.exitCode);
  console.log(`harness: ${parts}, all current`);
  process.exit(0);
}
const made = [...manual];
if (ocOn) {
  // Claude Code's rules as it sees them: the tracked settings.json (the kit's, since 3.3) and the person's settings.local.json
  const claudeFiles = ['settings.json', 'settings.local.json'].map((f) => JSON.parse(read(join('.claude', f)) ?? '{}'));
  const claudeSettings = { permissions: Object.fromEntries(['allow', 'deny', 'ask'].map((k) => [k, [...new Set(claudeFiles.flatMap((s) => s.permissions?.[k] ?? []))]])) };
  if (existsSync('opencode.jsonc')) {
    // written earlier: add the shell rules Claude Code's settings gained since (a new allow, a deny that keeps the push guard)
    const r = addMissingRules(read('opencode.jsonc'), claudeSettings);
    if (r.added.length) { writeFileSync('opencode.jsonc', r.text); made.push(`opencode.jsonc +${r.added.length} rules (${r.added.join(', ')})`); }
    if (r.manual.length) made.push(`opencode.jsonc is not in the kit's shape: add by hand ${r.manual.join(', ')}`);
  }
  if (!existsSync('opencode.jsonc') && !existsSync('opencode.json')) {
    writeFileSync('opencode.jsonc', opencodeConfig({ project: config.name ?? 'this project', cfg: ocModels, claudeSettings, private: h.private ?? ['.env'] }));
    made.push('opencode.jsonc');
  }
}
if (agyOn && existsSync(rulesFile) && !existsSync('GEMINI.md')) { writeFileSync('GEMINI.md', geminiMd(config.name ?? 'This project', rulesFile, routing)); made.push('GEMINI.md'); }
if (wantAgents && rulesFile === 'CLAUDE.md' && existsSync('CLAUDE.md') && !existsSync('AGENTS.md')) { writeFileSync('AGENTS.md', agentsMd(config.name ?? 'This project')); made.push('AGENTS.md'); }
if (rulesFile === 'AGENTS.md' && !existsSync('CLAUDE.md')) { writeFileSync('CLAUDE.md', claudeShim(config.name ?? 'This project')); made.push('CLAUDE.md'); }
const wrote = stale.length - manual.length;
console.log(`harness: ${wrote ? `wrote ${wrote} files (${parts})` : `${parts}, all current`}${made.length ? `; ${made.map((m) => (m.includes(' ') ? m : `made ${m}`)).join('; ')}` : ''}`);
