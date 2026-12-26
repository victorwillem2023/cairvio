// Unity itself says whether a game compiles and its tests pass. A stand-in for Unity's command line answers here.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { functionsIn } from '../payload/workflow/tools/lib/funclen.mjs';
import { compileErrors, readByUnity, readReport, verdict } from '../payload/workflow/tools/lib/unity.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs');
const REPORT = (failed) => `<?xml version="1.0"?><test-run id="2" total="2" passed="${failed ? 1 : 2}" failed="${failed ? 1 : 0}"><test-suite><test-case id="1" fullname="Ball.Rolls" result="Passed"/><test-case id="2" fullname="Ball.Stops" result="${failed ? 'Failed' : 'Passed'}">${failed ? '<failure><message><![CDATA[  Expected: 0\n  But was: 3]]></message></failure>' : ''}</test-case></test-suite></test-run>`;
/** What the stand-in does: it notes each call, gives a new script its .meta, and reads what to answer from the game's own code. */
const STAND_IN = `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [what, game, , , , out] = process.argv.slice(2);
appendFileSync(process.env.UNITY_CALLS, what + '\\n');
const code = game + '/Assets/Ball.cs', text = readFileSync(code, 'utf8');
if (!existsSync(code + '.meta')) writeFileSync(code + '.meta', 'guid: b1\\n');
if (text.includes('BROKEN')) { console.log('Assets/Ball.cs(3,9): error CS1002: ; expected\\nAssets/Ball.cs(3,9): error CS1002: ; expected'); process.exit(6); }
if (text.includes('STUMBLE') && !existsSync(game + '/Library/repaired')) { mkdirSync(game + '/Library', { recursive: true }); writeFileSync(game + '/Library/repaired', ''); console.log('package.json cannot be found'); process.exit(6); }
if (text.includes('CRASH')) { console.log('crashed'); process.exit(6); }
const failed = text.includes('WRONG');
writeFileSync(out, failed ? ${JSON.stringify(REPORT(true))} : ${JSON.stringify(REPORT(false))});
process.exit(failed ? 8 : 0);
`;

function place(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-unity-'))), root = join(dir, 'game'), tools = join(dir, 'tools'), calls = join(dir, 'calls.txt');
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const put = (all, at = root) => { for (const [f, text] of Object.entries(all)) { mkdirSync(dirname(join(at, f)), { recursive: true }); writeFileSync(join(at, f), text); } };
  put({ 'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.7.1f1\n', 'Packages/manifest.json': '{}\n', '.gitignore': 'Library/\nTemp/\n', 'Assets/Ball.cs': 'class Ball {}\n', 'Assets/Ball.cs.meta': 'guid: a1\n', 'docs/notes.md': 'x\n' });
  put({ 'unity.mjs': STAND_IN, unity: `#!/bin/sh\nexec "${process.execPath}" "${join(tools, 'unity.mjs')}" "$@"\n`, 'unity.cmd': `@"${process.execPath}" "${join(tools, 'unity.mjs')}" %*\r\n` }, tools);
  chmodSync(join(tools, 'unity'), 0o755);
  const { NODE_TEST_CONTEXT: _, CI: _ci, ...own } = process.env, path = (own.PATH ?? own.Path).split(delimiter).filter((f) => !/unity/i.test(f)).join(delimiter);
  delete own.Path;
  const env = { ...own, CAIRVIO_HOME: join(dir, 'home'), UNITY_CALLS: calls, LOCALAPPDATA: join(dir, 'local') };
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', ...a], { cwd: root, env, encoding: 'utf8', windowsHide: true });
  const run = (args, { unity = true, cwd = root } = {}) => { const r = spawnSync(process.execPath, [bin, ...args], { cwd, env: { ...env, PATH: unity ? tools + delimiter + path : path }, encoding: 'utf8', windowsHide: true }); return { ...r, all: r.stdout + r.stderr }; };
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'test@example.com');
  assert.equal(run(['init']).status, 0);
  git('add', '-A'); git('commit', '-qm', 'init');
  return { dir, root, put, git, run, calls: () => (existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').length - 1 : 0) };
}

test('Unity compiles and tests the game, once for the same files', t => {
  const { put, git, run, calls } = place(t);
  git('checkout', '-qb', 'work');
  put({ 'docs/notes.md': 'y\n' });
  assert.match(run(['gate']).stdout, /^ok   typecheck .*nothing changed that Unity reads/m);
  assert.equal(calls(), 0);

  put({ 'Assets/Ball.cs': 'class Ball { BROKEN }\n' });
  const broken = run(['gate']);
  assert.notEqual(broken.status, 0);
  assert.match(broken.all, /Assets\/Ball\.cs:3: ; expected \(CS1002\)/);

  put({ 'Assets/Ball.cs': 'class Ball { WRONG }\n' });
  const wrong = run(['gate']);
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.all, /1 of 2 Unity tests failed/);
  assert.match(wrong.all, /Ball\.Stops: Expected: 0/);

  put({ 'Assets/Ball.cs': 'class Ball { int size; }\n' });
  const good = run(['gate']);
  assert.equal(good.status, 0, good.all);
  assert.match(good.stdout, /^ok   typecheck .*Unity compiled the code, and 2 of its 2 tests passed/m);
  const before = calls();
  put({ 'docs/notes.md': 'z\n' });
  assert.match(run(['gate']).stdout, /earlier, on the same files/);
  assert.equal(calls(), before);
  // --fresh asks Unity again even on the same files
  const fresh = run(['gate', '--fresh']);
  assert.equal(fresh.status, 0, fresh.all);
  assert.doesNotMatch(fresh.stdout, /earlier, on the same files/);
  assert.equal(calls(), before + 1);
});

