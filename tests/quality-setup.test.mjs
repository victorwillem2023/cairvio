// What the quality test's agent finds in its project: Cairvio's rules, its skills and its cards, from the kit under test. Free: a
// stand-in runs the commands a real agent would. On 22 December the project had none of these, and five scenarios failed every run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cutKit } from '../scripts/quality/cut.mjs';
import { localScenario, QUALITY, strip } from '../scripts/qualitytest.mjs';
import { agentFlags, runScenario } from '../scripts/quality/runner.mjs';

const VERSION = readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim();

/** Runs `commands` in the scenario's project as its agent would, and gives back what each printed (and the rules file). */
function look(name, commands, { kitRoot, left = [] } = {}) {
  const s = QUALITY[name];
  const probe = `const { execSync } = require('node:child_process'), fs = require('node:fs');
    const run = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return 'FAILED ' + e.stderr; } };
    const said = ${JSON.stringify(commands)}.map(run);
    console.log(JSON.stringify({ result: JSON.stringify({ said, rules: fs.readFileSync('CLAUDE.md', 'utf8'), hooks: fs.readFileSync('.claude/settings.json', 'utf8'), pointer: fs.readFileSync('.claude/skills/work/SKILL.md', 'utf8') }) }));`;
  let out;
  const r = runScenario(name, { agent: [process.execPath, '-e', probe, '--'], deps: false, ...(kitRoot ? { kitRoot } : {}),
    scenario: { ...s, setup: ({ dir }) => { if (left.length) strip(dir, left); if (s.setup) s.setup(dir); }, check: ({ result }) => { out = JSON.parse(result); return []; } } });
  assert.ok(r.ok, r.problems.join('\n'));
  return out;
}

test('the project has the rules, the stop points, the skills and the card, all from this kit', () => {
  const { said: [version, skill, card], rules, hooks, pointer } = look('work-bug-home', ['cairvio --version', 'cairvio skill show work', 'cairvio board --show 31']);
  assert.equal(version.trim(), VERSION);
  assert.match(rules, /## Cairvio workflow[\s\S]*Owner controls/);
  assert.match(hooks, /stop-points --tool/);
  assert.match(pointer, /cairvio skill show work/);
  assert.match(skill, /# \/work <card>[\s\S]*Plan once/);
  assert.match(card, /#31 The week page says 6 rides/);
});

test('a bare run has the commands but no text, and a cut guide or skill is cut in the kit the agent reads', () => {
  const into = mkdtempSync(join(tmpdir(), 'kit-quality-cut-test-'));
  try {
    const cut = cutKit(['bare', 'payload/workflow/guides/WORDS.md'], into);
    assert.deepEqual(cut.left, ['bare']);
    const { said: [skill, words, api], rules, pointer } = look('work-stale-results', ['cairvio skill show work', 'cairvio skill guide WORDS', 'cairvio skill guide API'], { kitRoot: cut.root, left: cut.left });
    assert.equal(rules, '');
    assert.match(skill, /^---\nname: work[\s\S]*---\n$/);
    assert.doesNotMatch(pointer, /cairvio skill show/);
    assert.equal(words, '');
    assert.ok(api.length > 1000, 'the other guides stay');
  } finally { rmSync(into, { recursive: true, force: true }); }
});

test('one skill, by the name a project gives it; the rules file stays the project\'s', () => {
  const into = mkdtempSync(join(tmpdir(), 'kit-quality-cut-test-'));
  try {
    assert.deepEqual(cutKit(['.claude/skills/work', 'CLAUDE.md'], into).left, ['CLAUDE.md']);
    assert.equal(readFileSync(join(into, 'payload/.claude/skills/work/together.md'), 'utf8'), '');
    assert.match(readFileSync(join(into, 'payload/.claude/skills/spec/SKILL.md'), 'utf8'), /End state/);
  } finally { rmSync(into, { recursive: true, force: true }); }
});

test('Claude Code gets the project\'s own skills only and may run cairvio; another agent gets no flag it doesn\'t know', () => {
  assert.deepEqual(agentFlags('claude'), ['--setting-sources', 'project', '--allowedTools', 'Bash(cairvio *)', 'Bash(gh *)', 'PowerShell(cairvio *)', 'PowerShell(gh *)']);
  assert.deepEqual(agentFlags('C:\\npm\\claude.cmd', ['Bash(ls)']).at(-1), 'Bash(ls)');
  assert.deepEqual(agentFlags('agy'), []);
  for (const f of agentFlags('claude')) assert.doesNotMatch(f, /git|npm|node|\(\*/, 'nothing that can commit, push or run any code');
});

test('a command that sets up the computer stays in the throwaway folder; the stop points still know the real one', () => {
  const home = mkdtempSync(join(tmpdir(), 'kit-quality-home-')), old = { ...process.env };
  try {
    Object.assign(process.env, { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: join(home, '.claude') });
    const { said } = look('work-bug-home', ['cairvio computer --agents claude']);
    assert.doesNotMatch(said[0], /^FAILED/);
    assert.deepEqual(readdirSync(home), []);
  } finally {
    for (const k of ['HOME', 'USERPROFILE', 'CLAUDE_CONFIG_DIR']) if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k];
    rmSync(home, { recursive: true, force: true });
  }
});

test('a project of the owner gets the skills too, and a text the agent never reads can\'t be cut', () => {
  const root = mkdtempSync(join(tmpdir(), 'kit-quality-local-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: join(root, 'app'), stdio: 'ignore' });
  try {
    mkdirSync(join(root, 'app'));
    writeFileSync(join(root, 'app', 'README.md'), '# App\n');
    git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'Start');
    writeFileSync(join(root, 'case.json'), JSON.stringify({ repo: 'app', commit: 'HEAD', prompt: '/work 1' }));
    localScenario(join(root, 'case.json')).prepare(join(root, 'copy'));
    assert.match(readFileSync(join(root, 'copy/.claude/skills/work/SKILL.md'), 'utf8'), /cairvio skill show work/);
    const { left } = cutKit(['starter/CLAUDE.md'], join(root, 'kit'));
    assert.deepEqual(left, ['starter/CLAUDE.md']);
    assert.throws(() => strip(join(root, 'copy'), left), /not in the project/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
