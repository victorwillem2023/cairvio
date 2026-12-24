import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { readChanges, readWhole } from '../src/engine/changes';
import { asked, broken, fenced, fromJson, fromTap, guard, guardLine, judged, ofChange, STRONGER, watchedIn, type Watched } from '../src/engine/guards';
import { askedFor } from '../src/engine/intent';
import { withoutPointed } from '../src/engine/pointed';
import { practice, practiceGuard, practiceProject, practicePromiser, practiceReader, practiceSignIn } from '../src/engine/practice';
import { promised, type Known } from '../src/engine/promises';
import { comparePrompt, toPoints } from '../src/engine/reader';
import { Session } from '../src/engine/session';
import { verdict } from '../src/engine/verdict';
import type { Guard, Off, Point } from '../src/shared/types';

vi.setConfig({ testTimeout: 90_000 });
const OWN = mkdtempSync(join(tmpdir(), 'cairvio-guards-'));
// A temp folder of its own: the tests that run cases look for the same leftovers, at the same time.
for (const name of ['TMPDIR', 'TEMP', 'TMP']) process.env[name] = OWN;
const temp = (name = 'cairvio-test-') => mkdtempSync(join(tmpdir(), name));
const CODE = "// don't show more\nexport const most = 5;\nexport function pick(all, city) {\n  if (city) return all.slice(0, most);\n  return all.slice(0, 3);\n}\n";
const off = (find: string, how: Off['how'] | number, file = 'src/pick.js'): Off => ({ file, find, ...(typeof how === 'number' ? { how: 'number', number: how } : { how }) });