test('Unity is asked once more when it stopped halfway, and only then', t => {
  const { put, git, run, calls } = place(t);
  git('checkout', '-qb', 'work');
  put({ 'Assets/Ball.cs': 'class Ball { STUMBLE }\n' });
  const good = run(['gate']);
  assert.equal(good.status, 0, good.all);
  assert.equal(calls(), 2);
  put({ 'Assets/Ball.cs': 'class Ball { CRASH }\n' });
  const bad = run(['gate']);
  assert.notEqual(bad.status, 0);
  assert.match(bad.all, /Unity stopped before it was done/);
  assert.equal(calls(), 4);
  put({ 'Assets/Ball.cs': 'class Ball { WRONG }\n' });
  assert.notEqual(run(['gate']).status, 0);
  assert.equal(calls(), 5);
});

test('without Unity the game is not checked, and never called good', t => {
  const { put, git, run } = place(t);
  git('checkout', '-qb', 'work'); put({ 'Assets/Ball.cs': 'class Ball { BROKEN }\n' });
  const gate = run(['gate'], { unity: false });
  assert.equal(gate.status, 0, gate.all);
  assert.match(gate.stdout, /^off  typecheck \(not checked\) - Unity's command line isn't on this computer/m);
});

test('the first check in a new folder starts from what Unity prepared in the main folder', t => {
  const { dir, root, put, git, run } = place(t);
  put({ 'Library/ArtifactDB': 'made', 'Library/Artifacts/00/a': 'made', 'Library/PackageCache/x/package.json': 'made', 'Library/EditorInstance.json': 'left out' });
  const made = run(['session', 'jump']);
  assert.equal(made.status, 0, made.all);
  git('worktree', 'add', '-q', '-b', 'short', join(dir, 'short'));
  const session = join(dir, /folder: (.+)/.exec(made.stdout)[1].trim().split(/[\\/]/).pop());
  assert.ok(!existsSync(join(session, 'Library')));
  for (const folder of [session, join(dir, 'short')]) {
    assert.match(run(['gate', '--all', '--fresh'], { cwd: folder, unity: false }).stdout, /^off  typecheck/m);
    assert.ok(!existsSync(join(folder, 'Library')), 'nothing is copied for a Unity that is not here');
    put({ 'Assets/Ball.cs': `class Ball { int in${folder === session ? 'Session' : 'Short'}; }\n` }, folder);
    assert.match(run(['gate', '--all'], { cwd: folder }).stdout, /^ok   typecheck .*started from a copy of what Unity prepared/m);
    assert.equal(readFileSync(join(folder, 'Library/Artifacts/00/a'), 'utf8'), 'made');
    assert.ok(existsSync(join(folder, 'Library/PackageCache/x/package.json')));
    assert.ok(!existsSync(join(folder, 'Library/EditorInstance.json')));
  }
  assert.ok(existsSync(join(root, 'Library/EditorInstance.json')));
});

