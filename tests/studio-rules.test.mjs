// The rules of a studio: one place for everyone, only a person changes them, and a drive that is away never lifts them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PLUGIN_SCHEMA } from '../src/plugin-format.mjs';
import { followRules, setRules, studioRules } from '../src/studio-rules.mjs';
import { setStudio } from '../src/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'cairvio rules ')), BIN = fileURLToPath(new URL('../bin/cairvio.mjs', import.meta.url));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => { const d = join(root, String(n++)); mkdirSync(d); return d; };
const team = async () => { const folder = fresh(), [sam, kim] = [fresh(), fresh()]; await setStudio(sam, folder); await setStudio(kim, folder); return { folder, sam, kim }; };
const MARKS = /^(?:CLAUDECODE|CODEX_.*|OPENCODE|ANTIGRAVITY_AGENT|PI_SESSION_ID|CAIRVIO_AGENT|CLAUDE_CODE_.*|AI_AGENT)$/;
const env = home => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !MARKS.test(k))), CAIRVIO_HOME: home });
const run = (home, at, args, more = {}) => { const r = spawnSync(process.execPath, [BIN, ...args], { cwd: at, env: { ...env(home), ...more }, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout, why: r.stderr }; };
const project = () => { const d = fresh(); spawnSync('git', ['init', '-q', d]); return d; };
const plugin = (name, text = 'Do it.') => {
  const d = join(fresh(), name);
  mkdirSync(join(d, 'skills', name), { recursive: true });
  writeFileSync(join(d, 'plugin.json'), JSON.stringify({ $schema: PLUGIN_SCHEMA, name, version: '1.0.0', description: 'Checks something.' }));
  writeFileSync(join(d, 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: Checks something.\n---\n\n${text}\n`);
  return d;
};
const plugins = (home, at) => JSON.parse(run(home, at, ['plugin', 'list', '--json']).out);
const switchOn = (home, at, name) => run(home, at, ['plugin', 'on', name, '--as', plugins(home, at).find(p => p.name === name).print || '0'.repeat(64)]);

test('what one says counts for everyone, also when the drive is away', async () => {
  const { folder, sam, kim } = await team();
  assert.deepEqual(studioRules(fresh()), { offline: false, plugins: null }, 'without a studio there are none');
  setRules(sam, r => ({ ...r, offline: true }));
  assert.equal(await followRules(kim), true);
  assert.equal(studioRules(kim).offline, true);
  renameSync(folder, `${folder} gone`);
  assert.equal(await followRules(kim), false);
  assert.equal(studioRules(kim).offline, true);
  assert.throws(() => setRules(kim, r => ({ ...r, offline: false })), /can't be read now, so nothing changed/);
  assert.equal(studioRules(kim).offline, true);
});

test('rules that can\'t be understood lift nothing, and another studio brings its own', async () => {
  const { folder, sam, kim } = await team(), file = join(folder, 'cairvio-studio.json');
  setRules(sam, r => ({ ...r, offline: true }));
  await followRules(kim);
  for (const text of ['{ half', 'null', '[]', '""', '42', '{ "rules": [] }', '{ "rules": { "offline": "no" } }', '{ "rules": { "offline": false, "plugins": ["jira"] } }', '{ "rules": null }']) {
    writeFileSync(file, text);
    assert.equal(await followRules(kim), false, text);
    assert.equal(studioRules(kim).offline, true, text);
  }
  await setStudio(kim, fresh());
  assert.equal(studioRules(kim).offline, false);
  await setStudio(sam, null);
  assert.equal(studioRules(sam).offline, false);
});

test('only a person changes the rules, and what else stands in the file stays', async () => {
  const { folder, sam } = await team(), at = project();
  for (const args of [['offline', 'off'], ['plugins', 'all'], ['allow', 'jira']]) assert.match(run(sam, at, ['studio', ...args], { CLAUDECODE: '1' }).why, /for a person to change/);
  assert.match(run(sam, at, ['studio', 'offline', 'on']).out, /claude\.ai: nothing goes there\n {2}plugins: all/);
  const doc = JSON.parse(readFileSync(join(folder, 'cairvio-studio.json'), 'utf8'));
  assert.equal(doc.schemaVersion, 1);
  assert.match(doc.is, /parts of a studio/);
  assert.deepEqual(doc.rules, { offline: true, plugins: null });
  assert.match(run(fresh(), at, ['studio', 'offline', 'on']).why, /no folder of a studio yet/);
  assert.match(run(sam, at, ['studio', 'offline', 'maybe']).why, /Usage/);
});

test('a plugin the studio didn\'t choose stops, and works again once it is chosen', async () => {
  const { sam, kim } = await team(), at = project(), from = plugin('ours');
  for (const home of [sam, kim]) { assert.ok(run(home, at, ['plugin', 'add', from]).ok); assert.ok(switchOn(home, at, 'ours').ok); }
  assert.ok(run(kim, at, ['plugin', 'add', plugin('mine')]).ok);
  assert.ok(switchOn(kim, at, 'mine').ok);
  // choosing begins with what is used already
  assert.match(run(sam, at, ['studio', 'plugins', 'chosen']).out, /plugins: only ours/);
  await followRules(kim);
  const now = () => Object.fromEntries(plugins(kim, at).map(p => [p.name, [p.state, p.why]]));
  assert.deepEqual(now(), { mine: ['off', 'Your studio didn\'t choose this plugin.'], ours: ['on', undefined] });
  assert.equal(run(kim, at, ['skill', 'show', 'mine:mine']).ok, false, 'an agent doesn\'t get it');
  assert.ok(run(kim, at, ['skill', 'show', 'ours:ours']).ok);
  assert.match(switchOn(kim, at, 'mine').why, /cannot be switched on: Your studio didn't choose/);
  assert.match(run(sam, at, ['studio', 'allow', 'mine']).why, /no plugin "mine" on this computer/);
  assert.match(run(kim, at, ['studio', 'allow', 'mine']).out, /only mine, ours|only ours, mine/);
  assert.deepEqual(now().mine, ['on', undefined], 'the yes of before still stands');
  assert.match(run(sam, at, ['studio', 'refuse', 'ours']).out, /only mine/);
  await followRules(kim);
  assert.equal(now().ours[0], 'off');
  assert.match(run(sam, at, ['studio', 'plugins', 'all']).out, /plugins: all/);
  await followRules(kim);
  assert.equal(now().ours[0], 'on');
});

test('a name alone is not enough: it is the content the studio looked at, or what comes with Cairvio', async () => {
  const { sam, kim } = await team(), at = project();
  run(sam, at, ['plugin', 'add', plugin('ours')]);
  run(sam, at, ['studio', 'plugins', 'chosen']);
  run(sam, at, ['studio', 'allow', 'ours']);
  run(sam, at, ['studio', 'allow', 'jira']);
  await followRules(kim);
  assert.deepEqual(JSON.parse(run(kim, at, ['plugin', 'free', '--json']).out).map(f => f.name), ['jira']);
  run(kim, at, ['plugin', 'add', plugin('ours', 'Something else.')]);
  run(kim, at, ['plugin', 'add', plugin('jira')]);
  assert.deepEqual(plugins(kim, at).map(p => p.why), ['Your studio chose the one with this name that comes with Cairvio.', 'Your studio chose another version of it.']);
  run(sam, at, ['plugin', 'free', 'jira']);
  assert.equal(plugins(sam, at).find(p => p.name === 'jira').why, undefined);
  const rows = JSON.parse(run(kim, at, ['studio', '--json']).out).plugins;
  assert.equal(rows.find(r => r.name === 'ours').other, true);
});