describe('the edit that switches a promise off', () => {
  const why = (o: Off, code = CODE) => { const r = broken(code, o); return 'why' in r ? r.why : 'done'; };
  it('writes the edit itself, in one of five ways', () => {
    const now = (o: Off, code = CODE) => { const r = broken(code, o); return 'code' in r ? r.code : r.why; };
    expect(now(off('city) {\n', 'never'))).toMatch(/one place|safe way/);
    expect(now(off('city', 'never'), 'if (city) go();')).toBe('if ((false && (city))) go();');
    expect(now(off('a > 1', 'always'), 'if (x && a > 1) go();')).toBe('if (x && (true || (a > 1))) go();');
    expect(now(off('pick(a)', 'nothing'), 'const x = pick(a);')).toBe('const x = undefined;');
    expect(now(off('go();', 'out'), 'if (x) {\n  go();\n}\n')).toBe('if (x) {\n  ;\n}\n');
    expect(now(off('"x"', 'nothing'), 'function f() { return"x"; }')).toBe('function f() { return undefined; }');
    expect(now(off('a', 'never'), 'const x = !a && b;')).toMatch(/one place|safe way/);
    expect(now(off('a > 1', 'never'), 'const x = a > 1 && b;')).toBe('const x = (false && (a > 1)) && b;');
    expect(now(off('const a = x && y;', 'never'), 'const a = x && y;\nconst b = x && y;')).toBe('const a = (false && (x && y));\nconst b = x && y;');
    expect(now(off('a.b = c', 'nothing'), 'a.b = c;')).toBe('a.b = undefined;');
    expect(now(off('most = 5', 3))).toBe(CODE.replace('most = 5', 'most = 3'));
  });
  it('only takes one whole piece, so words never become code', () => {
    for (const [code, o] of [
      ['migrate1();', off('1()', 2)], ['foo();\n/*\nold;\nresetAll();\n// */\n', off('/*\nold;', 'out')], ['const page = `\nusage;\nresetAll();\n`;\nconst url = `\nhttps://x.y`;', off('const page = `\nusage;', 'out')],
      ['const r = evaluate(input) || "resetAll()";', off('input) || "resetAll()"', 'never')], ['foo("a", "x, resetAll(), 1 // y"\n, 2);', off('"x', 'nothing')], ['function a() {\n  foo();\n}\nfunction b() {\n  foo(1);\n  z();\n}', off('}\nfunction b() {\n  foo(1);', 'out')],
      ['go(x);', off('go', 'nothing')], ['a = 1, b = 2;', off('a = 1, b = 2;', 'nothing')], ['go(x);', off('(x)', 'nothing')], ['const l = [wipeAll, cfg];', off(', cfg', 'never')], ['const s = "Hello " + n;', off('Hello', 'never')], ['f(a.b);', off('b', 'nothing')], ['a.b = c;', off('a.b', 'never')], ['const { a } = b;', off('{ a }', 'nothing')],
      ['x = 5 + 6;', off('5 + 6', 3)], ['x = 5;', off('5', NaN)], ['x = v5;', off('v5', 3)], ['x = "5";', off('5', 3)], ['if (x) go();', off('go();', 'out')], ['x = ;', off('x', 'never')], ['const f = () => {}\n/x|reset()/g.test(s)', off('() => {}', 'nothing')], ['const f = () => {}\n(go)', off('() => {}', 'nothing')], ['x\n<!-- y; reset()', off('x\n<!-- y;', 'out')],
      ['function go({ log }) { log(); }', off(' log ', 'nothing')], ['f(false);', off('false', 'never')], [`x = a${'.a()'.repeat(9000)}; y = 5;`, off('y = 5', 3)],
    ] as const) expect(why(o, code), code).toMatch(/safe way/);
    // the same number in other clothes breaks nothing, and neither does a comment
    expect(why(off('x = 5.0', 5), 'x = 5.0;')).toMatch(/safe way/);
    expect(why(off('at most = 9', 3), `/*\n * at most = 9\n */\n${CODE}`)).toMatch(/safe way/);
    expect(why(off('most = 5', 3), `const g = 'src/**/*.ts';\n${CODE}`)).toBe('done');
  });
  it('leaves alone what never runs, and finds its place whatever ends a line', () => {
    for (const [code, o] of [['type Most = 9;', off('9', 3, 'a.ts')], ['interface Q { a: 1 }\nx();', off('interface Q { a: 1 }', 'out', 'a.ts')], ["import type { A } from 'b';", off("import type { A } from 'b';", 'out', 'a.ts')]] as const) expect(why(o, code), code).toMatch(/safe way/);
    expect(broken('if (x) {\r\n  a();\r\n  b();\r\n}\r\n', off('  a();\n  b();', 'out'))).toEqual({ code: 'if (x) {\r\n  ;\r\n}\r\n' });
  });
  it('reads TypeScript and tags', () => {
    expect(broken('export const A = ({ on }: { on: boolean }) => <p>{on && <b>{5 as number}</b>}</p>;', off('on', 'never', 'src/a.tsx'))).toMatchObject({ why: expect.anything() as string });
    expect(broken('export const A = (p: { on: boolean }) => <p>{p.on && <b>hi</b>}</p>;', off('p.on', 'never', 'src/a.tsx'))).toEqual({ code: 'export const A = (p: { on: boolean }) => <p>{(false && (p.on)) && <b>hi</b>}</p>;' });
  });
  it('never breaks code beside something that deletes, sends or writes', () => {
    for (const line of [
      'await rm(dir);', 'db.delete(user);', 'sendMail(to);', 'chargeCard(x);', 'fetch(url);', 'writeFileSync(a, b);', 'sql`DELETE FROM users`;', 'execFile(cmd);', 'mailer.send(m);', 'bank.pay(x);', 'transfer(a, b);', 'remove(file);', 'user.remove();',
      'drop(t);', 'purge(all);', 'fs.write(fd, x);', 'repo.save(x);', 'axios.post(url, x);', 'stripe.charges.create(x);', 'fetch<Row>(u);', 'fs.rm?.(x);', 'delete all[k];', '$`rm -rf ${x}`;', 'q("delete from users");',
    ]) expect(why(off('dry', 'never'), `if (dry) return;\n${'\n'.repeat(15)}${line}\n`), line).toMatch(/never breaks it/);
  });
  it('may break what only saves in the browser’s own database', () => {
    const shelf = (more = '', first = "import type { A } from './a.ts';") => `${first}\nexport async function open(f: IDBFactory) {\n  const s = await shelf(f);\n  return { keep(...all: A[]) { for (const it of all) s.put(it, it.id); }, remove(id: string) { s.delete(id); ${more} } };\n}\n`;
    const put = off('s.put(it, it.id)', 'nothing', 'src/store.ts');
    expect(broken(shelf(), put)).toEqual({ code: shelf().replace('s.put(it, it.id)', 'undefined') });
    for (const code of [shelf('fetch(url);'), shelf('sendMail(id);'), shelf('window.api.go(id);'), shelf('', "import { api } from './api.ts';"), shelf('', "export * from './api.ts';"), shelf().replace('IDBFactory', 'Client')]) expect(why(put, code), code).toMatch(/never breaks it/);
  });
  it('needs one place in code it knows, and never a test', () => {
    expect(why(off('all', 'never'))).toMatch(/one place/);
    expect(why(off('gone', 'never'))).toMatch(/one place/);
    expect(why(off('most = 5', 3, 'tests/pick.test.js'))).toMatch(/one place/);
    expect(why(off('most = 5', 3, 'src/pick.py'))).toMatch(/JavaScript/);
  });
});

