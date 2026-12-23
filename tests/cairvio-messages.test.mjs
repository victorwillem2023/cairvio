import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { inMode, sayWith } from '../payload/workflow/tools/lib/standalone.mjs';
import { COMMANDS } from '../src/commands.mjs';
import { runtimeRoot } from '../src/project.mjs';
import { listGuides, readGuide, renderSkillText } from '../src/skills.mjs';

test('a message names npm scripts in a 5.x project and cairvio commands in a Cairvio one, and leaves its values alone', t => {
  const said = () => inMode`Run npm run gate -- --all (${'npm run gate'}); the phase is in workflow/levels.json`;
  assert.equal(said(), 'Run npm run gate -- --all (npm run gate); the phase is in workflow/levels.json');
  sayWith(renderSkillText);
  t.after(() => sayWith((text) => text));
  assert.equal(said(), 'Run cairvio gate --all (npm run gate); the phase is in .cairvio/levels.json');
  assert.equal(inMode`npm run dev`, 'npm run dev');
});

test('every message written for both kinds of project reads well in a Cairvio one', () => {
  const bad = [];
  let seen = 0;
  for (const file of globSync('{payload,modules}/**/*.mjs', { cwd: runtimeRoot })) {
    const src = readFileSync(join(runtimeRoot, file), 'utf8');
    for (const [, text] of src.matchAll(/inMode`((?:[^`\\]|\\.)*)/g)) {
      seen++;
      const out = renderSkillText(text.replaceAll('\\`', '`'));
      if (/\bworkflow\/|node cairvio|``|\)[a-z]+\.mjs/.test(out)) bad.push(`${file}: ${out.slice(0, 160)}`);
      for (const [, verb] of out.matchAll(/\bnpm run ([a-z][a-z0-9:_-]*)/g)) if (COMMANDS.has(verb)) bad.push(`${file}: npm run ${verb}`);
    }
  }
  assert.ok(seen > 150, `only ${seen} messages found`);
  assert.deepEqual(bad, []);
});

test('the tools reference the guides and messages point at opens, with the sections they name', () => {
  assert.ok(listGuides(runtimeRoot).includes('REFERENCE'));
  const text = readGuide(runtimeRoot, 'REFERENCE');
  for (const heading of ['What it checks', 'Security without hands', 'A part into a repo of its own', 'Commits and sessions']) {
    assert.match(text, new RegExp(`^## ${heading}`, 'm'));
  }
  for (const name of listGuides(runtimeRoot)) assert.doesNotMatch(readGuide(runtimeRoot, name), /``cairvio|`\)[a-z]+\.mjs/, name);
});
