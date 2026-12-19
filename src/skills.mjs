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

export function listSkills(runtimeRoot) {
  const dir = skillsDir(runtimeRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md')))
    .map(e => e.name)
    .sort();
}

export function readSkill(runtimeRoot, name, companion = 'SKILL.md') {
  if (!SAFE_NAME.test(name)) throw Error('Invalid skill name: ' + JSON.stringify(name));
  if (!SAFE_FILE.test(companion)) throw Error('Invalid skill file name: ' + JSON.stringify(companion));
  const file = join(skillsDir(runtimeRoot), name, companion);
  if (!existsSync(file)) throw Error(`Skill "${name}" (${companion}) not found in pinned Cairvio runtime.`);
  return readFileSync(file, 'utf8');
}

export function listGuides(runtimeRoot) {
  const dir = guidesDir(runtimeRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isFile() && e.name.endsWith('.md'))
    .map(e => e.name.slice(0, -3))
    .sort();
}

export function readGuide(runtimeRoot, name) {
  const clean = String(name ?? '').replace(/\.md$/i, '');
  if (!SAFE_NAME.test(clean)) throw Error('Invalid guide name: ' + JSON.stringify(name));
  const dir = guidesDir(runtimeRoot);
  const direct = join(dir, clean + '.md');
  const upper = join(dir, clean.toUpperCase() + '.md');
  const file = existsSync(direct) ? direct : (existsSync(upper) ? upper : null);
  if (!file) throw Error(`Guide "${name}" not found in pinned Cairvio runtime.`);
  return readFileSync(file, 'utf8');
}

export function runSkillCli(args, context) {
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
    const names = listSkills(context.runtimeRoot);
    if (json) console.log(JSON.stringify(names, null, 2));
    else console.log(names.join('\n'));
    return;
  }
  if (sub === 'show') {
    if (pos.length !== 1 || json) throw Error('Usage: cairvio skill show <name> [--file <companion.md>]');
    process.stdout.write(readSkill(context.runtimeRoot, pos[0], companion));
    return;
  }
  if (sub === 'guides') {
    if (pos.length || companion !== 'SKILL.md') throw Error('Usage: cairvio skill guides [--json]');
    const names = listGuides(context.runtimeRoot);
    if (json) console.log(JSON.stringify(names, null, 2));
    else console.log(names.join('\n'));
    return;
  }
  if (sub === 'guide') {
    if (pos.length !== 1 || json || companion !== 'SKILL.md') throw Error('Usage: cairvio skill guide <name>');
    process.stdout.write(readGuide(context.runtimeRoot, pos[0]));
    return;
  }
  throw Error('Usage: cairvio skill <list | show <name> [--file FILE] | guides | guide <name>>');
}