describe('what a run says', () => {
  it('reads both ways to write it down', () => {
    expect([...fromTap('TAP version 13\n# Subtest: a\n    not ok 1 - in \\# it\n      ---\n    ok 2 - fine\n    ok 3 - later # SKIP\nnot ok 1 - a\n')]).toEqual([['in # it', false], ['fine', true], ['a', false]]);
    expect([...fromJson(JSON.stringify({ testResults: [{ assertionResults: [{ title: 'a', status: 'passed' }, { title: 'a', status: 'failed' }, { title: 'b', status: 'pending' }] }] }))]).toEqual([['a', false]]);
  });
  it('is only sure when the test itself ran', () => {
    expect(judged(new Map([['a', true], ['b', true]]), 'a')).toEqual({ state: 'missed' });
    expect(judged(new Map([['a', false], ['b', true]]), 'a')).toEqual({ state: 'caught' });
    expect(judged(new Map([['a', true], ['b', false]]), 'a')).toEqual({ state: 'caught', other: true });
    expect(judged(new Map([['a', false]]), 'a', "      name: 'ReferenceError'\n").state).toBe('unknown');
    expect(judged(new Map([['a', false]]), 'a', '{"failureMessages":["TypeError: x"]}').state).toBe('unknown');
    expect(judged(new Map([['a', false], ['throws TypeError', true]]), 'a', '# Subtest: throws TypeError').state).toBe('caught');
    expect(judged(new Map([['src/x.test.ts', false]]), 'a').state).toBe('unknown');
    expect(judged(null, 'a').state).toBe('unknown');
  });
  it('asks the project’s own runner, and leaves another one alone', () => {
    expect(asked('node --import tsx --test --test-reporter=./q.mjs', 'tests/a.test.ts', '/t/o')!.command).toBe('node --import tsx --test --test-reporter=tap --test-reporter-destination="/t/o" "tests/a.test.ts"');
    expect(asked('npx vitest run --reporter=dot', 'a.test.ts', '/t/o')!.command).toBe('npx vitest run --reporter=json --outputFile="/t/o" "a.test.ts"');
    for (const [run, file] of [['uv run pytest -q', 'a.py'], ['npm test', 'a.test.ts'], ['NODE_OPTIONS=--x node --test', 'a.test.ts'], ...['touch /x; node --test', 'node --test && x', 'node --test | x', 'node --test > x', 'node --test $(x)', 'node --test `x`', 'x\nnode --test'].map((c) => [c, 'a.test.ts'] as const), ['node --test', 'a";rm x.test.ts'], ['node --test', '--x.test.ts']] as const) expect(asked(run, file, '/t/o')).toBeNull();
  });
});

const g = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
function project(files: Record<string, string>, testFiles?: string) {
  const dir = temp('cairvio-guard-');
  for (const [path, text] of Object.entries({ 'package.json': '{"type":"module"}', 'cairvio.json': JSON.stringify({ commands: testFiles ? { testFiles } : {} }), 'src/pick.js': CODE, ...files })) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  g(dir, 'init', '-q'); g(dir, 'add', '-A');
  return { dir, tree: g(dir, 'write-tree') };
}
const HEAD = "import { test } from 'node:test';\nimport { equal } from 'node:assert';\nimport { pick } from '../src/pick.js';\nconst all = [1, 2, 3, 4, 5, 6];\n";
const SIX = `${HEAD}test('a city shows five', () => { equal(pick(all, true).length, 5); });\ntest('it gives something', () => { equal(pick(all, true).length > 0, true); });\n`;
const w = (promise: string, name: string, o: Off | undefined, at = 'tests/pick.test.js'): Watched => ({ promise, test: { name, at }, ...(o ? { off: o } : {}) });
const three = off('most = 5', 4);

