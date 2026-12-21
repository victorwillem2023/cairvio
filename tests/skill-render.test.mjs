import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALIASES, COMMANDS, resolveCommand } from '../src/commands.mjs';
import { knownModuleNames } from '../src/modules.mjs';
import { listSkills, readGuide, readSkill, renderSkillText } from '../src/skills.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('renderSkillText rewrites legacy 5.x Cairvio commands and paths while preserving app scripts', () => {
  const input = [
    'Run `node workflow/scripts/session.mjs --sync; npm run updates -- --short`.',
    'Check `npm run board -- --show 42 --spots`, `npm run models -- build`, `npm run gate:all`, and `npm run gate`.',
    'Inspect `node workflow/tools/pilot.mjs --trends`, `node workflow/scripts/logs.mjs api`, `node workflow/scripts/look.mjs`, and `session.mjs --link a b`.',
    'See `workflow/levels.json`, `workflow/guides/TESTING.md`, `.claude/skills/work/together.md`, and `.claude/skills/advise/SKILL.md`.',
    'Keep `npm run typecheck`, `npm run build`, `npm run deploy`, `npm test`, and `.claude/project/work.md`.',
  ].join('\n');

  const out = renderSkillText(input);
  assert.match(out, /`cairvio session --sync; cairvio updates --short`/);
  assert.match(out, /`cairvio board --show 42 --spots`/);
  assert.match(out, /`cairvio models build`/);
  assert.match(out, /`cairvio gate:all`/);
  assert.match(out, /`cairvio gate`/);
  assert.match(out, /`cairvio pilot --trends`/);
  assert.match(out, /`cairvio logs api`/);
  assert.match(out, /`cairvio module run ui look`/);
  assert.match(out, /`cairvio session --link a b`/);
  assert.match(out, /`\.cairvio\/levels\.json`/);
  assert.match(out, /`cairvio skill guide TESTING`/);
  assert.match(out, /`cairvio skill show work --file together\.md`/);
  assert.match(out, /`cairvio skill show advise`/);

  assert.match(out, /`npm run typecheck`/);
  assert.match(out, /`npm run build`/);
  assert.match(out, /`npm run deploy`/);
  assert.match(out, /`npm test`/);
  assert.match(out, /`\.claude\/project\/work\.md`/);
});

test('all rendered skills and guides emit standalone Cairvio commands with no legacy CLI traps', () => {
  const modules = knownModuleNames(root);
  const skills = listSkills(root, modules);
  const known = new Set([...COMMANDS.keys(), ...ALIASES.keys()]);

  for (const name of skills) {
    const rendered = readSkill(root, name, 'SKILL.md', modules);
    for (const m of rendered.matchAll(/\bnpm run ([a-z][a-z0-9:_-]*)\b/g)) {
      assert.equal(known.has(m[1]), false, `skill "${name}" leaked legacy "npm run ${m[1]}"`);
    }
    assert.doesNotMatch(rendered, /\bnode workflow\/scripts\/(?:session|logs|look)\.mjs\b/, `skill "${name}" leaked workflow script`);
    assert.doesNotMatch(rendered, /\bworkflow\/levels\.json\b/, `skill "${name}" leaked workflow/levels.json`);
    assert.doesNotMatch(rendered, /\bworkflow\/guides\/[A-Z0-9_-]+\.md\b/, `skill "${name}" leaked workflow/guides path`);
    assert.doesNotMatch(rendered, /\.claude\/skills\/[a-z0-9-]+\/[a-z0-9._-]+\.md\b/i, `skill "${name}" leaked .claude/skills path`);
  }

  const workTogether = readSkill(root, 'work', 'together.md', modules);
  assert.match(workTogether, /cairvio board --together/);
  assert.match(workTogether, /cairvio session <topic>/);

  const testingGuide = readGuide(root, 'TESTING', modules);
  assert.doesNotMatch(testingGuide, /\bnpm run verify\b/);
  assert.doesNotMatch(testingGuide, /\bworkflow\/levels\.json\b/);
});

test('resolveCommand strips redundant npm-style leading -- separator', () => {
  assert.deepEqual(resolveCommand(['board', '--', '--show', '1010']).args, ['--show', '1010']);
  assert.deepEqual(resolveCommand(['models', '--', 'build']).args, ['build']);
  assert.deepEqual(resolveCommand(['updates', '--', '--short']).args, ['--short']);
  assert.deepEqual(resolveCommand(['gate:all', '--', '--fresh']).args, ['--all', '--fresh']);
  assert.deepEqual(resolveCommand(['board', '--show', '1010']).args, ['--show', '1010']);
  assert.deepEqual(resolveCommand(['board', '--']).args, ['--']);
});
