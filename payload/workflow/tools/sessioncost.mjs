#!/usr/bin/env node
// What the AI sessions on this project used, from Claude Code's own records (~/.claude/projects/<this folder>, and the session
// folders next to it: ../<prefix>-<topic>): tokens by model, by command and by day, and money when `session.prices` in
// workflow/config/ has the prices (per million tokens: { "<model>": { "input", "output", "cacheWrite", "cacheRead" } },
// with "pricesChecked": "<year>-<month>"). /retro shows the week; the rules for spending less: workflow/guides/TOKENS.md.
//   node workflow/tools/sessioncost.mjs            the last 7 days
//   node workflow/tools/sessioncost.mjs --days 30
//   node workflow/tools/sessioncost.mjs --by-kit   what one use of each command took under each kit version (the last 60 days, or
//                                                  --days): whether a kit update made a command cost more or less, from real use
//   node workflow/tools/sessioncost.mjs --unused   the skills and npm scripts nothing used in the last 14 days (or --days)
// Reads only; OpenCode's sessions are not in these records.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerUse, costLines, kitLines, loopEventUse, sumUse, unusedLines, usedIn, useByKit } from './lib/sessioncost.mjs'; import { MAIN } from './lib/branch.mjs';
import { loopEventFiles, recordFiles } from './lib/sessionfiles.mjs';
import { shippedRecords } from './lib/codestate.mjs';
import { efficiency, readCounts } from './lib/efficiency.mjs';
import { readConfig } from './lib/config.mjs';
import { standalone } from './lib/standalone.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
// the main folder (a session folder's records belong to the same project): git's common folder is the main one's .git
const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
const main = common.replace(/[\\/]\.git$/, '');
const config = readConfig(main);
const daysAt = process.argv.indexOf('--days');
const byKit = process.argv.includes('--by-kit');
const unused = process.argv.includes('--unused');
const days = Number(daysAt >= 0 ? process.argv[daysAt + 1] : byKit ? 60 : unused ? 14 : 7) || 7;

const since = new Date(Date.now() - days * 86400000);
const reads = process.argv.includes('--efficiency') ? readCounts() : null;
const answers = [];
const used = { skills: new Set(), scripts: new Set() };
const files = recordFiles(main, since);
const loopFiles = loopEventFiles(main, since, common);
if (unused && !files.length) { console.log(`No chats recorded for this project in the last ${days} days: nothing to say is unused.`); process.exit(0); }
for (const f of files) { // lib/sessionfiles.mjs: Claude Code's folders for this project and its session folders
  for (const text of readFileSync(f, 'utf8').split('\n')) {
    if (unused && /command-name|"tool_use"|attributionSkill/.test(text)) {
      try { const line = JSON.parse(text); if (!line.timestamp || new Date(line.timestamp) >= since) { const u = usedIn(line); u.skills.forEach((x) => used.skills.add(x)); u.scripts.forEach((x) => used.scripts.add(x)); } } catch { /* a line being written */ }
    }
    if (reads && text.includes('"Read"')) {
      try { const line = JSON.parse(text); if (new Date(line.timestamp) >= since) reads.add(line, f); } catch { /* incomplete line */ }
    }
    if (!text.includes('"usage"')) continue;
    try { const a = answerUse(JSON.parse(text)); if (a) answers.push(a); } catch { /* a line being written */ }
  }
}
for (const { file, session } of loopFiles) {
  for (const text of readFileSync(file, 'utf8').split('\n')) {
    if (!text.includes('"usage"') && !(unused && text.includes('"dispatch-start"'))) continue;
    try {
      const ev = JSON.parse(text);
      if (unused && ev?.type === 'dispatch-start') {
        const at = typeof ev.at === 'number' ? new Date(ev.at) : (typeof ev.at === 'string' ? new Date(ev.at) : null);
        if (!at || at >= since) used.scripts.add('build:loop');
      }
      const a = loopEventUse(ev, session);
      if (a) {
        answers.push(a);
        if (unused && (!a.at || new Date(a.at) >= since)) used.scripts.add('build:loop');
      }
    } catch { /* a line being written */ }
  }
}
if (reads) {
  console.log(efficiency(answers, since, reads.repeats, shippedRecords(main)).join('\n'));
  process.exit(0);
}
if (unused) {
  const skillsDir = join(main, '.claude', 'skills');
  const skills = existsSync(skillsDir) ? readdirSync(skillsDir).filter((d) => existsSync(join(skillsDir, d, 'SKILL.md'))) : [];
  let scripts = [];
  try { scripts = Object.keys(JSON.parse(readFileSync(join(main, 'package.json'), 'utf8')).scripts ?? {}); } catch { /* no package.json: no scripts */ }
  console.log(unusedLines({ skills, scripts, used, days }).join('\n'));
  process.exit(0);
}
if (byKit) {
  // when the project got each kit version: commits on main that changed cairvio.json (standalone) or workflow/record (5.x)
  const git = (...a) => { try { return execFileSync('git', a, { cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const versionAt = (hash) => {
    const raw = git('show', `${hash}:cairvio.json`);
    if (raw) { try { const v = JSON.parse(raw)?.version; if (typeof v === 'string' && v) return v; } catch { /* fall through */ } }
    return /^version=(\S+)/m.exec(git('show', `${hash}:workflow/record`))?.[1] ?? null;
  };
  const files = standalone || existsSync(join(main, 'cairvio.json')) ? ['cairvio.json', 'workflow/record'] : ['workflow/record'];
  const periods = git('log', MAIN, '--first-parent', '--format=%H %cI', '--', ...files).split('\n').filter(Boolean).map((l) => {
    const [hash, from] = l.split(' ');
    return { from, version: versionAt(hash) };
  }).filter((p) => p.version);
  console.log(kitLines(useByKit(answers.filter((a) => !a.at || new Date(a.at) >= since), periods), { label: `the last ${days} days` }).join('\n'));
  process.exit(0);
}
console.log(costLines(sumUse(answers, since), { prices: config.session?.prices ?? null, checked: config.session?.pricesChecked ?? null, label: `the last ${days} days` }).join('\n'));
