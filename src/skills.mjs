// Resolves skill and guide bodies directly from the pinned Cairvio runtime (never copied into projects).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/i;
const SAFE_FILE = /^[a-z0-9][a-z0-9._-]*\.md$/i;

function skillsDir(runtimeRoot) {
  const moved = join(runtimeRoot, 'skills');
  return existsSync(moved) ? moved : join(runtimeRoot, 'payload/.claude/skills');
}

function guidesDir(runtimeRoot) {
  const moved = join(runtimeRoot, 'guides');
  return existsSync(moved) ? moved : join(runtimeRoot, 'payload/workflow/guides');
}

function moduleSkillDirs(runtimeRoot, modules = []) {
  const dirs = [];
  for (const mod of modules ?? []) {
    const d = join(runtimeRoot, 'modules', mod, 'payload/.claude/skills');
    if (existsSync(d)) dirs.push(d);
  }
  return dirs;
}

function moduleGuideDirs(runtimeRoot, modules = []) {
  const dirs = [];
  for (const mod of modules ?? []) {
    const d = join(runtimeRoot, 'modules', mod, 'payload/docs/run');
    if (existsSync(d)) dirs.push(d);
  }
  return dirs;
}

export function listSkills(runtimeRoot, modules = []) {
  const found = new Set();
  for (const dir of [skillsDir(runtimeRoot), ...moduleSkillDirs(runtimeRoot, modules)]) {
    if (!existsSync(dir)) continue;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))) found.add(e.name);
    }
  }
  return [...found].sort();
}

export function readSkill(runtimeRoot, name, companion = 'SKILL.md', modules = []) {
  if (!SAFE_NAME.test(name)) throw Error('Invalid skill name: ' + JSON.stringify(name));
  if (!SAFE_FILE.test(companion)) throw Error('Invalid skill file name: ' + JSON.stringify(companion));
  for (const dir of [skillsDir(runtimeRoot), ...moduleSkillDirs(runtimeRoot, modules)]) {
    const file = join(dir, name, companion);
    if (existsSync(file)) return readFileSync(file, 'utf8');
  }
  throw Error(`Skill "${name}" (${companion}) not found in pinned Cairvio runtime.`);
}

export function listGuides(runtimeRoot, modules = []) {
  const found = new Set();
  for (const dir of [guidesDir(runtimeRoot), ...moduleGuideDirs(runtimeRoot, modules)]) {
    if (!existsSync(dir)) continue;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.md')) found.add(e.name.slice(0, -3));
    }
  }
  return [...found].sort();
}

export function readGuide(runtimeRoot, name, modules = []) {
  const clean = String(name ?? '').replace(/\.md$/i, '');
  if (!SAFE_NAME.test(clean)) throw Error('Invalid guide name: ' + JSON.stringify(name));
  for (const dir of [guidesDir(runtimeRoot), ...moduleGuideDirs(runtimeRoot, modules)]) {
    const direct = join(dir, clean + '.md');
    const upper = join(dir, clean.toUpperCase() + '.md');
    const file = existsSync(direct) ? direct : (existsSync(upper) ? upper : null);
    if (file) return readFileSync(file, 'utf8');
  }
  throw Error(`Guide "${name}" not found in pinned Cairvio runtime.`);
}

export function runSkillCli(args, context, project = null) {
  const modules = project?.modules ?? [];
  const [sub, ...rest] = args;
  let json = false;
  let companion = 'SKILL.md';
  const pos = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--json') json = true;
    else if (a === '--file') {
      companion = rest[++i];
      if (!companion || companion.startsWith('-')) throw Error('--file needs a markdown filename');
    } else if (a.startsWith('-')) throw Error('Unsupported skill option: ' + a);
    else pos.push(a);
  }
  if (sub === 'list') {
    if (pos.length || companion !== 'SKILL.md') throw Error('Usage: cairvio skill list [--json]');
    const names = listSkills(context.runtimeRoot, modules);
    if (json) console.log(JSON.stringify(names, null, 2));
    else console.log(names.join('\n'));
    return;
  }
  if (sub === 'show') {
    if (pos.length !== 1 || json) throw Error('Usage: cairvio skill show <name> [--file <companion.md>]');
    process.stdout.write(readSkill(context.runtimeRoot, pos[0], companion, modules));
    return;
  }
  if (sub === 'guides') {
    if (pos.length || companion !== 'SKILL.md') throw Error('Usage: cairvio skill guides [--json]');
    const names = listGuides(context.runtimeRoot, modules);
    if (json) console.log(JSON.stringify(names, null, 2));
    else console.log(names.join('\n'));
    return;
  }
  if (sub === 'guide') {
    if (pos.length !== 1 || json || companion !== 'SKILL.md') throw Error('Usage: cairvio skill guide <name>');
    process.stdout.write(readGuide(context.runtimeRoot, pos[0], modules));
    return;
  }
  throw Error('Usage: cairvio skill <list | show <name> [--file FILE] | guides | guide <name>>');
}
