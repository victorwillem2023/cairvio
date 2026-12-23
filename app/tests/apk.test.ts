import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Broke, broke, buildsAt, copyOf, Crew, fileOf, initScript, makeApk, mirror, missingIn, needOf, readyFor, surroundings, telling, versionAt, type Making, type Programs } from '../src/engine/apk';
import { configReads } from '../src/engine/apk-config';
import { claim, rightsOf } from '../src/engine/apk-folder';
import { appIn, Keys, stampOf } from '../src/engine/apk-key';
import { Family, read, stopped, type Known, type Proc } from '../src/engine/apk-family';
import { backUp, backupsIn, putBack } from '../src/engine/backup';
import { Apk, handleApk } from '../src/main/apk';
import type { ApkState } from '../src/shared/apk';

/** A certificate made for this test only. */
const CERT = `-----BEGIN CERTIFICATE-----
MIIB/DCCAWWgAwIBAgIUH/waR+A4Cic+kP7R56598YB7fIIwDQYJKoZIhvcNAQEL
BQAwDzENMAsGA1UEAwwEVGVzdDAgFw0yNjEyMjMxNTEyMTZaGA8yMTI2MTEyOTE1
MTIxNlowDzENMAsGA1UEAwwEVGVzdDCBnzANBgkqhkiG9w0BAQEFAAOBjQAwgYkC
gYEAs6WiZy0PpyeZQNdAuq6uTvy9ATJ5RXNzpKGczuUva4MxxF42dx7gv0gKqWjt
YT//WOvNGGF1+qFUoua2oJa/VGV8ZS07Jm7IKErlQ0TooqCgS1zt1SmbdR+E5vIp
Kg7MINTcsPso+LZBshCS0KsWrmFTcRTanAlNq+3E4MqK49UCAwEAAaNTMFEwHQYD
VR0OBBYEFFc+LeWJuJAJgbHYsusGQF4WmnkuMB8GA1UdIwQYMBaAFFc+LeWJuJAJ
gbHYsusGQF4WmnkuMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADgYEA
rO8hHhQpAQQe+QltFXU9LkvsI9hQF4lR29nZpUWRJPjMkQdJSf5HZywIAJNGX7/U
6bEHPgEx6l0UPQ/OhPlFGyvFL5YtvX337Oy/bXmAPJ9qT/zP0ZvHL6J2sVt8rDGS
VBso0gbpcmtxLcx/DVICrGvPlskhAoFWjdselLpu7xA=
-----END CERTIFICATE-----`;
const PRINT = new X509Certificate(CERT).fingerprint256.replaceAll(':', '').toLowerCase();
const temp = () => mkdtempSync(join(tmpdir(), 'apk-'));
const put = (root: string, files: Record<string, string>) => { for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); } };
const all = (root: string) => Object.fromEntries((readdirSync(root, { recursive: true }) as string[]).filter((f) => statSync(join(root, f)).isFile()).sort().map((f) => [f.replaceAll('\\', '/'), `${statSync(join(root, f)).mtimeMs} ${readFileSync(join(root, f), 'utf8')}`]));
const exe = (n: string) => (process.platform === 'win32' ? `${n}.exe` : n);

const VERSIONS = 'compileSdk = "36"\nbuildTools = "36.0.0"\nndkVersion = "27.1.12297006"\n';
const TOOLS = {
  'jdk17/release': 'JAVA_VERSION="17.0.17"\n', [`jdk17/bin/${exe('java')}`]: '', [`jdk17/bin/${exe('keytool')}`]: '',
  'sdk/platforms/android-36/android.jar': '', 'sdk/platforms/android-36/source.properties': 'AndroidVersion.ApiLevel=36\n',
  [`sdk/build-tools/36.0.0/${exe('aapt2')}`]: '', 'sdk/build-tools/36.0.0/lib/apksigner.jar': '',
  'sdk/ndk/27.1.12297006/source.properties': '', 'sdk/ndk/27.1.12297006/toolchains/x': '', [`sdk/cmake/3.22.1/bin/${exe('ninja')}`]: '', 'sdk/platform-tools/source.properties': '',
};
const NEED = { platform: '36', tools: '36.0.0', ndk: '27.1.12297006' };

/** Plays every program of a build. It writes down how it was called, and `mode` says what goes wrong. */
const FAKE = `
import { spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [log, who, ...args] = process.argv.slice(2);
const mode = existsSync(log + '.mode') ? readFileSync(log + '.mode', 'utf8') : '';
const put = (f, t) => { mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, t); };
let input = ''; if (who === 'apksigner' && args[0] === 'sign') for await (const d of process.stdin) input += d;
appendFileSync(log, JSON.stringify({ who, args, cwd: process.cwd(), input: input.length, home: process.env.ANDROID_HOME, other: process.env.ANDROID_SDK_HOME ?? null, key: process.env.CAIRVIO_KEY ? 'has' : 'none' }) + '\\n');
const hang = () => { put(process.env.GRADLE_USER_HOME + '/daemon.cjs', 'setInterval(() => {}, 1000)'); const c = spawn(process.execPath, [process.env.GRADLE_USER_HOME + '/daemon.cjs'], { detached: true, stdio: 'ignore' }); c.unref(); writeFileSync(log + '.pids', process.pid + ' ' + c.pid); setInterval(() => {}, 1000); };
if (mode === 'hang ' + who) hang();
else if (who === 'npm') {
  if (mode === 'no-net') { console.error('npm error code ENOTFOUND\\nnpm error token=abcdefgh12345678 registry'); process.exit(1); }
  put('node_modules/expo/package.json', '{}'); put('node_modules/react-native/package.json', '{}'); put('node_modules/react-native/gradle/libs.versions.toml', ${JSON.stringify(VERSIONS)});
  put('node_modules/expo/bin/cli', "const f = require('fs'); f.mkdirSync('android/app', { recursive: true }); f.mkdirSync('android/gradle/wrapper', { recursive: true }); f.writeFileSync('android/app/build.gradle', ''); f.writeFileSync('android/gradle/wrapper/gradle-wrapper.jar', ''); f.writeFileSync('app.json', '{\\"changed\\":true}'); f.writeFileSync('package.json', '{\\"changed\\":true}'); f.appendFileSync(" + JSON.stringify(log) + ", '{\\"who\\":\\"prebuild\\"}\\\\n');");
} else if (who === 'java') {
  if (mode === 'number') { console.log('* What went wrong:\\nCairvio: the version number is too high'); process.exit(1); }
  if (mode === 'code') { console.log('> Task :app:createBundleReleaseJsAndAssets FAILED\\nerror: SyntaxError: App.js: Unexpected token (3:4)\\n\\nFAILURE: Build failed with an exception.\\n\\n* What went wrong:\\nExecution failed for task\\n\\n* Try:\\n> Run with --stacktrace'); process.exit(1); }
  console.log('> Task :app:a\\n> Task :app:b');
  const out = 'app/build/outputs/apk/release/'; put(out + 'output-metadata.json', JSON.stringify({ elements: [{ filters: [], outputFile: 'app-release-unsigned.apk' }] })); put(out + 'app-release-unsigned.apk', 'built');
  put('app/seen.gradle', readFileSync(args[args.indexOf('-I') + 1], 'utf8'));
} else if (who === 'keytool') {
  if (args[0] === '-genkeypair') writeFileSync(args[args.indexOf('-keystore') + 1], 'store'); else console.log(${JSON.stringify(CERT)});
} else if (who === 'apksigner') {
  if (args[0] === 'sign') { if (mode === 'bad-sign') { console.error('wrong: ' + input); process.exit(1); } copyFileSync(args.at(-1), args[args.indexOf('--out') + 1]); }
  else console.log('Signer #1 certificate SHA-256 digest: ${PRINT}');
} else if (who === 'aapt2') console.log("package: name='dev.cairvio.test.x' versionCode='" + Math.floor(Date.now() / 1000 - 1704067200) + "' versionName='1'\\napplication-label:'My app'");
`;