test('what Unity says is read as it is meant', () => {
  assert.deepEqual(compileErrors('x\nAssets\\My Game\\A.cs(4,2): error CS0103: The name \'b\' does not exist\r\nAssets/B.cs(1,1): warning CS0168: unused'), ["Assets/My Game/A.cs:4: The name 'b' does not exist (CS0103)"]);
  assert.equal(readReport('no report'), null);
  const none = readReport('<test-run total="0" passed="0" failed="0"></test-run>');
  assert.match(verdict({ code: 0 }, none).note, /no Unity tests yet/);
  // no report, no pass
  assert.match(verdict({ code: 0 }, null).off, /no report/);
  assert.match(verdict({ code: 6, out: 'another Unity instance is running with this project open' }, null).off, /open in Unity/);
  assert.match(verdict({ code: 6, out: 'The project at C:/x is already open in a running Editor (PID 108632)' }, null).off, /open in Unity/);
  assert.match(verdict({ code: 11 }, null).off, /isn't on this computer/);
  assert.equal(verdict({ code: 6, out: 'crashed' }, null).ok, false);
  assert.equal(verdict({ code: 0, out: 'Assets/B.cs(1,1): error CS1002: ; expected' }, readReport(REPORT(false))).ok, false);
  assert.ok(readByUnity('my game/Assets/a.cs', 'my game') && !readByUnity('docs/a.md', '.'));
});

test('the methods of a C# file are found, however they are written', () => {
  const text = `public class Player : MonoBehaviour
{
    [SerializeField] private float speed = 3f;
    public Player(int a) : base(a)
    {
    }
    void Update()
    {
        foreach (var hit in hits) { Take(hit); }
        if (Input.GetKey(KeyCode.Space))
        {
            Jump(2);
        }
        return Go(3);
    }
    [ContextMenu("Go")] public static async Task<List<(int, string)>> LoadAll<T>(string from, int[] of) where T : class {
    }
    IEnumerator IRunner.Run()
    {
    }
    public int Lives => Count(3);
    public abstract void Later(int a);
    private int[] Sorted(
        int a,
        int b)
    {
    }
}`;
  assert.deepEqual(functionsIn('Player.cs', text).map((f) => f.name), ['Player', 'Update', 'LoadAll', 'Run', 'Sorted']);
});

test('a Unity game that an older Cairvio took for TypeScript is checked by Unity after an update', t => {
  const { root, put, git, run } = place(t);
  const doc = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8'));
  const old = { ...doc, language: 'typescript', commands: { test: 'npm test', typecheck: 'npm run typecheck' }, roots: ['src', 'tests', 'scripts'], tests: '**/*.test.ts' };
  put({ 'cairvio.json': JSON.stringify(old, null, 2) });
  rmSync(join(root, 'tests/unity.test.mjs'));
  git('add', '-A'); git('commit', '-qm', 'as before');
  const sync = run(['sync']);
  assert.equal(sync.status, 0, sync.all);
  assert.match(sync.stdout, /a game made in Unity/);
  const now = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8'));
  assert.equal(now.language, 'unity');
  assert.equal(now.commands.test, doc.commands.test);
  assert.equal(now.commands.typecheck, undefined);
  // other rules come with it, and only the owner says yes to that
  const first = run(['gate', '--all']);
  assert.match(first.all, /^FAIL loosened[\s\S]*--ok-loosened/m);
  git('add', '-A'); git('commit', '-qm', 'a Unity game');
  const gate = run(['gate', '--all']);
  assert.equal(gate.status, 0, gate.all);
  assert.match(gate.stdout, /^ok   typecheck .*Unity compiled the code/m);
  assert.doesNotMatch(run(['sync']).stdout, /a game made in/);

  // an app that has a game beside it, and a test command of the owner's own, stay what they are
  put({ 'cairvio.json': JSON.stringify(old, null, 2), 'tsconfig.json': '{}\n' });
  assert.doesNotMatch(run(['sync']).stdout, /a game made in/);
  rmSync(join(root, 'tsconfig.json'));
  put({ 'cairvio.json': JSON.stringify({ ...old, commands: { test: 'node check.mjs' } }, null, 2) });
  run(['sync']);
  assert.equal(JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8')).commands.test, 'node check.mjs');
});
