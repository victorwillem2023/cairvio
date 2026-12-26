// A game made in a real engine is known by its files, and gets checks that need no engine.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { engineIn } from '../src/engines.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs');
const meta = (id, more = '') => `fileFormatVersion: 2\nguid: ${id}\n${more}`;
const UNITY = {
  'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.7.1f1\n', 'Packages/manifest.json': '{}\n', '.gitignore': 'Library/\n',
  'ProjectSettings/EditorBuildSettings.asset': 'EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Main\n      Room.unity\n    guid: a3\n  - enabled: 0\n    path: Assets/Old.unity\n',
  'Assets/Scripts.meta': meta('a1', 'folderAsset: yes\n'), 'Assets/Scripts/Ball.cs': 'public class Ball {\n}\n', 'Assets/Scripts/Ball.cs.meta': meta('a2'),
  'Assets/Main Room.unity': '%YAML 1.1\n', 'Assets/Main Room.unity.meta': meta('a3'), 'Assets/Empty.meta': meta('a4', 'folderAsset: yes\n'),
};
const GODOT = { 'project.godot': '[application]\nrun/main_scene="res://main.tscn"\n', 'main.tscn': '[gd_scene]\n', 'player/player.gd': 'extends Node\n',
  // what Godot makes itself, a folder git doesn't keep, and a script inside a scene
  'built.tscn': 'load_path = "res://.godot/imported/a.ctex"\nfolder_colors={ "res://art/": "red" }\nscript/source = "preload(\\"res://main.tscn\\")"\n' };
/** As people write them: long, deep, with notes to themselves and the same thing twice. */
const LONG = `public class Big {\n${Array.from({ length: 90 }, (_, i) => `  void Do${i}(int a) {\n    // TODO later\n    if (a > 1) { if (a > 2) { if (a > 3) { while (a > 4) {\n      try { a--; } catch { }\n    } } } }\n  }\n`).join('')}}\n`;

function place(t, files, under = '') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-engine-'))), root = join(dir, 'game-repo');
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const put = all => { for (const [f, text] of Object.entries(all)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); } };
  put(Object.fromEntries(Object.entries(files).map(([f, text]) => [under + f, text])));
  // without this one, a test that starts tests passes them all without running any
  const { NODE_TEST_CONTEXT: _, ...own } = process.env, env = { ...own, CAIRVIO_HOME: join(dir, 'home'), LOCALAPPDATA: join(dir, 'local') };
  // these tests are about a computer without Unity, also on one that has it
  for (const k of Object.keys(env)) if (/^path$/i.test(k)) env[k] = env[k].split(delimiter).filter((f) => !/unity/i.test(f)).join(delimiter);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', ...a], { cwd: root, env, windowsHide: true });
  git('init', '-q', '-b', 'main');
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { cwd: root, env, encoding: 'utf8', windowsHide: true });
  const check = file => spawnSync(process.execPath, ['--test', join(root, file)], { cwd: root, env, encoding: 'utf8', windowsHide: true });
  const settings = () => JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8'));
  return { root, env, put, git, run, check, settings };
}