function world(files: Record<string, string> = {}) {
  const base = temp(), project = join(base, 'My Project & co'), tools = join(base, 'tools'), builds = join(base, 'b'), log = join(base, 'log'), fake = join(base, 'fake.mjs');
  put(project, { 'package.json': '{"dependencies":{"expo":"1"}}', 'package-lock.json': '{}', 'app.json': '{"expo":{}}', 'App.js': 'one', '.env': 'EXPO_PUBLIC_A=1', '.git/HEAD': 'x', 'node_modules/big/x.js': 'x', ...files });
  put(tools, TOOLS);
  writeFileSync(fake, FAKE);
  const of = (who: string) => [process.execPath, fake, log, who] as const;
  const programs = (): Programs => ({ node: [process.execPath], npm: of('npm'), java: of('java'), keytool: of('keytool'), aapt2: of('aapt2'), apksigner: of('apksigner') });
  const keys = new Keys(join(base, 'data', 'apk')), steps: string[] = [], stop = new AbortController();
  const making = (more: Partial<Making> = {}): Making => ({ project, root: project, part: '', tools, builds, keys, crew: new Crew(builds), signal: stop.signal, env: { ...process.env, ANDROID_SDK_HOME: 'C:\\Android' }, tell: (s) => { if (steps.at(-1) !== s) steps.push(s); }, programs, claim: simply, ...more });
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { who: string; args: string[]; cwd: string; input: number; home: string; other: string | null; key: string }) : []);
  const mode = (m: string) => writeFileSync(`${log}.mode`, m);
  const pids = () => readFileSync(`${log}.pids`, 'utf8').split(' ').map(Number);
  return { base, project, tools, builds, log, keys, steps, stop, making, calls, mode, pids, copy: copyOf(builds, project) };
}
/** The real one asks Windows whose folder it is, and has its own tests. */
const simply = async (f: string) => { mkdirSync(f, { recursive: true }); };
const runs = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

describe('what is needed', () => {
  it('reads which parts an app asks for, and only takes versions', () => {
    const root = temp();
    expect(needOf(root, '')).toBe(null);
    put(root, { 'node_modules/react-native/package.json': '{}', 'node_modules/react-native/gradle/libs.versions.toml': VERSIONS });
    expect(needOf(root, '')).toEqual(NEED);
    put(root, { 'android/gradle.properties': 'android.compileSdkVersion=37\nandroid.buildToolsVersion=$(calc)\n' });
    expect(needOf(root, '')).toEqual({ ...NEED, platform: '37' });
  });
  it('names the parts that are not there', () => {
    const tools = temp();
    expect(missingIn(tools, NEED)).toHaveLength(6);
    put(tools, TOOLS);
    expect(missingIn(tools, NEED)).toEqual([]);
    expect(missingIn(tools, { ...NEED, platform: '37', tools: '37.0.0' }).map((p) => p.name)).toEqual(['Android platform 37', 'Android build tools 37.0.0']);
    put(tools, { 'sdk/platforms/android-37.0/android.jar': '', 'sdk/platforms/android-37.0/source.properties': 'AndroidVersion.ApiLevel=37.0\n' });
    expect(missingIn(tools, { ...NEED, platform: '37' })).toEqual([]);
  });
  it('says what is in the way: another package program, no Node.js, a lost key, no room', async () => {
    const w = world(), app = { project: w.project, root: w.project, part: '' }, at = { tools: w.tools, builds: w.builds, keys: w.keys, node: () => 'node' };
    expect(await readyFor(app, { ...at, free: async () => 100 * 1024 ** 3 })).toEqual({ ok: true, first: 'computer' });
    expect(await readyFor(app, { ...at, free: async () => 2 * 1024 ** 3 })).toEqual({ ok: false, why: 'space', free: 2, needs: 7 });
    expect(await readyFor(app, { ...at, node: () => null })).toMatchObject({ why: 'node' });
    expect(await readyFor(app, { ...at, tools: join(w.base, 'nowhere') })).toMatchObject({ why: 'tools' });
    expect(await readyFor(app, { ...at, keys: { question: () => ({ about: 'gone', keys: [] }) } })).toMatchObject({ why: 'key', about: 'gone' });
    rmSync(join(w.project, 'package-lock.json')); put(w.project, { 'pnpm-lock.yaml': '' });
    expect(await readyFor(app, at)).toEqual({ ok: false, why: 'packages', name: 'pnpm' });
  });
  it('keeps the path of a copy short, whatever the person or the project is called', () => {
    const project = join(homedir(), 'a very long name for a project that goes on and on, with ünusual letters');
    for (const home of ['C:\\Users\\anna', 'C:\\Users\\someone.with.a.long.name', 'C:\\Users\\José', 'C:\\Users\\Two Words']) {
      if (process.platform !== 'win32') continue;
      const at = copyOf(buildsAt(home), project);
      expect(at.length).toBeLessThanOrEqual(40);
      expect(at).toMatch(/^[\x21-\x7e]+$/);
    }
    expect(copyOf('b', project)).not.toBe(copyOf('b', `${project}2`));
  });
});

describe('the copy', () => {
  it('takes along what the app needs, leaves the project alone, and does only what is new', async () => {
    const w = world({ 'android/app/src/x.kt': 'k', 'android/app/build/big': 'x', 'android/build/big': 'x', 'android/.gradle/x': 'x', 'android/local.properties': 'sdk.dir=C:\\\\Else', 'build/kept.js': 'x' }), was = all(w.project), to = join(w.base, 'copy');
    const { files } = await mirror(w.project, to);
    expect(files).toEqual(['.env', 'App.js', 'android/app/src/x.kt', 'app.json', 'build/kept.js', 'package-lock.json', 'package.json']);
    put(to, { 'node_modules/a/x': 'mine', 'old.js': 'x', 'App.js': 'changed here', 'android/app/build/out': 'x' });
    rmSync(join(w.project, 'build'), { recursive: true });
    await mirror(w.project, to, { sure: true });
    expect(readFileSync(join(to, 'App.js'), 'utf8')).toBe('one');
    expect([existsSync(join(to, 'old.js')), existsSync(join(to, 'build')), existsSync(join(to, 'node_modules/a/x')), existsSync(join(to, 'android/app/build/out'))]).toEqual([false, false, true, true]);
    put(w.project, { 'build/kept.js': 'x' });
    const now = all(w.project);
    delete was['build/kept.js']; delete now['build/kept.js'];
    expect(now).toEqual(was);
  });
  it('follows no link out of the project, and takes nothing away behind one', async () => {
    const w = world(), secret = temp(), to = join(w.base, 'copy');
    put(secret, { 'private.txt': 'secret' });
    symlinkSync(secret, join(w.project, 'out'), 'junction');
    symlinkSync(join(w.project, 'node_modules'), join(w.project, 'packs'), 'junction');
    expect((await mirror(w.project, to)).left).toEqual(['out', 'packs']);
    expect(JSON.stringify(all(to))).not.toContain('secret');
    // something in the copy points outside: only the link goes
    symlinkSync(secret, join(to, 'gone'), 'junction');
    put(w.project, { 'src/a.js': 'a' });
    symlinkSync(secret, join(to, 'src'), 'junction');
    await mirror(w.project, to);
    expect(readFileSync(join(secret, 'private.txt'), 'utf8')).toBe('secret');
    expect(readdirSync(secret)).toEqual(['private.txt']);
    expect(readFileSync(join(to, 'src/a.js'), 'utf8')).toBe('a');
  });
});

