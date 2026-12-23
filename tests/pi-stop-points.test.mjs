// The Pi extension Cairvio writes, loaded as Pi loads it and called with the events Pi 1.11 sends, against the real stop points.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { check, PLUGIN_SOURCE } from '../src/integrations/pi.mjs';
import { runtimeRoot } from '../src/project.mjs';

test('Pi waits for the person\'s word, in every way it can run a step', async t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-pi-')));
  const path = process.env.PATH;
  t.after(() => { process.env.PATH = path; rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  const bin = join(dir, 'bin'), app = join(dir, 'app'), program = join(runtimeRoot, 'bin/cairvio.mjs');
  for (const d of [bin, app]) mkdirSync(d);
  writeFileSync(join(bin, 'cairvio.cmd'), `@"${process.execPath}" "${program}" %*\r\n`);
  writeFileSync(join(bin, 'cairvio'), `#!/bin/sh\nexec "${process.execPath}" "${program}" "$@"\n`);
  chmodSync(join(bin, 'cairvio'), 0o755);
  writeFileSync(join(app, 'package.json'), '{"name":"demo","private":true,"scripts":{"test":"node --version"}}\n');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app });
  const init = spawnSync(process.execPath, [program, 'init', '--agents', 'pi', '--yes'], { cwd: app, encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr + init.stdout);

  const on = {};
  (await import(pathToFileURL(join(app, '.pi/extensions/stop-points.js')).href)).default({ on: (event, run) => { on[event] = run; } });
  const at = (id = 's1') => ({ cwd: app, sessionManager: { getSessionId: () => id } });
  const say = (text, source = 'interactive', id) => on.input({ text, source }, at(id));
  const step = (toolName, input, id) => on.tool_call({ toolName, input }, at(id));
  const held = (r, why) => { assert.equal(r?.block, true); assert.match(r.reason, why); };

  process.env.PATH = '';
  held(step('bash', { command: 'ls' }), /./); // no cairvio to ask: nothing goes through
  process.env.PATH = bin + delimiter + path;

  const commit = { command: 'git commit -m x' };
  held(step('bash', commit), /this commit waits for the owner/);
  held(step('powershell', commit), /this commit waits for the owner/);
  say('done, commit it', 'extension');
  held(step('bash', commit), /waits for the owner/);
  say('looks good, done', 'rpc');
  assert.equal(step('bash', commit), undefined);
  held(step('bash', commit, 's2'), /waits for the owner/);
  held(step('bash', { command: 'git push' }), /this push waits/);
  assert.equal(step('bash', { command: 'npm test' }), undefined);

  // a Pi that answers one question, or that another agent started, hears no yes
  on.input({ text: 'Task: done, commit it', source: 'interactive' }, { ...at('s3'), mode: 'json' });
  held(step('bash', commit, 's3'), /waits for the owner/);
  process.env.PI_SESSION_ID = 'the agent that started it';
  const under = {};
  (await import(pathToFileURL(join(app, '.pi/extensions/stop-points.js')).href)).default({ on: (event, run) => { under[event] = run; } });
  delete process.env.PI_SESSION_ID;
  under.input({ text: 'done', source: 'interactive' }, at('s4'));
  held(step('bash', commit, 's4'), /waits for the owner/);
  // but it can take one back
  say('done', 'interactive', 's5');
  assert.equal(step('bash', commit, 's5'), undefined);
  on.input({ text: 'Wait, do not commit that yet', source: 'interactive' }, { ...at('s5'), mode: 'print' });
  held(step('bash', commit, 's5'), /waits for the owner/);
  // its settings can leave the extension out
  held(step('write', { path: '.pi/settings.json' }), /settings\.json/);
  held(step('bash', { command: `echo '{"extensions":["-x"]}' > ~/.pi/agent/settings.json` }), /settings\.json/);

  held(step('write', { path: 'src/a.ts' }), /code in the main folder/);
  held(step('edit', { path: pathToFileURL(join(app, '.cairvio/levels.json')).href }), /levels\.json/);
  held(step('edit', { path: '~/.codex/hooks.json' }), new RegExp('hooks'));
  held(step('write', {}), /file path/i);
  assert.equal(step('write', { path: 'notes.md' }), undefined);
  assert.equal(step('read', { path: 'src/a.ts' }), undefined);

  // a "wait" that could not be noted doesn't leave the earlier "done" standing
  process.env.PATH = '';
  say('wait');
  process.env.PATH = bin + delimiter + path;
  held(step('bash', commit), /could not note/);
});

test('the check says that Pi loads the project file only in a trusted project', t => {
  const root = mkdtempSync(join(tmpdir(), 'cairvio-pi-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.throws(() => check({ worktreeRoot: root }), /Missing/);
  mkdirSync(join(root, '.pi/extensions'), { recursive: true });
  writeFileSync(join(root, '.pi/extensions/stop-points.js'), PLUGIN_SOURCE);
  assert.match(check({ worktreeRoot: root }), /only in a project you trust/);
  writeFileSync(join(root, '.pi/extensions/stop-points.js'), PLUGIN_SOURCE.replace('block: true', 'block: false'));
  assert.throws(() => check({ worktreeRoot: root }), /Tampered/);
});