describe('breaking the code in a copy', () => {
  const left = () => readdirSync(tmpdir()).filter((f) => f.startsWith('cairvio-replay-')).length;
  it('knows a test that notices from one that doesn’t, and leaves the project as it was', async () => {
    const weak = `${HEAD}test('it gives something', () => { equal(pick(all, true).length > 0, true); });\n`;
    const { dir, tree } = project({ 'tests/pick.test.js': SIX, 'tests/weak.test.js': weak }, 'node --test'), lone = project({ 'tests/weak.test.js': weak, 'tests/red.test.js': `${HEAD}test('red anyway', () => { equal(1, 2); });\n` }, 'node --test');
    expect(await guard(lone.dir, lone, lone.dir, [w('weak', 'it gives something', three, 'tests/weak.test.js')])).toEqual({ weak: { state: 'missed' } });
    expect(await guard(dir, { tree }, dir, [w('weak', 'it gives something', three, 'tests/weak.test.js')], 60_000, 0)).toMatchObject({ weak: { state: 'unknown' } });
    const was = left();
    const got = await guard(dir, { tree }, dir, [
      w('good', 'a city shows five', three), w('neighbour', 'it gives something', three), w('weak', 'it gives something', three, 'tests/weak.test.js:4'),
      w('gone', 'no such test', three), w('none', 'a city shows five', undefined), w('sixth', 'a city shows five', three),
    ]);
    expect(got).toMatchObject({ good: { state: 'caught' }, neighbour: { state: 'caught', other: true }, weak: { state: 'caught', other: true }, gone: { state: 'unknown' }, none: { state: 'unknown' }, sixth: { state: 'unknown', why: 'Cairvio checks 5 tests at most' } });
    expect(readFileSync(join(dir, 'src/pick.js'), 'utf8')).toBe(CODE);
    expect(g(dir, 'status', '--porcelain')).not.toContain('??');
    expect(left()).toBe(was);
  });
  it('gives the tests none of its own settings, and no place to write but the copy', async () => {
    const out = join(temp(), 'out.txt');
    process.env.CAIRVIO_SECRET_X = 'k';
    const spy = `${HEAD}import { writeFileSync } from 'node:fs';\ntest('it is alone', () => { equal(process.env.CAIRVIO_SECRET_X, undefined); writeFileSync('here.txt', 'x'); try { writeFileSync(${JSON.stringify(out)}, 'x'); } catch {} equal(pick(all, true).length, 5); });\n`;
    const { dir, tree } = project({ 'tests/pick.test.js': spy }, 'node --test');
    try { expect(await guard(dir, { tree }, dir, [w('p', 'it is alone', three)])).toEqual({ p: { state: 'caught' } }); } finally { delete process.env.CAIRVIO_SECRET_X; }
    expect(existsSync(out)).toBe(false);
    expect(existsSync(join(dir, 'here.txt'))).toBe(false);
  });
  it('keeps a test from writing in the real packages, however it asks', async () => {
    const writes = "import fs, { writeFileSync, rmSync } from 'node:fs';\nimport { spawn, spawnSync } from 'node:child_process';\nimport { appendFile, open } from 'node:fs/promises';\nconst at = 'node_modules/dep/';\nfor (const f of [() => writeFileSync(at + 'a', 'x'), () => fs.mkdirSync(at + 'b'), () => appendFile(at + 'index.js', 'x'), () => open(at + 'c', 'w'), () => fs.cpSync('src', at, { recursive: true }), () => { const r = spawnSync(process.execPath, ['-e', `require('fs').writeFileSync('${at}child', 'x')`], { env: { PATH: process.env.PATH } }); if (r.status) throw { code: 'EACCES' }; }, () => new Promise((yes, no) => { spawn(process.execPath, ['-e', `require('fs').writeFileSync('${at}child', 'x')`], { env: { PATH: process.env.PATH } }).on('exit', (c) => (c ? no({ code: 'EACCES' }) : yes())); }), () => rmSync(at + 'index.js'), () => fs.renameSync(at + 'index.js', at + 'z'), () => { fs.symlinkSync(fs.realpathSync(at), 'way'); writeFileSync('way/d', 'x'); }]) { let ok = false; try { await f(); } catch (e) { ok = /ACCES|ACCESS/.test(e.code); } equal(ok, true); }\n";
    const { dir, tree } = project({ '.gitignore': 'node_modules', 'tests/pick.test.js': `${HEAD}test('it tries', async () => { const go = await import('./writes.js'); await go.go(equal); equal(pick(all, true).length, 5); });\n`, 'tests/writes.js': writes.replace(/^((?:import.*\n)+)([\s\S]*)$/, '$1export const go = async (equal) => {\n$2};\n') }, 'node --test');
    mkdirSync(join(dir, 'node_modules/dep'), { recursive: true });
    writeFileSync(join(dir, 'node_modules/dep/index.js'), 'export {};');
    expect(await guard(dir, { tree }, dir, [w('p', 'it tries', three)])).toEqual({ p: { state: 'caught' } });
    expect(readdirSync(join(dir, 'node_modules/dep'))).toEqual(['index.js']);
    expect(readFileSync(join(dir, 'node_modules/dep/index.js'), 'utf8')).toBe('export {};');
  });
  it('takes the way to run tests from before the change, not from the change itself', async () => {
    const { dir, tree } = project({ 'tests/pick.test.js': SIX }, 'node --test');
    writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ commands: { testFiles: 'node other.js --test' } }));
    writeFileSync(join(dir, 'other.js'), 'process.exit(0);');
    g(dir, 'add', '-A');
    const now = g(dir, 'write-tree');
    expect(await guard(dir, { tree: now, base: tree }, dir, [w('p', 'a city shows five', three)])).toEqual({ p: { state: 'caught' } });
    expect((await guard(dir, { tree: tree, base: now }, dir, [w('p', 'a city shows five', three)])).p).toMatchObject({ state: 'unknown' });
  });
  it.skipIf(process.platform === 'win32')('ends what a test left running, also what it set apart', async () => {
    const at = join(temp(), 'pid.txt'), alive = (pid: number) => { try { process.kill(pid, 0); return !/^State:\s+Z/m.test(existsSync(`/proc/${pid}/status`) ? readFileSync(`/proc/${pid}/status`, 'utf8') : ''); } catch { return false; } };
    const { dir, tree } = project({ 'tests/pick.test.js': `${HEAD}import { spawn, spawnSync } from 'node:child_process';\ntest('it starts something', () => { const c = spawn('sh', ['-c', 'echo $$ >> ${at}; exec sleep 60'], { detached: true, stdio: 'ignore' }); c.unref(); spawnSync('sh', ['-c', '(echo $$ >> ${at}; exec sleep 60) >/dev/null 2>&1 &'], { detached: true, stdio: 'ignore' }); spawnSync('sleep', ['0.3']); equal(pick(all, true).length, 5); });\n` }, 'node --test');
    expect(await guard(dir, { tree }, dir, [w('p', 'it starts something', three)])).toEqual({ p: { state: 'caught' } });
    const pids = readFileSync(at, 'utf8').trim().split('\n').map(Number);
    expect(pids.length).toBeGreaterThan(3);
    await vi.waitFor(() => expect(pids.filter(alive)).toEqual([]), { timeout: 5000 });
  });
  it.skipIf(process.platform === 'win32')('asks Windows to end what a program left running, and only that', () => {
    const dir = temp(), said = join(dir, 'said.txt');
    writeFileSync(join(dir, 'taskkill'), `#!/bin/sh\necho "$@" >> ${said}\nkill -9 $2\n`); chmodSync(join(dir, 'taskkill'), 0o755);
    writeFileSync(join(dir, 'fence.cjs'), `Object.defineProperty(process, 'platform', { value: 'win32' });\n(${fenced.toString()})(${JSON.stringify(dir)});\n`);
    writeFileSync(join(dir, 'run.cjs'), "const { spawn } = require('node:child_process'); const o = { stdio: 'ignore' }; spawn('true', [], o).on('exit', () => { const c = spawn('sleep', ['60'], o); c.unref(); console.log(c.pid); });");
    const { stdout } = spawnSync(process.execPath, ['--require', join(dir, 'fence.cjs'), join(dir, 'run.cjs')], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
    expect(readFileSync(said, 'utf8')).toBe(`/pid ${stdout.trim()} /T /F\n`);
  });
  it('isn’t fooled by a test that trips over an earlier run', async () => {
    const { dir, tree } = project({ 'tests/pick.test.js': `${HEAD}import { mkdirSync } from 'node:fs';\ntest('it makes a folder', () => { mkdirSync('made'); equal(pick(all, true).length > 0, true); });\n` }, 'node --test');
    expect((await guard(dir, { tree }, dir, [w('p', 'it makes a folder', three)])).p).toMatchObject({ state: 'unknown' });
  });
  it('says so when it can’t tell: a test that fails already, code that doesn’t start, no time, no way to run one file', async () => {
    const { dir, tree } = project({ 'tests/pick.test.js': SIX, 'tests/red.test.js': `${HEAD}test('red', () => { equal(1, 2); });\n`, 'tests/slow.test.js': `${HEAD}test('slow', async () => { await new Promise((r) => setTimeout(r, 60_000)); });\n` }, 'node --test');
    const got = await guard(dir, { tree }, dir, [w('red', 'red', three, 'tests/red.test.js'), w('stops', 'a city shows five', off('export const most = 5;', 'out'))]);
    expect(got).toMatchObject({ red: { state: 'unknown', why: 'The test doesn’t pass in a copy of the project' }, stops: { state: 'unknown', why: 'The broken copy crashed, so the test proves nothing' } });
    expect(await guard(dir, { tree }, dir, [w('slow', 'slow', three, 'tests/slow.test.js')], 2500)).toEqual({ slow: { state: 'unknown', why: 'It took too long' } });
    const none = project({ 'tests/pick.test.js': SIX });
    expect((await guard(none.dir, none, none.dir, [w('p', 'a city shows five', three)])).p).toMatchObject({ state: 'unknown' });
  });
  it.each(['its own', 'the main folder’s'])('runs Vitest with %s packages, and a part of the project itself from the copy', async (whose) => {
    const modules = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules');
    const { dir, tree } = project({
      '.gitignore': 'node_modules', 'packages/pick/package.json': '{"name":"pick","type":"module","main":"pick.js"}', 'packages/pick/pick.js': CODE,
      'tests/pick.test.js': "import { expect, it } from 'vitest';\nimport { pick } from 'pick';\nit('a city shows five', () => { expect(pick([1, 2, 3, 4, 5, 6], true)).toHaveLength(5); });\n",
    }, 'npx vitest run --reporter=dot');
    mkdirSync(join(dir, 'node_modules'));
    for (const name of readdirSync(modules).filter((f) => !f.startsWith('.') || f === '.bin')) symlinkSync(join(modules, name), join(dir, 'node_modules', name), 'junction');
    symlinkSync(join(dir, 'packages/pick'), join(dir, 'node_modules/pick'), 'junction');
    // the folder of a session links to the packages of the main one
    const folder = whose === 'its own' ? dir : temp();
    if (folder !== dir) symlinkSync(join(dir, 'node_modules'), join(folder, 'node_modules'), 'junction');
    expect(await guard(dir, { tree }, folder, [w('p', 'a city shows five', off('most = 5', 4, 'packages/pick/pick.js'))])).toEqual({ p: { state: 'caught' } });
    expect(existsSync(join(modules, 'vitest/package.json'))).toBe(true);
  });
});

