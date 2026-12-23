import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { reviewInput } from '../payload/workflow/tools/lib/reviewer.mjs';

const bin = fileURLToPath(new URL('../bin/cairvio.mjs', import.meta.url));

function project(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-own-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8', windowsHide: true });
  const put = (file, text) => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), text); };
  const cairvio = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8', windowsHide: true, env: { ...process.env, CAIRVIO_HOME: join(dir, '.git/home') } });
  git('init', '-q', '-b', 'main');
  put('package.json', '{"name":"own","private":true,"type":"module","scripts":{"test":"node --version","typecheck":"node --version"}}\n');
  put('src/walk.ts', '// Finds the shortest walk.\nexport const walk = 1;\n');
  put('docs/ABOUT.md', '# About\n');
  assert.equal(cairvio('init').status, 0);
  return { dir, git, put, cairvio };
}

test('the skills read this project\'s own steps from .cairvio/project when it keeps them there', t => {
  const { dir, git, put, cairvio } = project(t);
  const ownLine = (name, at = dir) => /\*\*This project's own\*\*: read `([^`]+)`/.exec(cairvio('--project', at, 'skill', 'show', name).stdout)?.[1];
  assert.equal(ownLine('spec'), undefined, 'no steps of its own: not a word about them');
  put('.claude/project/spec.md', 'Name the route.');
  assert.equal(ownLine('spec'), '.claude/project/spec.md');
  assert.equal(ownLine('ship'), undefined);
  assert.doesNotMatch(cairvio('skill', 'show', 'spec', '--file', 'when.md').stdout, /This project's own/);
  put('.cairvio/project/review.md', 'Mind the maps.');
  put('.cairvio/project/spec.md', 'Name the route.');
  assert.equal(ownLine('spec'), '.cairvio/project/spec.md');
  put('.claude/project/ship.md', 'Not moved yet.');
  assert.equal(ownLine('ship'), '.claude/project/ship.md');
  put('packages/web/cairvio.json', readFileSync(join(dir, 'cairvio.json'), 'utf8')); // its own project, with steps of its own
  assert.equal(ownLine('spec', join(dir, 'packages/web')), undefined);
  put('packages/web/.claude/project/spec.md', 'Of its own.');
  assert.equal(ownLine('spec', join(dir, 'packages/web')), '.claude/project/spec.md');
  git('add', '-A'); git('commit', '-qm', 'x');
  const tree = git('rev-parse', 'HEAD^{tree}').trim();
  assert.match(JSON.stringify(reviewInput(dir, { base: tree, tree, plans: [] })), /Mind the maps/);
});

test('a project that keeps no file map can still search it, and the other pages stay checked', t => {
  const { dir, put, cairvio } = project(t);
  const settings = JSON.parse(readFileSync(join(dir, 'cairvio.json'), 'utf8'));
  put('cairvio.json', `${JSON.stringify({ ...settings, map: { out: false } }, null, 2)}\n`);
  assert.match(cairvio('map', '--find', 'shortest').stdout, /walk\.ts.*shortest walk/);
  assert.equal(cairvio('map', '--check').status, 1); // the docs index isn't there yet
  assert.equal(cairvio('map').status, 0);
  assert.equal(existsSync(join(dir, 'docs/MAP.md')), false);
  assert.doesNotMatch(readFileSync(join(dir, 'docs/README.md'), 'utf8'), /MAP/);
  assert.equal(cairvio('map', '--check').status, 0);
  put('docs/MAP.md', '# an old one\n');
  assert.match(cairvio('map', '--check').stderr, /delete it/);
});
