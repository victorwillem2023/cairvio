// The OpenCode plugin Cairvio writes, loaded as version 1 and as version 2 load it, against the real stop points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLUGIN_SOURCE } from '../src/integrations/opencode.mjs';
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
  });
  test(`${name}: code in the main folder and the owner's files are refused, whichever tool writes them`, async t => {
    const { use } = await load(await setup(t));
    for (const input of [{ path: 'src/a.ts' }, { filePath: 'src/a.ts' }]) for (const tool of ['edit', 'write']) await assert.rejects(use(tool, input), /main folder/);
    await assert.rejects(use('apply_patch', { patchText: '*** Begin Patch\n*** Add File: notes.md\n+x\n*** Update File: src/a.ts\n*** End Patch' }), /main folder/);
    await assert.rejects(use('apply_patch', { patchText: 'nothing' }), /could not read/);
    await use('write', { path: 'notes.md' });
  });
}

test('npm run harness writes the same plugin, but for how it starts the stop points', () => {
  assert.ok(PLUGIN_SOURCE.endsWith(opencodePlugin('')));
});