test('a Unity game is set up as one, and its checks pass at a commit', t => {
  const { root, put, git, run, settings } = place(t, { ...UNITY, 'Assets/Scripts/Big.cs': LONG, 'Assets/Scripts/Big.cs.meta': meta('a9') }, "Vic's $& roller/");
  const init = run('init');
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, /only Unity can say whether the code compiles/);
  const { language, commands, roots } = settings();
  assert.deepEqual([language, commands.typecheck, roots[0]], ['unity', undefined, "Vic's $& roller/Assets"]);
  // Big.cs is from before: it may stay, and new code like it may not
  assert.match(run('gate').stdout, /FAIL size[\s\S]*Big\.cs/);
  const kept = run('gate', '--update-baseline', '--allow-growth', 'it was there');
  assert.equal(kept.status, 0, kept.stdout + kept.stderr);
  git('add', '-A'); git('commit', '-qm', 'init');
  git('checkout', '-qb', 'work'); put({ "Vic's $& roller/Assets/Scripts/Ball.cs": 'public class Ball {\n  int size;\n}\n' });
  const gate = run('gate');
  assert.equal(gate.status, 0, gate.stdout + gate.stderr);
  assert.match(gate.stdout, /typecheck \(not checked\) - Unity's command line isn't on this computer/);
  for (const name of ['size', 'functions', 'nesting', 'naming', 'copies']) assert.match(gate.stdout, new RegExp(`^ok   ${name} `, 'm'));
  // which part uses which is read by none of these, so none of them says it is fine
  for (const name of ['layers', 'circles', 'reuse']) assert.match(gate.stdout, new RegExp(`^off  ${name} \\(not checked\\) - .*Unity game`, 'm'));
  assert.match(gate.stdout, /^ok   tests /m);
  put({ "Vic's $& roller/Assets/Scripts/ball_spin.cs": 'public interface Hittable {\n  void take_hit();\n}\npublic class ball_spin : Hittable\n{\n  public void take_hit()\n  {\n  }\n}\n' });
  const names = run('gate');
  assert.notEqual(names.status, 0);
  for (const said of [/file name "ball_spin" is not PascalCase/, /class "ball_spin" is not PascalCase/, /interface "Hittable" does not start with I/, /method "take_hit" is not PascalCase/]) assert.match(names.stdout, said);
  rmSync(join(root, "Vic's $& roller/Assets/Scripts/ball_spin.cs"));
  // a change that only removes a file is one the checks are for
  git('commit', '-qam', 'work'); git('checkout', '-q', 'main'); git('checkout', '-qb', 'away');
  git('rm', '-q', "Vic's $& roller/Assets/Scripts/Ball.cs");
  const away = run('gate');
  assert.notEqual(away.status, 0);
  assert.match(away.stdout + away.stderr, /Ball\.cs\.meta/);
});

test('the checks of a Unity game find what breaks its scenes', t => {
  const { root, put, run, check } = place(t, UNITY), file = 'tests/unity.test.mjs';
  assert.equal(run('init').status, 0);
  assert.equal(check(file).status, 0, check(file).stdout);
  const broken = (change, back, said) => { change(); const r = check(file); assert.notEqual(r.status, 0); assert.match(r.stdout, said); back(); };
  const at = f => join(root, f), move = (a, b) => renameSync(at(a), at(b));
  broken(() => move('Assets/Scripts/Ball.cs', 'Assets/Scripts/Roll.cs'), () => move('Assets/Scripts/Roll.cs', 'Assets/Scripts/Ball.cs'), /Ball\.cs\.meta/);
  broken(() => put({ 'Assets/Two.cs': '', 'Assets/Two.cs.meta': meta('a2') }), () => ['Assets/Two.cs', 'Assets/Two.cs.meta'].forEach(f => rmSync(at(f))), /same guid/);
  broken(() => { move('Assets/Main Room.unity', 'Assets/Hall.unity'); move('Assets/Main Room.unity.meta', 'Assets/Hall.unity.meta'); }, () => { move('Assets/Hall.unity', 'Assets/Main Room.unity'); move('Assets/Hall.unity.meta', 'Assets/Main Room.unity.meta'); }, /the build names Assets\/Main Room\.unity/);
  broken(() => put({ 'Assets/Main Room.unity': '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> work\n' }), () => put({ 'Assets/Main Room.unity': '%YAML 1.1\n' }), /merge marks/);
  assert.equal(check(file).status, 0);
});

