#!/usr/bin/env node
// Direct evidence from local agent session records (Claude Code, Antigravity, Codex). Never print messages or file contents.
import './lib/nowindow.mjs';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { mainOf } from './lib/sessionclaims.mjs';
import { readAgentSessions } from './lib/agents.mjs';
import { standalone } from './lib/standalone.mjs';

function report(days) {
  const root = mainOf(process.cwd());
  const readIf = (path) => {
    const abs = join(root, path);
    return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
  };
  const observed = readAgentSessions(root, Date.now() - days * 86400000);
  const touched = (file) => {
    const low = file.toLowerCase();
    return [...observed.paths].some((p) => p === low || p.endsWith('/' + low));
  };
  const breakdown = Object.entries(observed.byAgent).map(([a, n]) => `${a}: ${n}`).join(', ');
  console.log(`Local agent activity over ${days} days · ${observed.chats} chat files with dated messages${breakdown ? ` (${breakdown})` : ''}`);
  console.log('Manual use and indirect calls may be missing. No files are removed.');
  const pkgText = readIf('package.json');
  const scripts = pkgText ? (JSON.parse(pkgText).scripts ?? {}) : {};

  if (standalone || (existsSync(join(root, 'cairvio.json')) && !existsSync(join(root, 'workflow/record')))) {
    const project = JSON.parse(readIf('cairvio.json') ?? '{}');
    const rt = standalone?.runtimeRoot;
    const skillDir = rt ? join(rt, 'payload/.claude/skills') : join(root, '.claude/skills');
    const skills = existsSync(skillDir) ? readdirSync(skillDir).filter((s) => existsSync(join(skillDir, s, 'SKILL.md'))) : [];
    const guideDir = rt ? join(rt, 'payload/workflow/guides') : null;
    const guides = guideDir && existsSync(guideDir) ? readdirSync(guideDir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)) : [];
    const skillUsed = (s) => observed.skills.has(s) || touched('.claude/skills/' + s + '/SKILL.md');
    function group(label, names, seen) {
      const unseen = names.filter((n) => !seen(n)).sort();
      console.log(`${label}: ${names.length} available`);
      if (observed.chats) console.log(`  No direct activity for ${unseen.length}: ${unseen.join(', ') || 'none'}`);
    }
    group('Skills', skills, skillUsed);
    group('Guides', guides, (g) => touched(`guides/${g}.md`) || touched(`${g}.md`));
    group('Project npm scripts', Object.keys(scripts), (s) => observed.scripts.has(s));
    const modules = Array.isArray(project.modules) ? project.modules : [];
    console.log(`Modules: ${modules.length ? modules.join(', ') : 'none'}`);
    if (!observed.chats) console.log('No dated chats found. Usage is unknown.');
    return;
  }

  const read = (path) => readFileSync(join(root, path), 'utf8');
  const lines = read('workflow/record').split(/\r?\n/);
  const field = (key) => lines.find((l) => l.startsWith(key + '='))?.slice(key.length + 1);
  const skillDir = join(root, '.claude/skills');
  const skills = existsSync(skillDir) ? readdirSync(skillDir).filter((s) => existsSync(join(skillDir, s, 'SKILL.md'))) : [];
  const guides = lines.flatMap((l) => /^sha \S+ (workflow\/guides\/.+\.md)$/.exec(l)?.[1] ?? [])
    .filter((p) => existsSync(join(root, p)));
  const size = (files) => files.reduce((n, path) => n + statSync(join(root, path)).size, 0);
  const skillUsed = (s) => observed.skills.has(s) || touched('.claude/skills/' + s + '/SKILL.md');
  function group(label, names, seen, files) {
    const unseen = names.filter((n) => !seen(n)).sort();
    console.log(`${label}: ${names.length} installed` + (files ? `, ${size(files(names))} bytes` : ''));
    if (observed.chats) console.log(`  No direct activity for ${unseen.length}: ${unseen.join(', ') || 'none'}`);
  }
  group('Skills', skills, skillUsed, (names) => names.map((s) => '.claude/skills/' + s + '/SKILL.md'));
  group('Guides', guides, touched, (names) => names);
  group('Project npm scripts', Object.keys(scripts), (s) => observed.scripts.has(s));
  const modules = field('modules')?.split(',').filter(Boolean) ?? [];
  const files = (m) => JSON.parse(field('files.' + m) ?? '[]');
  const tracked = modules.filter((m) => files(m).length);
  group('Modules with file mappings', tracked, (m) => files(m).some((path) => touched(path)
    || (path.startsWith('.claude/skills/') && skillUsed(path.split('/')[2]))
    || [...observed.scripts].some((s) => scripts[s]?.includes(path))));
  for (const m of modules.filter((m) => !tracked.includes(m))) console.log('  No file mapping for ' + m);
  if (!observed.chats) console.log('No dated chats found. Usage is unknown.');
}

const index = process.argv.indexOf('--days');
const days = index < 0 ? 30 : Number(process.argv[index + 1]);
if (Number.isSafeInteger(days) && days > 0) report(days);
else { console.error('Use --days with a positive whole number.'); process.exitCode = 1; }