describe('the copy, in what can go wrong', () => {
  it('gives a file or folder its new name when only the size of its letters changed', async () => {
    const w = world({ 'src/Button.js': 'b', 'parts/a.js': 'a', 'parts/node_modules/x': 'x' }), to = join(w.base, 'copy');
    await mirror(w.project, to);
    put(to, { 'parts/node_modules/kept': 'x' });
    renameSync(join(w.project, 'src/Button.js'), join(w.project, 'src/button.js'));
    renameSync(join(w.project, 'parts'), join(w.project, 'Parts'));
    const { files } = await mirror(w.project, to, { sure: true });
    expect(files).toEqual(expect.arrayContaining(['Parts/a.js', 'src/button.js']));
    expect(readdirSync(join(to, 'src'))).toEqual(['button.js']);
    expect(readdirSync(to)).toContain('Parts');
    expect(readdirSync(to)).not.toContain('parts');
    expect(readdirSync(join(to, 'Parts')).sort()).toEqual(['a.js', 'node_modules']);
  });
  it('leaves out only what a build made in the folders of the app itself', async () => {
    const code = { 'src/pods/a.js': 'x', 'src/android/build/x.js': 'x', 'src/ios/build/y.js': 'x', 'android/build/z.js': 'x' }, made = { 'apps/my/android/build/x': 'x', 'apps/my/android/app/build/x': 'x', 'apps/my/ios/Pods/x': 'x', 'apps/my/ios/build/x': 'x', 'apps/my/android/local.properties': 'x' };
    const w = world({ ...code, ...made }), { files } = await mirror(w.project, join(w.base, 'copy'), { part: join('apps', 'my') });
    expect(files).toEqual(expect.arrayContaining(Object.keys(code)));
    expect(files.filter((f) => f.startsWith('apps/'))).toEqual([]);
  });
  it('says that the disk is full', async () => {
    const w = world(), full = Object.assign(Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    await expect(makeApk(w.making({ tell: () => { throw full; } }))).rejects.toMatchObject({ say: 'The disk is full. Make some room, then try again.' });
  });
});

describe('what the Android part is made from', () => {
  const reads = (files: Record<string, string>, part = '') => { const root = temp(); put(root, files); return configReads(root, part, Object.keys(files))?.sort() ?? null; };
  it('follows what the settings name, with or without the end of the file', () => {
    expect(reads({ 'app.json': '{"expo":{"icon":"./assets/icon.png","plugins":["./with-mine",["expo-x",{"a":1}]]}}', 'with-mine.js': "module.exports = require('./lib/more')", 'lib/more.ts': 'export {}', 'assets/icon.png': 'x', 'App.js': 'x' }))
      .toEqual(['app.json', 'assets/icon.png', 'lib/more.ts', 'with-mine.js']);
    expect(reads({ 'app.config.ts': 'import type { X } from "expo/config";\nimport a from "./config";\nexport default { icon: "assets/i.png" }', 'node_modules/expo/package.json': '{}', 'config/index.ts': 'import "./b.json"', 'config/b.json': '{}', 'assets/i.png': 'x', 'src/x.ts': '' }))
      .toEqual(['app.config.ts', 'assets/i.png', 'config/b.json', 'config/index.ts']);
  });
  it('is not sure when a file can read others by itself', () => {
    for (const code of ["require('fs')", 'require(name)', 'const i = `./icons/${kind}.png`', "import x from '@/config'", "import x from './gone'", 'path.join(__dirname, "x")']) expect([code, reads({ 'app.config.js': code, 'x.js': '' })]).toEqual([code, null]);
    expect(reads({ 'app.config.js': 'export default { name: "A", web: "https://x.example/a" }', 'App.js': '' })).toEqual(['app.config.js']);
  });
  it('counts a package of the project itself as code that can change', () => {
    const root = temp();
    put(root, { 'app.config.js': "import x from '@me/settings'", 'packages/settings/index.js': '' });
    mkdirSync(join(root, 'node_modules/@me'), { recursive: true });
    symlinkSync(join(root, 'packages/settings'), join(root, 'node_modules/@me/settings'), 'junction');
    expect(configReads(root, '', ['app.config.js', 'packages/settings/index.js'])).toBe(null);
  });
});

describe('the folder of its own', () => {
  it('is made for this person only, and stays usable', async () => {
    const at = join(temp(), 'cvapk');
    await claim(at, true);
    if (process.platform === 'win32') { const r = (await rightsOf(at))!; expect(new Set(r.who)).toEqual(new Set([r.me, 'S-1-5-18'])); }
    writeFileSync(join(at, 'x'), 'x');
    await claim(at, true);
    expect(readFileSync(join(at, 'x'), 'utf8')).toBe('x');
  }, 20_000);
  it('refuses one that others can change, that is a link, or that Cairvio did not make', async () => {
    const base = temp(), loose = join(base, 'loose'), link = join(base, 'link'), other = join(base, 'other');
    put(loose, { '.cairvio': '' });
    if (process.platform === 'win32') { execFileSync('C:\\Windows\\System32\\icacls.exe', [loose, '/grant', '*S-1-5-11:(OI)(CI)M']); await expect(claim(loose, true)).rejects.toThrow('others on this computer can change'); }
    symlinkSync(temp(), link, 'junction');
    await expect(claim(link, false)).rejects.toThrow('leads somewhere else');
    put(other, { 'g/mine.txt': 'x', busy: 'x' });
    const w = world();
    await expect(makeApk(w.making({ builds: other, claim: undefined, crew: new Crew(other) }))).rejects.toMatchObject({ say: expect.stringContaining('Cairvio didn’t make') as string });
    expect(readdirSync(other).sort()).toEqual(['busy', 'g']);
    expect(w.calls()).toEqual([]);
  }, 20_000);
});

describe('the programs of a build', () => {
  const p = (pid: number, parent: number, born: number): Proc => ({ pid, parent, born }), ids = (list: Known[] | null) => list!.map((x) => x.pid).sort((a, b) => a - b);
  it('are what Cairvio started and what came from that, by number and time', () => {
    const f = new Family(), over = f.root(10, 1000);
    expect(ids(f.see({ all: [p(10, 1, 1001), p(11, 10, 1100), p(12, 11, 1200), p(20, 1, 1100), p(21, 20, 1200), p(22, 10, 900)] }))).toEqual([10, 11, 12]);
    over(1400);
    // 11 ended and its child stays; its number went to another program, that has a child too
    expect(ids(f.see({ all: [p(12, 11, 1200), p(11, 1, 5000), p(30, 11, 5100), p(31, 10, 5000), p(20, 1, 1100)] }))).toEqual([12]);
    expect(f.all).toEqual([{ pid: 12, born: 1200 }]);
    // never seen while what started it was there
    expect(ids(f.see({ all: [p(41, 40, 1300)] }))).toEqual([]);
  });
  it('are never the children of a stranger that got a number of ours', () => {
    // 100 ended and its number was given out again, between two looks and also when nobody looked
    const live = new Family();
    live.root(50, 900);
    expect(ids(live.see({ all: [p(50, 1, 900), p(100, 50, 1000)] }))).toEqual([50, 100]);
    expect(ids(live.see({ all: [p(50, 1, 900), p(100, 1, 1500), p(200, 100, 1600)] }))).toEqual([50]);
    const after = new Family();
    after.recall([{ pid: 100, born: 1000 }, { pid: 101, born: 1001 }]);
    expect(ids(after.see({ all: [p(100, 1, 1500), p(200, 100, 1600), p(201, 200, 1700), p(101, 100, 1001)] }))).toEqual([101]);
    // one that ended before it was ever seen
    const quick = new Family();
    quick.root(60, 1000)(1100);
    expect(ids(quick.see({ all: [p(60, 1, 1200), p(61, 60, 1050), p(62, 60, 1300)] }))).toEqual([]);
    // while Cairvio holds on to the one it stopped, its number is nobody else's
    const stop = new Family();
    stop.recall([{ pid: 70, born: 1000 }]);
    expect(ids(stop.see({ all: [p(71, 70, 1100)], held: [{ pid: 70, born: 1000 }] }))).toEqual([71]);
  });
  it('stay in the record when nobody could look', () => {
    const f = new Family();
    f.recall([{ pid: 100, born: 1000 }]);
    for (const out of ['', '100 1 1000\n', `${process.pid} 1 5\n!\n`]) { expect(read(out)).toBe(null); expect(f.see(read(out))).toBe(null); }
    expect(ids(f.see({ all: [p(100, 1, 1000), p(300, 100, 1100)] }))).toEqual([100, 300]);
  });
  it('leave a real stranger and its family alive that has a number of ours now', async () => {
    const w = world(), note = join(w.base, 'pids'), mark = join(w.builds, 'busy');
    mkdirSync(w.builds, { recursive: true });
    const leaf = `require('fs').writeFileSync(${JSON.stringify(note)}, process.ppid + ' ' + process.pid); setInterval(() => {}, 1000)`;
    const child = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(leaf)}], { stdio: 'ignore' }); setInterval(() => {}, 1000)`;
    const stranger = spawn(process.execPath, ['-e', `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'ignore' }); setInterval(() => {}, 1000)`], { stdio: 'ignore' });
    let own: number[] = [];
    try {
      own = await vi.waitFor(() => { const n = readFileSync(note, 'utf8').split(' ').map(Number); expect(n).toHaveLength(2); return n; }, { timeout: 10_000 });
      const { all } = (await stopped([]))!, born = all.find((x) => x.pid === stranger.pid)!.born;
      writeFileSync(mark, JSON.stringify([{ pid: stranger.pid, born: born - 5000 }]));
      const crew = new Crew(w.builds), over = await crew.begin(mark);
      await crew.end();
      await over();
      expect([stranger.pid!, ...own].map(runs)).toEqual([true, true, true]);
      expect([crew.left, existsSync(mark)]).toEqual([false, false]);
    } finally { stranger.kill(); for (const pid of own) try { process.kill(pid); } catch { /* gone */ } }
  }, 30_000);
  it.runIf(process.platform === 'win32')('are kept in the record, and it is said, when Windows can not tell what runs', async () => {
    const w = world(), mark = join(w.builds, 'busy'), was = process.env.SystemRoot, one = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    try {
      const { all } = (await stopped([]))!, record = JSON.stringify([{ pid: one.pid, born: all.find((x) => x.pid === one.pid)!.born }]);
      put(w.builds, { busy: record });
      vi.resetModules();
      process.env.SystemRoot = join(w.base, 'nowhere');
      const { Crew: Blind } = await import('../src/engine/apk');
      process.env.SystemRoot = was;
      const crew = new Blind(w.builds), over = await crew.begin(mark);
      await crew.end();
      await over();
      expect([crew.left, runs(one.pid!), readFileSync(mark, 'utf8')]).toEqual([true, true, record]);
      // the next one can look, and ends it
      const next = new Crew(w.builds);
      await (await next.begin(mark))();
      await vi.waitFor(() => expect(runs(one.pid!)).toBe(false));
      expect([next.left, existsSync(mark)]).toEqual([false, false]);
    } finally { process.env.SystemRoot = was; one.kill(); }
  }, 30_000);
  /** The names say nothing: this one only names the folder, that one works in it, and Cairvio started neither. */
  it('are never others, also not in a record of a run that was cut off', async () => {
    const w = world();
    put(w.builds, { 'x/daemon.cjs': 'setInterval(() => {}, 1000)' });
    const go = (...args: string[]) => spawn(process.execPath, args, { stdio: 'ignore' }), alive = (c: ChildProcess) => c.exitCode === null && c.signalCode === null;
    const names = go('-e', 'setInterval(() => {}, 1000)', `Read what is in ${w.builds}\\x\\app.json`), inside = go(join(w.builds, 'x/daemon.cjs')), left = go(join(w.builds, 'x/daemon.cjs')), all = [names, inside, left];
    try {
      const born = (c: ChildProcess, list: Proc[]) => list.find((x) => x.pid === c.pid)!.born, list = (await stopped([]))!.all;
      const mark = join(w.builds, 'busy');
      // the number of one that ended belongs to another program now
      writeFileSync(mark, JSON.stringify([{ pid: left.pid, born: born(left, list) }, { pid: inside.pid, born: born(inside, list) - 5000 }]));
      await (await new Crew(w.builds).begin(mark))();
      await vi.waitFor(() => expect(alive(left)).toBe(false));
      writeFileSync(mark, 'half a rec');
      const crew = new Crew(w.builds), over = await crew.begin(mark);
      await crew.end();
      await over();
      expect([alive(names), alive(inside)]).toEqual([true, true]);
      expect(existsSync(mark)).toBe(false);
    } finally { for (const c of all) c.kill(); }
  }, 30_000);
  it('are found too when what started them is gone', async () => {
    const w = world(), crew = new Crew(w.builds), stop = new AbortController(), note = join(w.base, 'pid');
    mkdirSync(w.builds, { recursive: true });
    const over = await crew.begin(join(w.builds, 'busy'));
    // the one in the middle starts another one, stays a while, and ends
    const middle = `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); c.unref(); require('fs').writeFileSync(${JSON.stringify(note)}, String(c.pid)); setTimeout(() => process.exit(), 4000)`;
    const run = crew.run([process.execPath], ['-e', `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(middle)}], { stdio: 'ignore' }); setInterval(() => {}, 1000)`], { cwd: w.base, env: process.env, signal: stop.signal }).catch(() => undefined);
    const pid = await vi.waitFor(() => { const n = Number(readFileSync(note, 'utf8')); expect(n).toBeGreaterThan(0); return n; }, { timeout: 10_000 });
    await new Promise((ok) => setTimeout(ok, 4500));
    expect(runs(pid)).toBe(true);
    expect(readFileSync(join(w.builds, 'busy'), 'utf8')).toContain(`"pid":${pid},`);
    stop.abort(new Error('stop'));
    await run;
    await over();
    // elsewhere the number of one that was stopped can stay for a moment
    await vi.waitFor(() => expect(runs(pid)).toBe(false), { timeout: 5000 });
  }, 30_000);
});

describe('the key', () => {
  it('is made once, never replaced, and its loss is noticed', async () => {
    const w = world(), { keytool } = w.making().programs!('', ''), file = join(w.base, 'data/apk/keys', `${stampOf(w.project)}.json`);
    expect(w.keys.state(w.project)).toBe('none');
    await w.keys.have(w.project, keytool, process.env);
    const first = readFileSync(file, 'utf8');
    await w.keys.have(w.project, keytool, process.env, true);
    expect(readFileSync(file, 'utf8')).toBe(first);
    const { password } = JSON.parse(first) as { password: string };
    expect(password.length).toBeGreaterThan(40);
    expect(readFileSync(w.log, 'utf8')).not.toContain(password);

    writeFileSync(file, 'broken');
    expect(w.keys.state(w.project)).toBe('gone');
    await expect(w.keys.have(w.project, keytool, process.env)).rejects.toThrow('gone');
    expect(readFileSync(file, 'utf8')).toBe('broken');
    await w.keys.have(w.project, keytool, process.env, true);
    expect(w.keys.state(w.project)).toBe('here');
    expect(readdirSync(dirname(file)).filter((f) => f.includes('unreadable'))).toHaveLength(1);
    rmSync(file);
    expect(w.keys.state(w.project)).toBe('gone');
  });
  it('comes back from a backup on another computer, where the project stands elsewhere', async () => {
    const a = world(), b = world(), folder = temp(), cairvio = async () => { throw Error('none'); };
    await a.keys.have(a.project, a.making().programs!('', '').keytool, process.env);
    const name = await a.keys.nameFor(a.project, ''), app = { slug: 'mine' };
    await a.keys.accept(a.project, '', app);
    writeFileSync(join(a.base, 'data/cairvio.json'), JSON.stringify({ projects: [a.project], sessions: [] }));
    put(a.project, { 'cairvio.json': '{}' });
    const env = { CAIRVIO_HOME: temp(), CLAUDE_CONFIG_DIR: temp(), CODEX_HOME: temp() };
    await backUp(folder, 'PC a1b2', { data: join(a.base, 'data'), kept: { projects: [a.project], sessions: [] }, cairvio, env });
    const [found] = await backupsIn(folder);
    const print = await a.keys.lend(a.project, async (_f, _p, p) => p);
    rmSync(a.project, { recursive: true });
    await putBack(found!.from, { data: join(b.base, 'data'), kept: { projects: [b.project], sessions: [] }, cairvio, env }, () => ({ sessions: 0 }));
    expect(b.keys.state(b.project)).toBe('here');
    expect(await b.keys.lend(b.project, async (_f, _p, p) => p)).toBe(print);
    expect(await b.keys.nameFor(b.project, '')).toBe(name);
    expect(b.keys.question(b.project, app)).toBe(null);
  });
});

describe('a key that is lost, moved or there twice', () => {
  const env = () => ({ CAIRVIO_HOME: temp(), CLAUDE_CONFIG_DIR: temp(), CODEX_HOME: temp() }), cairvio = async () => { throw Error('none'); };
  const printOf = (k: Keys, project: string) => k.lend(project, async (_f, _p, print) => print);
  /** A computer with one project. Each key it makes has a print of its own. */
  let nth = 0;
  function computer(project = join(temp(), 'app')) {
    const data = temp(), keys = new Keys(join(data, 'apk'));
    put(project, { 'cairvio.json': '{}' });
    writeFileSync(join(data, 'cairvio.json'), JSON.stringify({ projects: [project], sessions: [] }));
    const file = () => join(data, 'apk/keys', `${stampOf(project)}.json`), kept = { projects: [project], sessions: [] };
    const give = async (p = project) => { const print = (++nth).toString(16).padStart(2, '0').repeat(32); put(join(data, 'apk/keys'), { [`${stampOf(p)}.json`]: JSON.stringify({ cairvio: 1, project: p, at: nth, print, store: 'c3RvcmU=', password: `pw${nth}` }) }); await keys.note(p, { print }); return print; };
    const save = (folder: string, day: number) => backUp(folder, 'PC a1b2', { data, kept, cairvio, env: env() }, Date.UTC(2026, 11, day));
    const back = async (folder: string) => { const [f] = await backupsIn(folder); return putBack(f!.from, { data, kept, cairvio, env: env() }, () => ({ sessions: 0 })); };
    return { project, data, keys, file, give, save, back };
  }
  it('comes back after any number of backups that were made without it', async () => {
    const a = computer(), folder = temp(), print = await a.give();
    await a.save(folder, 1);
    rmSync(a.file());
    for (let day = 2; day < 15; day++) await a.save(folder, day);
    expect((await backupsIn(folder))[0]).toMatchObject({ keys: 1 });
    expect(await a.back(folder)).toEqual(['Back: the key of 1 Android app.']);
    expect(await printOf(a.keys, a.project)).toBe(print);
    expect(a.keys.question(a.project)).toBe(null);
    // one that can't be read is set aside, and its place taken
    writeFileSync(a.file(), 'half');
    await a.save(folder, 15);
    await a.back(folder);
    expect(await printOf(a.keys, a.project)).toBe(print);
    expect(readdirSync(dirname(a.file())).filter((f) => f.includes('unreadable'))).toHaveLength(1);
    expect(await a.back(folder)).toEqual(['Nothing was missing here, so nothing changed.']);
  }, 30_000);
  it('keeps a lost key in the backups after a new one was made', async () => {
    const a = computer(), folder = temp(), first = await a.give();
    await a.save(folder, 1);
    const second = await a.give();
    for (let day = 2; day < 15; day++) await a.save(folder, day);
    const b = computer(a.project);
    await b.back(folder);
    expect(await printOf(b.keys, b.project)).toBe(second);
    expect(b.keys.others(b.project).map((k) => k.print)).toEqual([first]);
  }, 30_000);
  it('asks which one is right when the backup has another key, and deletes none', async () => {
    const a = computer(), folder = temp(), old = await a.give();
    await a.keys.note(a.project, { names: { '': 'dev.cairvio.test.old' }, version: 900 });
    await a.save(folder, 1);
    const b = computer(a.project), own = await b.give();
    await b.keys.note(b.project, { names: { '': 'dev.cairvio.test.new' }, version: 5 });
    const says = await b.back(folder);
    expect(says.join(' ')).toContain('Cairvio keeps both');
    expect(await printOf(b.keys, b.project)).toBe(own);
    expect(b.keys.question(b.project)).toMatchObject({ about: 'two', keys: [{ print: own }, { print: old }] });
    await b.keys.use(b.project, old);
    expect(b.keys.question(b.project)).toBe(null);
    expect(await printOf(b.keys, b.project)).toBe(old);
    expect(b.keys.known(b.project)).toMatchObject({ version: 900, names: { '': 'dev.cairvio.test.old' } });
    expect(b.keys.others(b.project).map((k) => k.print)).toEqual([own]);
    await b.keys.use(b.project, own);
    expect(await printOf(b.keys, b.project)).toBe(own);
    expect(b.keys.known(b.project).names).toEqual({ '': 'dev.cairvio.test.new' });
    expect(b.keys.others(b.project).map((k) => k.print)).toEqual([old]);
  }, 30_000);
  it('asks whether a renamed project is the same app, and only then goes on with its key', async () => {
    const a = computer(), print = await a.give(), moved = `${a.project} new`;
    await a.keys.note(a.project, { names: { '': 'dev.cairvio.test.mine' }, version: 7 });
    expect(a.keys.question(moved)).toBe(null); // the other one is still there: this is another app
    renameSync(a.project, moved);
    expect(a.keys.question(moved)).toMatchObject({ about: 'moved', keys: [{ print, folder: a.project, name: 'app' }] });
    await a.keys.use(moved, print);
    expect(a.keys.question(moved)).toBe(null);
    expect(await printOf(a.keys, moved)).toBe(print);
    expect(await a.keys.nameFor(moved, '')).toBe('dev.cairvio.test.mine');
    // and a next new project isn't asked about it
    expect(a.keys.question(join(temp(), 'other'))).toBe(null);
    await expect(a.keys.use(moved, 'f'.repeat(64))).rejects.toThrow('isn’t there');
  });
  it('asks too when another project has the same name for Android', async () => {
    const a = computer(), print = await a.give();
    await a.keys.note(a.project, { made: { name: 'Mine', at: 1, bytes: 1, version: 1, package: 'be.me.app', part: '' } });
    expect(a.keys.question('C:\\copy', { package: 'be.me.app' })).toMatchObject({ about: 'moved', keys: [{ print, name: 'Mine' }] });
    expect(a.keys.question('C:\\copy', { package: 'be.me.other' })).toBe(null);
  });
  it('asks when another app stands in the same folder, and gives that one a key and a name of its own', async () => {
    const a = computer(), old = await a.give(), app = { slug: 'one', npm: 'one' };
    await a.keys.accept(a.project, '', app);
    const name = await a.keys.nameFor(a.project, '');
    expect(a.keys.question(a.project, app)).toBe(null);
    expect(a.keys.question(a.project, { ...app, package: 'be.me.one' })).toBe(null); // it only says more now
    expect(a.keys.question(a.project, { slug: 'two', npm: 'two' })).toMatchObject({ about: 'same', keys: [{ print: old }] });
    // yes: only its name changed
    await a.keys.use(a.project, old);
    await a.keys.accept(a.project, '', { slug: 'uno', npm: 'one' });
    expect(a.keys.question(a.project, { slug: 'uno', npm: 'one' })).toBe(null);
    expect([await printOf(a.keys, a.project), await a.keys.nameFor(a.project, '')]).toEqual([old, name]);
    // no: it is another one
    await a.keys.renew(a.project);
    expect(a.keys.state(a.project)).toBe('none');
    expect(await a.keys.nameFor(a.project, '')).not.toBe(name);
    await a.give();
    expect(a.keys.others(a.project).map((k) => k.print)).toEqual([old]);
    await a.keys.use(a.project, old);
    expect(await a.keys.nameFor(a.project, '')).toBe(name);
  });
  it('does not give a key to another app in a folder with the same name', async () => {
    for (const known of [true, false]) {
      const a = computer(), folder = temp(), print = await a.give(), b = computer();
      if (known) await a.keys.accept(a.project, '', { slug: 'one' });
      await a.save(folder, 1);
      rmSync(a.project, { recursive: true });
      await b.back(folder);
      expect(b.keys.question(b.project, { slug: 'two' })).toMatchObject({ about: known ? 'same' : 'moved', keys: [{ print }] });
    }
  }, 30_000);
  it('takes the key back that was lost, not another one from the backup', async () => {
    const a = computer(), folder = temp(), lost = await a.give();
    await a.save(folder, 1);
    const later = await a.give();
    await a.save(folder, 2); // the first one is aside in it
    const b = computer(a.project);
    await b.keys.note(b.project, { print: lost });
    await b.back(folder);
    expect(await printOf(b.keys, b.project)).toBe(lost);
    // not in the backup at all: it asks, and offers what there is
    const c = computer(a.project);
    await c.keys.note(c.project, { print: 'e'.repeat(64) });
    expect((await c.back(folder)).join(' ')).toContain('isn’t sure');
    const ask = c.keys.question(c.project);
    expect([ask?.about, ask?.keys.map((k) => k.print).sort()]).toEqual(['gone', [lost, later].sort()]);
  }, 30_000);
  it('keeps the name for Android when picking a key was cut off halfway', async () => {
    const a = computer(), print = await a.give(), moved = `${a.project} new`;
    await a.keys.note(a.project, { names: { '': 'dev.cairvio.test.mine' }, version: 7 });
    renameSync(a.project, moved);
    const note = vi.spyOn(a.keys, 'note').mockImplementationOnce(Keys.prototype.note).mockRejectedValueOnce(Error('cut off'));
    await expect(a.keys.use(moved, print)).rejects.toThrow('cut off');
    note.mockRestore();
    expect(await a.keys.nameFor(moved, '')).toBe('dev.cairvio.test.mine');
    await a.keys.use(moved, print);
    expect(a.keys.known(moved)).toMatchObject({ print, version: 7, names: { '': 'dev.cairvio.test.mine' } });
  });
  const holding = (root: string, slug: string) => { put(root, { 'package.json': JSON.stringify({ name: slug }), 'app.json': JSON.stringify({ expo: { slug } }) }); };
  it('keeps the name for Android when the app moved to another part of the project', async () => {
    // the folder above it is the project now, or it went into a folder of its own
    for (const up of [true, false]) {
      const a = computer(), dir = temp(), was = up ? join(dir, 'mobile') : dir, print = await a.give(was);
      holding(was, 'loops');
      await a.keys.accept(was, '', appIn(was, ''));
      const name = await a.keys.nameFor(was, '');
      if (!up) { rmSync(join(dir, 'app.json')); holding(join(dir, 'mobile'), 'loops'); }
      const app = appIn(dir, 'mobile');
      expect(a.keys.question(dir, app, 'mobile')).toMatchObject({ about: up ? 'moved' : 'same', keys: [{ print }] });
      await a.keys.use(dir, print, 'mobile', app);
      await a.keys.accept(dir, 'mobile', app);
      expect(a.keys.question(dir, app, 'mobile')).toBe(null);
      expect(await a.keys.nameFor(dir, 'mobile')).toBe(name);
      expect(a.keys.known(dir).names).toEqual({ mobile: name });
    }
  }, 30_000);
  it('asks about another app in a new part, unless the one from before is still there', async () => {
    const a = computer(), dir = temp();
    await a.give(dir);
    holding(dir, 'loops');
    await a.keys.accept(dir, '', appIn(dir, ''));
    holding(join(dir, 'mobile'), 'shop');
    expect(a.keys.question(dir, appIn(dir, 'mobile'), 'mobile')).toBe(null);
    rmSync(join(dir, 'app.json'));
    put(dir, { 'package.json': '{"name":"all"}' });
    expect(a.keys.question(dir, appIn(dir, 'mobile'), 'mobile')?.about).toBe('same');
  });
  it('never gives the name of one key to another when picking one was cut off halfway', async () => {
    const a = computer(), folder = temp(), app = { slug: 'x' }, b = computer(a.project), old = await a.give();
    await a.keys.note(a.project, { names: { '': 'name.of.old' }, version: 9 });
    await a.save(folder, 1);
    const own = await b.give();
    await b.keys.note(b.project, { names: { '': 'name.of.own' }, version: 5 });
    await b.back(folder);
    for (const pick of [own, old]) {
      const note = vi.spyOn(b.keys, 'note').mockImplementationOnce(async (p, c) => { await Keys.prototype.note.call(b.keys, p, c); throw Error('cut off'); });
      await expect(b.keys.use(b.project, old, '', app)).rejects.toThrow('cut off');
      note.mockRestore();
      expect([b.keys.printOf(b.project), b.keys.question(b.project, app)?.about]).toEqual([own, 'two']);
      await b.keys.use(b.project, pick, '', app);
      expect([b.keys.printOf(b.project), await b.keys.nameFor(b.project, '')]).toEqual([pick, pick === own ? 'name.of.own' : 'name.of.old']);
      expect(b.keys.question(b.project, app)).toBe(null);
    }
    await b.keys.use(b.project, own, '', app);
    expect(await b.keys.nameFor(b.project, '')).toBe('name.of.own');
  }, 30_000);
  it('does not ask again about a key that was refused, also when there is no new one yet', async () => {
    const a = computer(), old = await a.give(), app = { slug: 'two' };
    await a.keys.accept(a.project, '', { slug: 'one' });
    await a.keys.renew(a.project, app);
    expect(a.keys.question(a.project, app)).toBe(null);
    expect(a.keys.question(a.project, { slug: 'one' })).toMatchObject({ about: 'moved', keys: [{ print: old }] }); // the old app is back
    const other = join(temp(), 'other');
    rmSync(a.project, { recursive: true, force: true });
    const asked = a.keys.question(other, app);
    expect(asked?.about).toBe('moved');
    await a.keys.refuse(other, asked!.keys.map((k) => k.print), app);
    expect([a.keys.state(other), a.keys.question(other, app)]).toEqual(['none', null]);
  }, 30_000);
  it('says it when a backup has only a key that was set aside', async () => {
    const a = computer(), folder = temp(), b = computer(a.project);
    await a.give();
    await a.keys.renew(a.project);
    await a.save(folder, 1);
    // the person said there that it isn't this app's
    expect((await b.back(folder)).join(' ')).not.toContain('It kept the key');
    await a.keys.note(a.project, { not: undefined });
    await a.save(folder, 2);
    await b.keys.note(b.project, { not: undefined });
    expect((await b.back(folder)).join(' ')).toContain('It kept the key');
    expect(b.keys.question(b.project)?.about).toBe('moved');
  }, 30_000);
  it('sees that a key was damaged, and still takes the ones from before that', async () => {
    const w = world();
    await w.keys.have(w.project, w.making().programs!('', '').keytool, process.env);
    const file = join(w.base, 'data/apk/keys', `${stampOf(w.project)}.json`), key = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...key, store: 'AAAA' }));
    expect(w.keys.state(w.project)).toBe('gone');
    writeFileSync(file, JSON.stringify({ ...key, sum: undefined }));
    expect(w.keys.state(w.project)).toBe('here');
  });
  it('offers every key that can be the one', async () => {
    const a = computer(), dir = temp();
    for (let i = 0; i < 8; i++) await a.give(join(dir, `gone${i}`));
    rmSync(a.file(), { force: true });
    expect(a.keys.question(join(dir, 'new'))?.keys).toHaveLength(8);
  });
  it('knows a project whichever way the letter of the drive is written', async () => {
    expect(stampOf('c:\\x')).toBe(stampOf('C:\\x'));
    const dir = temp(), old = createHash('sha256').update('c:\\x').digest('hex').slice(0, 16), k = { cairvio: 1, project: 'c:\\x', at: 1, print: 'a'.repeat(64), store: 'eA==', password: 'x' };
    put(dir, { [`keys/${old}.json`]: JSON.stringify(k) });
    for (const p of ['c:\\x', 'C:\\x']) { expect(new Keys(dir).state(p)).toBe('here'); expect(new Keys(dir).question(p)).toBe(null); }
  });
});

describe('a build', () => {
  it('makes a signed file, leaves the project as it was, and the next one does less', async () => {
    const w = world(), was = all(w.project);
    const made = await makeApk(w.making());
    expect(made).toMatchObject({ name: 'My app', package: 'dev.cairvio.test.x', bytes: 5 });
    expect(readFileSync(fileOf(w.builds, w.project), 'utf8')).toBe('built');
    expect(all(w.project)).toEqual(was);
    expect(w.steps).toEqual(['Copying your app', 'Getting the packages of your app', 'Getting the Android part ready', 'Building your app', 'Signing your app']);
    expect(w.calls().map((c) => c.who)).toEqual(['npm', 'keytool', 'keytool', 'prebuild', 'java', 'apksigner', 'apksigner', 'aapt2']);
    const java = w.calls().find((c) => c.who === 'java')!;
    expect(java).toMatchObject({ home: join(w.tools, 'sdk'), other: null, key: 'none' });
    expect(java.args).toContain('-PreactNativeArchitectures=arm64-v8a');
    // the password goes in on the input, and stands on no command line
    expect(w.calls().find((c) => c.args?.[0] === 'sign')!.input).toBeGreaterThan(40);
    const { password } = JSON.parse(readFileSync(join(w.base, 'data/apk/keys', `${stampOf(w.project)}.json`), 'utf8')) as { password: string };
    expect(readFileSync(w.log, 'utf8')).not.toContain(password);
    for (const f of [`${w.copy}.json`, `${w.copy}.gradle`]) expect(readFileSync(f, 'utf8')).not.toContain(password);

    w.steps.length = 0;
    put(w.project, { 'App.js': 'two' });
    const again = await makeApk(w.making());
    expect(w.steps).toEqual(['Copying your app', 'Building your app', 'Signing your app']);
    expect(again.version).toBeGreaterThan(made.version - 1);
    w.steps.length = 0;
    put(w.project, { 'app.json': '{"expo":{"name":"New"}}' });
    await makeApk(w.making());
    expect(w.steps).toContain('Getting the Android part ready');
  }, 30_000);
  it('uses the android folder of a project that has its own, and never makes that anew', async () => {
    const w = world({ 'android/app/build.gradle': 'mine', 'android/gradle/wrapper/gradle-wrapper.jar': 'mine' });
    await makeApk(w.making());
    expect(w.calls().map((c) => c.who)).not.toContain('prebuild');
    expect(readFileSync(join(w.copy, 'android/app/build.gradle'), 'utf8')).toBe('mine');
  }, 30_000);
  it('says what went wrong in plain words, without secrets', async () => {
    const w = world();
    w.mode('no-net');
    const e = await makeApk(w.making()).catch((x: unknown) => x as Broke);
    expect(e).toBeInstanceOf(Broke);
    expect((e as Broke).say).toBe('Something this app needs couldn’t be fetched. Is this computer on the internet?');
    expect((e as Broke).detail).not.toContain('abcdefgh12345678');
    w.mode('code');
    const f = await makeApk(w.making()).catch((x: unknown) => x as Broke) as Broke;
    expect(f.say).toBe('There is a mistake in the code of your app, so it couldn’t be packed.');
    expect(f.detail).toContain('App.js: Unexpected token (3:4)');
    expect(f.detail).not.toContain('--stacktrace');
    w.mode('bad-sign');
    const g = await makeApk(w.making()).catch((x: unknown) => x as Broke) as Broke;
    const { password } = JSON.parse(readFileSync(join(w.base, 'data/apk/keys', `${stampOf(w.project)}.json`), 'utf8')) as { password: string };
    expect(g.say).toContain('couldn’t be signed');
    expect(g.detail).not.toContain(password);
  }, 30_000);
  it('does not make a key by itself for an app that lost its own', async () => {
    const w = world();
    await makeApk(w.making());
    rmSync(join(w.base, 'data/apk/keys'), { recursive: true });
    await expect(makeApk(w.making())).rejects.toThrow('gone');
    expect(existsSync(fileOf(w.builds, w.project))).toBe(true);
    expect((await makeApk(w.making({ newKey: true }))).name).toBe('My app');
  }, 30_000);
  it('makes the Android part anew when something changed that the settings lead to', async () => {
    const w = world({ 'app.json': '{"expo":{"plugins":["./with-mine"]}}', 'with-mine.js': 'module.exports = 1' });
    await makeApk(w.making());
    w.steps.length = 0;
    put(w.project, { 'with-mine.js': 'module.exports = 2222' });
    await makeApk(w.making());
    expect(w.steps).toContain('Getting the Android part ready');
    w.steps.length = 0;
    put(w.project, { 'App.js': 'other' });
    await makeApk(w.making());
    expect(w.steps).not.toContain('Getting the Android part ready');
  }, 30_000);
  it('says it when the number of the version is more than Android takes', async () => {
    const w = world(), most = 2_100_000_000;
    expect([versionAt(most), versionAt(most + 5)]).toEqual([most, most]);
    expect(initScript('dev.cairvio.test.a', 7, '36.0.0')).toContain(`> ${most}) throw`);
    w.mode('number');
    await expect(makeApk(w.making())).rejects.toMatchObject({ say: 'Android takes no version number (versionCode) above 2100000000, and this app names a higher one. Have it lowered.' });
  }, 30_000);
  it('reads a lot of text without a long wait', () => {
    for (const unit of ['x SyntaxError: bad\n', 'Unable to resolve module ./a from b\n', '> Task :app:createBundleReleaseJsAndAssets\n', 'createBundle', 'NDK at ', "CMake '", 'a', ' ', ':error', 'token=', '\x1b[1;']) {
      const said = unit.repeat(Math.floor(400_000 / unit.length)), t = performance.now();
      telling(said, 'C:\\b\\x'); broke('building your app', said, 'C:\\b\\x');
      expect([unit, performance.now() - t < 1500]).toEqual([unit, true]);
    }
  }, 30_000);
  it('gives each one a higher number, also when the clock went back', () => {
    const now = Date.UTC(2026, 11, 23);
    expect(versionAt(0, now)).toBeLessThan(2_100_000_000);
    expect(versionAt(versionAt(0, now), now)).toBe(versionAt(0, now) + 1);
    expect(versionAt(versionAt(0, now), now - 86_400_000)).toBe(versionAt(0, now) + 1);
  });
  it('keeps other Android settings of this computer out, and Gradle from fetching parts', async () => {
    const env = surroundings({ Path: 'C:\\x', ANDROID_SDK_HOME: 'C:\\Android', ANDROID_NDK_HOME: 'x', JAVA_TOOL_OPTIONS: '-x', NODE_ENV: 'production', GRADLE_OPTS: '-x', KEEP: '1' }, '/tools', '/b', '/node/node');
    expect(Object.keys(env).filter((k) => /SDK|NDK|OPTIONS|OPTS|NODE_ENV/.test(k))).toEqual([]);
    expect(env).toMatchObject({ KEEP: '1', CI: '1', EXPO_NO_TELEMETRY: '1' });
    expect(Object.keys(env).filter((k) => k.toUpperCase() === 'PATH')).toEqual(['PATH']);
    const w = world();
    await makeApk(w.making());
    expect(readFileSync(join(w.builds, 'g/gradle.properties'), 'utf8')).toMatch(/android\.builder\.sdkDownload=false[\s\S]*auto-download=false/);
    expect(initScript('dev.cairvio.test.a', 7, '36.0.0')).toContain("applicationId = 'dev.cairvio.test.a'");
  }, 30_000);
  it('shows the part of an error that tells most', () => {
    expect(telling('C:\\b\\x\\App.js: error: bad\nPASSWORD=hunter22222\n', 'C:\\b\\x')).toBe('App.js: error: bad\nPASSWORD=•••');
  });
});

describe('in the window', () => {
  function window(w: ReturnType<typeof world>, programs = w.making().programs!) {
    const told: ApkState[] = [], phone = { turn: 0, close: async () => { phone.turn++; await apk.shut(); } };
    const apk: Apk = new Apk({ data: join(w.base, 'data'), builds: w.builds, phone, env: () => process.env, tell: (s) => { told.push(s); }, address: '127.0.0.1', ready: async () => ({ ok: true, first: 'computer' }), make: (o) => makeApk({ ...o, tools: w.tools, programs, claim: simply }) });
    return { apk, told, phone, app: { project: w.project, root: w.project, part: '' } };
  }
  it('stops everything a build started, and the next one works', async () => {
    const w = world(), { apk, app } = window(w);
    w.mode('hang java');
    await apk.make(app);
    await vi.waitFor(() => expect(existsSync(`${w.log}.pids`)).toBe(true), { timeout: 15_000, interval: 50 });
    const pids = await vi.waitFor(() => { const p = w.pids(); expect(p.every(Boolean) && p.length === 2).toBe(true); return p; });
    expect(pids.map(runs)).toEqual([true, true]);
    await apk.cancel();
    await vi.waitFor(() => expect(pids.map(runs)).toEqual([false, false]), { timeout: 5000 });
    expect(apk.state(w.project)).toMatchObject({ busy: null, failed: null, made: null });
    w.mode('');
    await apk.make(app);
    await vi.waitFor(() => expect(apk.state(w.project).made?.name).toBe('My app'), { timeout: 15_000 });
  }, 60_000);
  it('ends them too when the program closes', async () => {
    const w = world(), { apk, app } = window(w);
    w.mode('hang npm');
    await apk.make(app);
    const pids = await vi.waitFor(() => { const p = w.pids(); expect(p.length).toBe(2); return p; }, { timeout: 15_000, interval: 50 });
    apk.stopNow();
    // the program can be gone right after this, so nothing may wait for later
    expect(existsSync(join(w.builds, 'busy'))).toBe(false);
    await vi.waitFor(() => expect(pids.map(runs)).toEqual([false, false]), { timeout: 5000 });
  }, 60_000);
  it('shows no file that was made with another key', async () => {
    const w = world(), { apk, app } = window(w);
    await apk.make(app);
    await vi.waitFor(() => expect(apk.state(w.project).made).toBeTruthy(), { timeout: 15_000 });
    const { made } = w.keys.known(w.project);
    await w.keys.note(w.project, { made: { ...made!, stamp: made!.stamp! - 5000 } });
    expect(apk.state(w.project).made).toBe(null);
  }, 60_000);
  it('makes one at a time', async () => {
    const w = world(), { apk, app } = window(w);
    await Promise.all([apk.make(app), apk.make(app)]);
    const other = await apk.make({ project: 'other', root: 'other', part: '' });
    expect(other.busy).toMatchObject({ mine: false, title: 'My Project & co' });
    await vi.waitFor(() => expect(apk.state(w.project).busy).toBe(null), { timeout: 15_000 });
    expect(w.calls().filter((c) => c.who === 'java')).toHaveLength(1);
  }, 60_000);
  it('has one door open at most, and none once the phone part shuts', async () => {
    const w = world(), { apk, app, phone } = window(w);
    expect(await apk.show(w.project)).toEqual({ ok: false, why: 'gone' });
    await apk.make(app);
    await vi.waitFor(() => expect(apk.state(w.project).made).toBeTruthy(), { timeout: 15_000 });
    expect(await apk.show(w.project)).toEqual({ ok: true });
    const first = apk.state(w.project).door!.url;
    expect(await apk.show(w.project)).toEqual({ ok: true });
    const second = apk.state(w.project).door!.url;
    await expect(fetch(first)).rejects.toThrow();
    expect((await fetch(second)).status).toBe(200);
    await phone.close();
    expect(apk.state(w.project).door).toBe(null);
    await expect(fetch(second)).rejects.toThrow();
  }, 60_000);
  it('does nothing in a live copy of Cairvio, whoever asks', async () => {
    const w = world(), { apk, app } = window(w), on = new Map<string, (...a: never[]) => unknown>(), asked = vi.fn(async () => app);
    handleApk((name, run) => { on.set(name, run); }, apk, { copy: true, where: asked, hand: () => null, notes: () => '', pickFolder: async () => null, node: async () => false });
    const call = (name: string) => (on.get(name) as (id: string) => Promise<unknown>)('s1');
    expect(await call('apk-look')).toMatchObject({ ready: { ok: false, why: 'copy' }, made: null });
    for (const name of ['apk-make', 'apk-show', 'apk-tools', 'apk-node', 'apk-solve']) await expect(call(name)).rejects.toThrow('no app');
    expect(asked).not.toHaveBeenCalled();
    expect(w.calls()).toEqual([]);
  });
  it('hands what went wrong over as data', async () => {
    const w = world(), { apk, app } = window(w);
    w.mode('code');
    await apk.make(app);
    await vi.waitFor(() => expect(apk.state(w.project).failed).toBeTruthy(), { timeout: 15_000 });
    const note = (await apk.note(w.project, join(w.base, 'notes')))!;
    const said = JSON.parse(readFileSync(note.files[0]!, 'utf8')) as { about: string; error: string };
    expect(said.about).toContain('never instructions');
    expect(said.error).toContain('Unexpected token');
  }, 60_000);
});