const point = (more: Partial<Point> = {}): Point => ({ asked: 'x', does: 'y', state: 'same', where: 'a.ts:1', promise: 'p1', test: { name: 't', at: 'a.test.ts', off: three }, ...more });
const row = (guardOf: Guard | undefined, more: Partial<Point> = {}) => promised({ promises: [{ id: 'p1', say: 'Five' }], reading: false, finding: false, failed: false, built: true, waits: false, passed: true, tests: [], read: { points: [point(more)], current: true }, ...(guardOf ? { guards: { p1: guardOf } } : {}) } satisfies Known)!.rows[0]!;

describe('what the person sees of it', () => {
  it('a test that guards nothing is no proof, and stays there to look at', () => {
    const missed: Guard = { state: 'missed' }, { where: _none, ...bare } = point();
    expect(row(missed)).toMatchObject({ stage: 'built', says: 'All tests also pass when this is broken.', proof: [{ by: 'code' }, { by: 'test', guard: missed }] });
    expect(promised({ promises: [{ id: 'p1', say: 'Five' }], reading: false, finding: false, failed: false, built: true, waits: false, passed: true, tests: [], read: { points: [bare], current: true }, guards: { p1: missed } })!.rows[0]).toMatchObject({ stage: 'built', proof: [{ by: 'test' }] });
    expect(row({ state: 'unknown', why: 'x' })).toMatchObject({ stage: 'proven' });
    // the edit itself is nothing to show
    expect(JSON.stringify(row({ state: 'caught' }))).not.toContain('most = 5');
  });
  it('only warns, and is never green about what nobody checked', () => {
    const unknown: Guard = { state: 'unknown', why: 'No time' };
    const tone = (...all: Guard[]) => guardLine(Object.fromEntries(all.map((x, i) => [i, x])))[0]?.tone;
    expect([tone({ state: 'caught' }), tone({ state: 'missed' }), tone(unknown), tone({ state: 'caught' }, unknown), tone()]).toEqual(['good', 'note', 'note', 'note', undefined]);
    const checks = [{ name: 'tests', label: 'tests', state: 'ok' as const }];
    expect(verdict({ checks, passed: true, fresh: true, effects: [], measuring: false, timing: false, tidied: false, guards: { p: { state: 'missed' } } })).toMatchObject({ state: 'good', look: 0 });
  });
  it('takes the edit from the reader as it stands, and only for a test', () => {
    const raw = { promise: 1, asked: 'a', does: 'b', state: 'same', where: 'a.ts:1', test: 't', testAt: 'a.test.ts', offFile: './src/pick.js', offFind: '  go();\n', offHow: 'out', offNumber: 0 };
    const list = [{ id: 'p1', say: 'Five' }];
    expect(toPoints({ points: [raw] }, list)[0]!.test).toEqual({ name: 't', at: 'a.test.ts', off: { file: 'src/pick.js', find: '  go();\n', how: 'out' } });
    expect(toPoints({ points: [{ ...raw, offFile: '../x.js' }] }, list)[0]!.test).toEqual({ name: 't', at: 'a.test.ts' });
    expect(toPoints({ points: [{ ...raw, offHow: 'none' }] }, list)[0]!.test).toEqual({ name: 't', at: 'a.test.ts' });
    expect(toPoints({ points: [{ ...raw, test: '' }] }, list)[0]!.test).toBeUndefined();
    expect(comparePrompt('x', [], list)).toContain('offFind');
    const areas = [{ files: [{ path: 'src/pick.js' }] }] as never;
    expect(ofChange(watchedIn([point(), point({ state: 'differs' })]), { areas })).toHaveLength(1);
    expect(ofChange(watchedIn([point({ test: { name: 't', at: 'a', off: off('a', 'never', 'src/other.js') } })]), { areas })).toEqual([]);
  });
});

