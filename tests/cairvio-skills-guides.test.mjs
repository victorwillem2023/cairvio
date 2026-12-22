import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { packRelease } from '../scripts/pack-cairvio.mjs';
import { ALIASES, COMMANDS } from '../src/commands.mjs';
import { version } from '../src/project.mjs';

const VALID_VERBS = new Set([...COMMANDS.keys(), ...ALIASES.keys()]);

function allSkillFiles(pkgRoot, mods) {
  const dirs = [
    join(pkgRoot, 'payload/.claude/skills'),
    ...mods.map(m => join(pkgRoot, 'modules', m, 'payload/.claude/skills')),
  ].filter(existsSync);
  const out = [];
  for (const d of dirs) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      for (const f of readdirSync(join(d, e.name))) {
        if (f.endsWith('.md')) out.push({ skill: e.name, file: f });
      }
    }
  }
  return out;
}

test('packed tarball: every rendered skill and guide has no workflow/ paths, valid cairvio commands, and openable guides/templates', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-pack-skills-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const distDir = join(tmp, 'dist');
  const packed = packRelease({ outDir: distDir });
  const stage = join(tmp, 'extracted');
  mkdirSync(stage, { recursive: true });
  execFileSync('tar', ['-xzf', packed.tarball, '-C', stage], { windowsHide: true });
  const pkgRoot = join(stage, 'package');

  const skillsMod = await import(pathToFileURL(join(pkgRoot, 'src/skills.mjs')).href);
  const modulesMod = await import(pathToFileURL(join(pkgRoot, 'src/modules.mjs')).href);
  const mods = modulesMod.knownModuleNames(pkgRoot);

  // 1. payload/docs and starter/docs must be present in the packed tarball
  assert.equal(existsSync(join(pkgRoot, 'payload/docs/run/INFRA.md')), true, 'payload/docs must be packed');
  assert.equal(existsSync(join(pkgRoot, 'starter/docs/ARCHITECTURE.md')), true, 'starter/docs must be packed');

  const guides = skillsMod.listGuides(pkgRoot, mods);
  assert.ok(guides.includes('INFRA'), 'listGuides must include payload/docs guides like INFRA');
  assert.ok(guides.includes('DEPLOY'), 'listGuides must include module starter template DEPLOY');
  assert.ok(guides.includes('ARCHITECTURE'), 'listGuides must include starter/docs templates like ARCHITECTURE');

  // Starter files must be marked as templates, not as the project's own documents
  const archTemplate = skillsMod.readGuide(pkgRoot, 'ARCHITECTURE', mods);
  assert.match(archTemplate, /template/i);
  const deployTemplate = skillsMod.readGuide(pkgRoot, 'DEPLOY', mods);
  assert.match(deployTemplate, /template/i);

  // Spec template command must work via the packed CLI
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(tmp, 'empty.gitconfig'), CAIRVIO_HOME: join(tmp, 'home') };
  const app = join(tmp, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [],
    commands: { test: 'node --version', typecheck: 'node --version' },
  }, null, 2) + '\n');
  const tmpl = spawnSync(process.execPath, [join(pkgRoot, 'bin/cairvio.mjs'), '--project', app, 'skill', 'template', 'spec'], {
    cwd: tmp, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(tmpl.status, 0, tmpl.stdout + tmpl.stderr);
  assert.ok(tmpl.stdout.trim().length > 50, 'spec template should print non-empty content');

  // 2. Collect every rendered skill (including companion files) and every rendered guide
  const docs = [];
  for (const { skill, file } of allSkillFiles(pkgRoot, mods)) {
    docs.push([`skill:${skill}/${file}`, skillsMod.readSkill(pkgRoot, skill, file, mods)]);
  }
  for (const g of guides) {
    docs.push([`guide:${g}`, skillsMod.readGuide(pkgRoot, g, mods)]);
  }

  const wfErrors = [];
  const cmdErrors = [];
  const guideErrors = [];

  for (const [id, text] of docs) {
    // Check no workflow/ paths remain
    for (const m of text.matchAll(/\bworkflow\/[A-Za-z0-9_.*\/-]+/g)) {
      wfErrors.push(`${id}: ${m[0]}`);
    }
    // Check every `cairvio <verb>` command exists
    for (const m of text.matchAll(/`cairvio\s+([a-z][a-z0-9:_-]*)(?:\s+([^`]+))?`/g)) {
      const verb = m[1];
      const rest = (m[2] ?? '').trim();
      if (!VALID_VERBS.has(verb)) {
        cmdErrors.push(`${id}: unknown command "cairvio ${verb}"`);
        continue;
      }
      if (verb === 'skill') {
        const sub = rest.split(/\s+/)[0];
        if (!['list', 'show', 'guides', 'guide', 'template', 'install'].includes(sub)) {
          cmdErrors.push(`${id}: unknown skill subcommand "cairvio skill ${sub}"`);
        }
      }
    }
    // Check every named guide opens
    for (const m of text.matchAll(/cairvio skill guide ([A-Za-z0-9_-]+)/g)) {
      const name = m[1];
      if (name.startsWith('<') || name === 'NAME') continue;
      try {
        skillsMod.readGuide(pkgRoot, name, mods);
      } catch (err) {
        guideErrors.push(`${id}: guide "${name}" failed to open: ${err.message}`);
      }
    }
  }

  assert.deepEqual(wfErrors, [], `Found remaining workflow/ paths:\n${wfErrors.join('\n')}`);
  assert.deepEqual(cmdErrors, [], `Found invalid cairvio commands:\n${cmdErrors.join('\n')}`);
  assert.deepEqual(guideErrors, [], `Found missing guides:\n${guideErrors.join('\n')}`);
});