test('an Unreal game is set up as one, and its checks find what is missing', t => {
  const { root, put, git, run, check, settings } = place(t, {
    'Coins.uproject': '\uFEFF{ "FileVersion": 3, "Modules": [{ "Name": "Coins" }] }\n', 'Source/Coins/Coins.Build.cs': 'class Coins {}\n', 'Source/Coins/Coin.cpp': 'int a;\n',
    'Config/DefaultEngine.ini': '[/Script/EngineSettings.GameMapsSettings]\r\nGameDefaultMap=/Game/Old\r\nGameDefaultMap=/Game/Saved/main.main\r\nEditorStartupMap=/Engine/Maps/Templates/OpenWorld\r\n', 'Content/Saved/Main.umap': 'x', 'Content/x.h/a.txt': 'x', '.gitignore': '/Saved/\n',
  });
  assert.equal(run('init').status, 0);
  assert.deepEqual([settings().language, settings().roots[0]], ['unreal', 'Source']);
  git('add', '-A'); git('commit', '-qm', 'init'); git('checkout', '-qb', 'work'); put({ 'Source/Coins/Coin.cpp': 'int b;\n' });
  const gate = run('gate'), file = 'tests/unreal.test.mjs';
  assert.equal(gate.status, 0, gate.stdout + gate.stderr);
  renameSync(join(root, 'Content/Saved/Main.umap'), join(root, 'Content/Saved/Hall.umap'));
  assert.match(check(file).stdout, /GameDefaultMap names Saved\/main/);
  renameSync(join(root, 'Content/Saved/Hall.umap'), join(root, 'Content/Saved/Main.umap'));
  rmSync(join(root, 'Source/Coins/Coins.Build.cs'));
  assert.match(check(file).stdout, /names the module Coins/);
  put({ 'Source/Coins/Coins.Build.cs': '', 'Config/DefaultEngine.ini': Buffer.from('\uFEFFEditorStartupMap = /Game/Gone\r\n', 'utf16le') });
  assert.match(check(file).stdout, /EditorStartupMap names Gone/);
  put({ 'Coins.uproject': '<<<<<<< HEAD\n{}\n' });
  assert.match(check(file).stdout, /has merge marks/);
});

test('a Godot game is no TypeScript project, and a test of its own stays the test', t => {
  const a = place(t, GODOT);
  assert.equal(a.run('init').status, 0);
  assert.deepEqual([a.settings().language, a.settings().roots.includes('player')], ['godot', true]);
  assert.equal(a.check('tests/godot.test.mjs').status, 0);
  // what is wrong in the scripts beside the game still counts
  a.git('add', '-A'); a.git('commit', '-qm', 'init'); a.git('checkout', '-qb', 'work');
  assert.match(a.run('gate').stdout, /^off  circles \(not checked\)/m);
  a.put({ 'tests/one.mjs': "import './two.mjs';\n", 'tests/two.mjs': "import './one.mjs';\n" });
  assert.match(a.run('gate').stdout, /tests\/one\.mjs <-> tests\/two\.mjs import each other in a circle/);
  const b = place(t, { ...GODOT, 'package.json': '{"scripts":{"test":"node --test"}}' });
  assert.equal(b.run('init').status, 0);
  assert.equal(b.settings().commands.test, 'npm test');
});

test('an older Cairvio says that it has to be updated, instead of calling the settings wrong', t => {
  const { root, env, put, run, settings } = place(t, GODOT);
  assert.equal(run('init').status, 0);
  put({ 'cairvio.json': JSON.stringify({ ...settings(), version: '99.0.0', language: 'something-new' }) });
  for (const verb of ['gate', 'doctor', 'status', 'update']) assert.match(run(verb).stderr, /requires Cairvio 99\.0\.0.*update Cairvio here/, verb);
  // the agent's steps stay refused, and what the person says still arrives with the reason
  const step = spawnSync(process.execPath, [bin, 'stop-points', '--tool'], { cwd: root, env, encoding: 'utf8', windowsHide: true, input: JSON.stringify({ session_id: 'a', tool_input: { command: 'ls' } }) });
  assert.equal(step.status, 2);
  assert.match(step.stderr, /update Cairvio here/);
  const said = spawnSync(process.execPath, [bin, 'stop-points', '--prompt'], { cwd: root, env, encoding: 'utf8', windowsHide: true, input: JSON.stringify({ session_id: 'a', prompt: 'hello' }) });
  assert.deepEqual([said.status, /update Cairvio here/.test(said.stdout)], [0, true]);
  put({ 'cairvio.json': JSON.stringify({ ...settings(), version: run('version').stdout.trim() }) });
  assert.match(run('gate').stderr, /unsupported language/);
});

test('a game beside an app does not take the project over', t => {
  const { root, put, run } = place(t, GODOT, 'game/');
  assert.deepEqual(engineIn(root), { engine: 'godot', folder: 'game' });
  put({ 'package.json': '{"dependencies":{"react":"1.0.0"}}' });
  assert.equal(engineIn(root), null);
  put({ 'package.json': '{"workspaces":["packages/*"]}' });
  assert.equal(engineIn(root), null);
  assert.deepEqual(engineIn(root, 'godot'), { engine: 'godot', folder: 'game' });
  assert.match(run('init', '--lang', 'unity').stderr, /no Unity project/);
});