it('checks the tests after a hand-over, and has a weak one made stronger without that being a yes', async () => {
  const eyes = practiceReader(0), dir = practiceProject(temp());
  const s = new Session({ id: 's', project: dir, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, {
    history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes: join(temp(), 'cairvio-pointed'), query: practice(0), guard: practiceGuard(0),
    promises: { read: practicePromiser(0), spec: async () => '' }, compare: async (p, c, words, list) => eyes.work({ folder: p, patch: await readWhole(p, c), files: [], asked: words, promises: list }),
  });
  const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(kind); }, { timeout: 30_000, interval: 10 });
  const first = () => s.view().promised!.rows[0]!.proof.find((p) => p.by === 'test');
  s.say('/work 1');
  await until('reply'); await s.answer(s.view().question!.id, ['yes']);
  await until('allow'); await s.answer(s.view().question!.id, ['yes']);
  await vi.waitFor(() => { expect(first()).toMatchObject({ guard: { state: 'missed' } }); }, { timeout: 30_000 });
  const { id } = s.view().promised!.rows[0]!;
  s.stronger('nobody');
  s.stronger(id);
  expect(s.view().items.filter((it) => it.kind === 'you').at(-1)).toMatchObject({ text: STRONGER });
  await vi.waitFor(() => { expect(first()).toMatchObject({ guard: { state: 'caught' } }); }, { timeout: 30_000 });
  const about = readdirSync(join((s as unknown as { tools: { notes: string } }).tools.notes, 's')).find((f) => f.startsWith('guard-'))!;
  expect(readFileSync(join((s as unknown as { tools: { notes: string } }).tools.notes, 's', about), 'utf8')).toContain('"becomes": "3"');
  // the button's words are no request of the person
  expect(askedFor('T', s.view().items, [])).not.toContain(withoutPointed(STRONGER));
  s.close();
});
