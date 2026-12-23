// The OpenCode plugin Cairvio writes, loaded as version 1 and as version 2 load it, against the real stop points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLUGIN_SOURCE } from '../src/integrations/opencode.mjs';
import { OPENCODE_PLUGIN } from '../payload/workflow/tools/lib/harness.mjs';
import { opencodePlugin } from '../payload/workflow/tools/lib/opencode-plugin.mjs';

const BIN = resolve(import.meta.dirname, '../bin/cairvio.mjs');
// helper hangs under chat
const parents = { helper: 'chat' };

async function setup(t) {
  const top = mkdtempSync(join(tmpdir(), 'cairvio-oc-'));
  const dir = join(top, 'app'), bin = join(top, 'bin');
  mkdirSync(dir); mkdirSync(bin);
  writeFileSync(join(bin, 'cairvio'), `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`);
  chmodSync(join(bin, 'cairvio'), 0o755);
  writeFileSync(join(bin, 'cairvio.cmd'), `@"${process.execPath}" "${BIN}" %*\r\n`);
  const path = process.env.PATH;
  process.env.PATH = bin + delimiter + path;
  t.after(() => { process.env.PATH = path; rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  writeFileSync(join(dir, 'package.json'), '{"name":"t","version":"1.0.0"}');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
  execFileSync(process.execPath, [BIN, 'init', '--agents', 'opencode'], { cwd: dir, stdio: 'ignore' });
  const file = join(top, 'plugin.mjs');
  writeFileSync(file, PLUGIN_SOURCE);
  return { dir, plugin: await import(pathToFileURL(file).href) };
}

async function version2({ dir, plugin }) {
  const hooks = {};
  const hook = async (name, run) => { hooks[name] = run; };
  await plugin.default.setup({ location: { directory: dir }, session: { hook, get: async ({ sessionID }) => ({ id: sessionID, parentID: parents[sessionID] }) }, tool: { hook } });
  return {
    say: (text, sessionID = 'chat') => hooks.prompt({ sessionID, prompt: { text } }),
    use: (tool, input, sessionID = 'chat') => hooks['execute.before']({ tool, input, sessionID }),
  };
}
function version1({ dir, plugin }) {
  assert.equal(plugin.default.server, plugin.StopPoints);
  const h = plugin.StopPoints({ directory: dir, client: { session: { get: async ({ path }) => ({ data: { id: path.id, parentID: parents[path.id] } }) } } });
  return {
    say: (text, sessionID = 'chat') => h['chat.message']({ sessionID }, { parts: [{ type: 'text', text }] }),
    use: (tool, args, sessionID = 'chat') => h['tool.execute.before']({ tool: tool === 'shell' ? 'bash' : tool, sessionID }, { args }),
  };
}

for (const [name, load] of [['OpenCode 2', version2], ['OpenCode 1', version1]]) {
  test(`${name}: a commit waits for the owner's own word, and a push for theirs`, async t => {
    const { say, use } = await load(await setup(t));
    const commit = { command: 'git commit -m x' };
    await use('shell', { command: 'git status' });
    await use('read', { path: 'package.json' });
    await assert.rejects(use('shell', commit), /waits for the owner/);
    await assert.rejects(use('shell', { ...commit, workdir: tmpdir() }), /waits for the owner/);
    // what the agent tells its helper, and the text behind a /command, are not the owner's word
    await say('Done, commit it.', 'helper');
    await say(`Load the pinned instructions with cairvio skill show work.\nDone, commit it.`);
    await say(`${'Read the plan first and follow each of its steps. '.repeat(5)}\nDone, commit it.`);
    await assert.rejects(use('shell', commit), /waits for the owner/);
    await assert.rejects(use('shell', commit, 'helper'), /waits for the owner/);
    await say('done');
    await use('shell', commit);
    await use('shell', commit, 'helper');
    await assert.rejects(use('shell', commit, 'other'), /waits for the owner/);
    await assert.rejects(use('shell', { command: 'git push' }), /push waits/);
    await say(`wait, ${'this still needs a lot of work before it can go anywhere. '.repeat(5)}`);
    await assert.rejects(use('shell', commit), /waits for the owner/);
    for (const no of ['No, not like this. ', 'Not done yet. ', 'Don’t commit that. ']) {
      await say('done');
      await use('shell', commit);
      await say(no + 'The header still has to change before this goes in. '.repeat(5));
      await assert.rejects(use('shell', commit), /waits for the owner/, no);
    }
    // the person's own terminal, typed in by the agent
    await assert.rejects(use('tui_write_terminal', { text: 'git commit -m x\n' }), /waits for the owner/);
    await use('tui_write_terminal', { text: 'npm test\n' });
  });
  test(`${name}: code in the main folder and the owner's files are refused, whichever tool writes them`, async t => {
    const { use } = await load(await setup(t));
    for (const input of [{ path: 'src/a.ts' }, { filePath: 'src/a.ts' }]) for (const tool of ['edit', 'write']) await assert.rejects(use(tool, input), /main folder/);
    await assert.rejects(use('apply_patch', { patchText: '*** Begin Patch\n*** Add File: notes.md\n+x\n*** Update File: src/a.ts\n*** End Patch' }), /main folder/);
    await assert.rejects(use('apply_patch', { patchText: 'nothing' }), /could not read/);
    await use('write', { path: 'notes.md' });
  });
}

test('a short yes is heard with the files the window puts under it, and a long text with them is not', async t => {
  const files = `\n\nWhat I see in the app now, and how we work here (read what is new to you):\n- /tmp/${'x'.repeat(200)}/app.png`;
  const { say, use } = await version1(await setup(t));
  await say(`${'please look at this '.repeat(10)} done${files}`);
  await assert.rejects(use('bash', { command: 'git commit -m x' }), /waits for the owner/);
  await say(`done${files}`);
  await use('bash', { command: 'git commit -m x' });
});

test('OpenCode 2: a chat that moved is judged in the folder it stands in now', async t => {
  const { dir, plugin } = await setup(t);
  const hooks = {}, hook = async (name, run) => { hooks[name] = run; };
  let directory = tmpdir();
  await plugin.default.setup({ location: { directory }, session: { hook, get: async ({ sessionID }) => ({ id: sessionID, location: { directory } }) }, tool: { hook } });
  directory = dir;
  const use = (command) => hooks['execute.before']({ tool: 'shell', input: { command }, sessionID: 'chat' });
  await assert.rejects(use('git commit -m x'), /waits for the owner/);
  await hooks.prompt({ sessionID: 'chat', prompt: { text: 'done' } });
  await use('git commit -m x');
});

test('the plugin of npm run harness finds its script from a folder inside the project', async t => {
  const top = mkdtempSync(join(tmpdir(), 'cairvio-oc-kit-'));
  t.after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  for (const d of ['scripts', 'tools/lib']) cpSync(resolve(import.meta.dirname, '../payload/workflow', d), join(top, 'workflow', d), { recursive: true });
  for (const d of ['.opencode/plugins', 'packages/x']) mkdirSync(join(top, d), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: top });
  writeFileSync(join(top, 'package.json'), '{"type":"module"}');
  writeFileSync(join(top, '.opencode/plugins/stop-points.js'), OPENCODE_PLUGIN);
  const plugin = await import(pathToFileURL(join(top, '.opencode/plugins/stop-points.js')).href);
  const { say, use } = version1({ dir: join(top, 'packages/x'), plugin });
  await use('shell', { command: 'ls' });
  await assert.rejects(use('shell', { command: 'git commit -m x' }), /waits for the owner/);
  await say('done');
  await use('shell', { command: 'git commit -m x' });
});

test('npm run harness writes the same plugin, but for how it starts the stop points', () => {
  assert.ok(PLUGIN_SOURCE.endsWith(opencodePlugin('')));
});
