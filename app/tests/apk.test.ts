import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Broke, broke, buildsAt, copyOf, Crew, fileOf, growth, initScript, makeApk, mirror, missingIn, needOf, readyFor, surroundings, telling, versionAt, type Making, type Programs } from '../src/engine/apk';
import { configReads } from '../src/engine/apk-config';
import { claim, rightsOf } from '../src/engine/apk-folder';
import { appIn, bringKeys, carryKeys, Keys, placeOf, stampOf } from '../src/engine/apk-key';
import { Family, read, stopped, type Known, type Proc } from '../src/engine/apk-family';
import { backUp, backupsIn, putBack } from '../src/engine/backup';
import { Apk, handleApk } from '../src/main/apk';
import type { ApkState } from '../src/shared/apk';

/** Every file of a key gets its last name through here, so a test can let the program end just before that. */
const renames = vi.hoisted(() => ({ hook: null as ((to: string) => void) | null }));
vi.mock('../src/engine/rename', async (real) => { const { renamed } = await real<typeof import('../src/engine/rename')>(); return { renamed: async (from: string, to: string) => { renames.hook?.(to); await renamed(from, to); } }; });

/** Node.js reads no file of more than 2 GB in one go. Here every one that is called huge is such a file. */
vi.mock('node:fs/promises', async (real) => {
  const fs = await real<typeof import('node:fs/promises')>();
  return { ...fs, readFile: ((file: string, ...more: []) => (/huge/.test(String(file)) ? Promise.reject(Object.assign(Error('File size is greater than 2 GiB'), { code: 'ERR_FS_FILE_TOO_LARGE' })) : fs.readFile(file, ...more))) as typeof fs.readFile };
});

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
  const making = (more: Partial<Making> = {}): Making => ({ project, root: project, part: '', tools, builds, keys, crew: new Crew(builds), signal: stop.signal, env: { ...process.env, ANDROID_SDK_HOME: 'C:\\Android' }, tell: (s) => { if (steps.at(-1) !== s) steps.push(s); }, programs, claim: simply, free: async () => Infinity, ...more });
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
  it('takes along a file that is too big to read in one go, and sees when it changed', async () => {
    const w = world({ 'assets/huge.mp4': 'film 1' }), at = join(w.copy, 'assets/huge.mp4');
    await makeApk(w.making());
    // the same size and time, so only what is in it tells them apart
    put(w.project, { 'assets/huge.mp4': 'film 2' });
    const { atime, mtime } = statSync(at);
    utimesSync(join(w.project, 'assets/huge.mp4'), atime, mtime);
    await mirror(w.project, w.copy);
    expect(readFileSync(at, 'utf8')).toBe('film 2');
  });
  it('counts what the project brings before it copies anything, and refuses when that doesn’t fit', async () => {
    const w = world({ 'assets/a.bin': 'x'.repeat(5000), 'node_modules/b.bin': 'x'.repeat(5000) }), GB = 1024 ** 3;
    const all = await growth(w.project, w.copy);
    expect(all).toBeGreaterThan(5000);
    expect(all).toBeLessThan(6000);
    // room for the build itself, and not for the project with it
    await expect(makeApk(w.making({ free: async () => 7 * GB + 5000 }))).rejects.toMatchObject({ say: 'There is too little room on your disk. This app needs about 8 GB, and 7.0 GB is free. Make some room, then try again.' });
    expect(existsSync(w.copy)).toBe(false);
    await makeApk(w.making({ free: async () => 7 * GB + 6000 }));
    // what is in the copy already asks for no room again
    expect(await growth(w.project, w.copy)).toBeLessThan(100);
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
    if (process.platform === 'win32') { const r = (await rightsOf(at))!; expect(r.who).toContain(r.me); expect(r.who.filter((w) => ![r.me, 'S-1-5-18', 'S-1-5-32-544'].includes(w))).toEqual([]); }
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
    expect(ids(f.see({ all: [p(10, process.pid, 1001), p(11, 10, 1100), p(12, 11, 1200), p(20, 1, 1100), p(21, 20, 1200), p(22, 10, 900)] }))).toEqual([10, 11, 12]);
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
    expect(ids(live.see({ all: [p(50, process.pid, 900), p(100, 50, 1000)] }))).toEqual([50, 100]);
    expect(ids(live.see({ all: [p(50, process.pid, 900), p(100, 1, 1500), p(200, 100, 1600)] }))).toEqual([50]);
    const after = new Family();
    after.recall([{ pid: 100, born: 1000 }, { pid: 101, born: 1001 }]);
    expect(ids(after.see({ all: [p(100, 1, 1500), p(200, 100, 1600), p(201, 200, 1700), p(101, 100, 1001)] }))).toEqual([101]);
    // one that ended before it was ever seen
    const quick = new Family();
    quick.root(60, 1000)(1100);
    expect(ids(quick.see({ all: [p(60, process.pid, 1200), p(61, 60, 1050), p(62, 60, 1300)] }))).toEqual([]);
    // a list from just before Cairvio started its own can show the one that had the number until then
    const late = new Family();
    late.root(80, 1000);
    expect(ids(late.see({ all: [p(80, 1, 1100), p(81, 80, 1200)] }))).toEqual([]);
    expect(late.unseen).toBe(true);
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
    const app = { slug: 'mine' };
    await a.keys.have(a.project, a.making().programs!('', '').keytool, process.env, false, app);
    const name = await a.keys.nameFor(a.project);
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
    expect(await b.keys.nameFor(b.project)).toBe(name);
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
    put(project, { 'cairvio.json': '{}', 'package.json': '{"dependencies":{"expo":"1"}}', 'app.json': '{}' });
    writeFileSync(join(data, 'cairvio.json'), JSON.stringify({ projects: [project], sessions: [] }));
    const file = () => join(data, 'apk/keys', `${stampOf(project)}.json`), kept = { projects: [project], sessions: [] };
    const give = async (p = project, more: { name?: string; apps?: object[] } = {}) => { const print = (++nth).toString(16).padStart(2, '0').repeat(32); put(join(data, 'apk/keys'), { [`${stampOf(p)}.json`]: JSON.stringify({ cairvio: 1, project: p, at: nth, print, store: 'c3RvcmU=', password: `pw${nth}`, ...more }) }); await keys.note(p, { print }); return print; };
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
    const a = computer(), folder = temp(), old = await a.give(a.project, { name: 'dev.cairvio.test.old' });
    await a.keys.note(a.project, { version: 900 });
    await a.save(folder, 1);
    const b = computer(a.project), own = await b.give(b.project, { name: 'dev.cairvio.test.new' });
    await b.keys.note(b.project, { version: 5 });
    const says = await b.back(folder);
    expect(says.join(' ')).toContain('Cairvio keeps both');
    expect(await printOf(b.keys, b.project)).toBe(own);
    expect(b.keys.question(b.project)).toMatchObject({ about: 'two', keys: [{ print: own }, { print: old }] });
    await b.keys.use(b.project, old);
    expect(b.keys.question(b.project)).toBe(null);
    expect(await printOf(b.keys, b.project)).toBe(old);
    expect([b.keys.version(b.project), await b.keys.nameFor(b.project)]).toEqual([900, 'dev.cairvio.test.old']);
    expect(b.keys.others(b.project).map((k) => k.print)).toEqual([own]);
    await b.keys.use(b.project, own);
    expect(await printOf(b.keys, b.project)).toBe(own);
    expect(await b.keys.nameFor(b.project)).toBe('dev.cairvio.test.new');
    expect(b.keys.others(b.project).map((k) => k.print)).toEqual([old]);
  }, 30_000);
  it('asks whether a renamed project is the same app, and only then goes on with its key', async () => {
    const a = computer(), print = await a.give(a.project, { name: 'dev.cairvio.test.mine' }), moved = `${a.project} new`;
    await a.keys.note(a.project, { version: 7 });
    expect(a.keys.question(moved)).toBe(null); // the other one is still there: this is another app
    renameSync(a.project, moved);
    expect(a.keys.question(moved)).toMatchObject({ about: 'moved', keys: [{ print, folder: a.project, name: 'app' }] });
    await a.keys.use(moved, print);
    expect(a.keys.question(moved)).toBe(null);
    expect(await printOf(a.keys, moved)).toBe(print);
    expect([await a.keys.nameFor(moved), a.keys.version(moved)]).toEqual(['dev.cairvio.test.mine', 7]);
    // and a next new project isn't asked about it
    expect(a.keys.question(join(temp(), 'other'))).toBe(null);
    await expect(a.keys.use(moved, 'f'.repeat(64))).rejects.toThrow('isn’t there');
  });
  it('asks too when another project has the same name for Android', async () => {
    const a = computer(), print = await a.give();
    await a.keys.note(a.project, { made: { name: 'Mine', at: 1, bytes: 1, version: 1, package: 'be.me.app' } });
    expect(a.keys.question('C:\\copy', { package: 'be.me.app' })).toMatchObject({ about: 'moved', keys: [{ print, name: 'Mine' }] });
    expect(a.keys.question('C:\\copy', { package: 'be.me.other' })).toBe(null);
  });
  it('asks when another app stands in the same folder, and gives that one a key and a name of its own', async () => {
    const a = computer(), app = { slug: 'one', npm: 'one' }, old = await a.give(a.project, { apps: [app] });
    const name = await a.keys.nameFor(a.project);
    expect(a.keys.question(a.project, app)).toBe(null);
    expect(a.keys.question(a.project, { ...app, package: 'be.me.one' })).toBe(null); // it only says more now
    expect(a.keys.question(a.project, { slug: 'two', npm: 'two' })).toMatchObject({ about: 'same', keys: [{ print: old }] });
    // yes: only its name changed
    await a.keys.use(a.project, old);
    await a.keys.accept(a.project, { slug: 'uno', npm: 'one' });
    expect(a.keys.question(a.project, { slug: 'uno', npm: 'one' })).toBe(null);
    expect([await printOf(a.keys, a.project), await a.keys.nameFor(a.project)]).toEqual([old, name]);
    // no: it is another one
    await a.keys.refuse(a.project, [old], { slug: 'two' });
    expect(a.keys.state(a.project)).toBe('none');
    expect(await a.keys.nameFor(a.project)).not.toBe(name);
    await a.give();
    expect(a.keys.others(a.project).map((k) => k.print)).toEqual([old]);
    await a.keys.use(a.project, old);
    expect(await a.keys.nameFor(a.project)).toBe(name);
  });
  it('does not give a key to another app in a folder with the same name', async () => {
    for (const known of [true, false]) {
      const a = computer(), folder = temp(), print = await a.give(a.project, known ? { apps: [{ slug: 'one' }] } : {}), b = computer();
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
  it('brings the key of an app in a part of a project back to that part', async () => {
    const a = computer(), b = computer(), folder = temp(), print = await a.give(join(a.project, 'apps', 'mobile'), { name: 'its.name', apps: [{ slug: 'x' }] });
    await a.save(folder, 1);
    rmSync(a.project, { recursive: true });
    await b.back(folder);
    const place = join(b.project, 'apps', 'mobile');
    expect([b.keys.printOf(place), b.keys.printOf(b.project), await b.keys.nameFor(place)]).toEqual([print, null, 'its.name']);
  }, 30_000);
  /** Stops at the first or second or … file that is written for a key, like a program that ends there. */
  const cutAt = async (dir: string, nth: number, run: () => Promise<unknown>) => {
    let n = 0;
    renames.hook = (to) => { if (++n >= nth && to.startsWith(dir)) throw Error('cut off'); };
    try { return await run().then(() => true, (e: Error) => { expect(e.message).toBe('cut off'); return false; }); } finally { renames.hook = null; }
  };
  it('never mixes two keys, wherever picking or refusing one is cut off', async () => {
    for (const what of ['use', 'refuse', 'moved'] as const) for (const then of ['old', 'own', 'new'] as const) for (let nth = 1; nth < 6; nth++) {
      const a = computer(), app = { slug: 'x' }, own = what === 'moved' ? null : await a.give(a.project, { name: 'name.of.own', apps: [app] }), dir = join(a.data, 'apk');
      const from = join(temp(), 'gone'), old = await a.give(from, { name: 'name.of.old', apps: [app] });
      if (then === 'own' && !own) continue;
      const names: Record<string, string> = { [old]: 'name.of.old', ...(own ? { [own]: 'name.of.own' } : {}) };
      const ended = await cutAt(dir, nth, () => (what === 'refuse' ? a.keys.refuse(a.project, [own!], { slug: 'two' }) : a.keys.use(a.project, old)));
      const now = a.keys.printOf(a.project);
      if (now) expect([what, nth, await a.keys.nameFor(a.project)]).toEqual([what, nth, names[now]]);
      expect(a.keys.every().map(({ k }) => k.print)).toEqual(expect.arrayContaining(Object.keys(names)));
      for (const { k } of a.keys.every()) expect(k.name).toBe(names[k.print]);
      if (then === 'new') {
        await a.keys.refuse(a.project, Object.keys(names), { slug: 'two' });
        expect([a.keys.state(a.project), a.keys.question(a.project, { slug: 'two' })]).toEqual(['none', null]);
        expect(Object.values(names)).not.toContain(await a.keys.nameFor(a.project));
      } else {
        await a.keys.use(a.project, then === 'old' ? old : own!);
        expect(await a.keys.nameFor(a.project)).toBe(`name.of.${then}`);
        expect(a.keys.question(a.project, app)).toBe(null);
      }
      if (ended) break;
    }
  }, 60_000);
  it('keeps what a refused key was out of what a backup puts in use', async () => {
    const a = computer(), one = temp(), two = temp(), dir = join(a.data, 'apk'), old = await a.give();
    cpSync(dir, one, { recursive: true });
    await a.keys.refuse(a.project, [old], { slug: 'two' });
    cpSync(dir, two, { recursive: true });
    await carryKeys(one, two);
    expect(new Keys(two).printOf(a.project)).toBe(null);
    expect(await bringKeys(two, dir, (p) => p)).toEqual({ back: 0, two: [], waits: [] });
    expect(await bringKeys(one, dir, (p) => p)).toEqual({ back: 0, two: [], waits: [] });
    expect([a.keys.state(a.project), a.keys.question(a.project, { slug: 'two' })]).toEqual(['none', null]);
    // the old app is back
    expect(a.keys.question(a.project, { slug: 'one' })).toMatchObject({ about: 'moved', keys: [{ print: old }] });
  });
  it('says it when a backup has only a key that was set aside', async () => {
    const a = computer(), folder = temp(), b = computer(a.project), old = await a.give();
    await a.keys.refuse(a.project, [old], {});
    await a.save(folder, 1);
    // the person said there that it isn't this app's
    expect((await b.back(folder)).join(' ')).not.toContain('It kept the key');
    await a.keys.note(a.project, { not: undefined });
    await a.save(folder, 2);
    await b.keys.note(b.project, { not: undefined });
    expect((await b.back(folder)).join(' ')).toContain('It kept the key');
    expect(b.keys.question(b.project)?.about).toBe('moved');
  }, 30_000);
  /** A project with a window on it, where making an app is only its key, its name and a file. */
  function making() {
    const base = temp(), project = join(base, 'proj'), builds = join(base, 'b'), dir = join(base, 'data', 'apk'), keys = new Keys(dir), at = { fails: false };
    mkdirSync(builds);
    put(project, { 'package.json': '{"name":"all"}' });
    const apk = new Apk({
      data: join(base, 'data'), builds, phone: { turn: 0, close: async () => {} }, env: () => ({}), tell: () => {}, address: '127.0.0.1',
      ready: async (a) => { const q = keys.question(placeOf(a), appIn(a.root, a.part), a); return q ? { ok: false, why: 'key', ...q } : { ok: true, first: null }; },
      make: async (o) => {
        const place = placeOf(o), app = appIn(o.root, o.part);
        if (keys.state(place) !== 'here') { if (keys.state(place) === 'gone' && keys.known(place).again === undefined) throw Error('gone'); if (at.fails) throw Error('npm'); put(join(dir, 'keys'), { [`${stampOf(place)}.json`]: JSON.stringify({ cairvio: 1, project: place, at: ++nth, print: createHash('sha256').update(String(nth)).digest('hex'), store: 'eA==', password: 'x', apps: [app] }) }); }
        await keys.accept(place, app, join(o.root, o.part));
        const out = fileOf(builds, place), name = await keys.nameFor(place), print = keys.printOf(place)!;
        writeFileSync(out, `file ${print}`);
        const { size, mtimeMs } = statSync(out), made = { name: 'n', at: 1, bytes: size, version: keys.version(place) + 1, package: name };
        await keys.note(place, { version: made.version, made: { ...made, print, stamp: mtimeMs } });
        return made;
      },
    });
    /** Presses the button and says what comes of it: a question, or the key and the name of the app. */
    const press = async (part = '', key?: 'yes' | 'new', root = project) => {
      const app = { project, root, part }, place = placeOf(app), asked = keys.question(place, appIn(root, part), app);
      await apk.make(app, key === 'yes' ? asked!.keys[0]!.print : key);
      await vi.waitFor(() => { expect(apk.state(place).busy).toBe(null); });
      const { failed, made } = apk.state(place), q = keys.question(place, appIn(root, part), app);
      return failed ? `failed: ${failed.detail}` : q ? `asks ${q.about}` : `${keys.printOf(place)} ${made!.package}`;
    };
    return { base, project, keys, apk, press, at, dir };
  }
  const expo = (root: string, slug: string, npm = slug, config = false) => { rmSync(join(root, 'app.json'), { force: true }); put(root, { 'package.json': JSON.stringify({ name: npm, dependencies: { expo: '1' } }), ...(config ? { 'app.config.ts': 'x' } : { 'app.json': JSON.stringify({ expo: { slug } }) }) }); };
  it('leaves the other apps of a project alone, whatever is said about one', async () => {
    const w = making(), a = join(w.project, 'apps/a'), b = join(w.project, 'apps/b');
    expo(a, 'one'); expo(b, 'two');
    const [one, two] = [await w.press('apps/a'), await w.press('apps/b')];
    expect(new Set([...one.split(' '), ...two.split(' ')]).size).toBe(4);
    // another app comes in the place of one
    expo(a, 'three');
    expect(await w.press('apps/a')).toBe('asks same');
    const three = await w.press('apps/a', 'new');
    expect(new Set([one, two, three].flatMap((x) => x.split(' '))).size).toBe(6);
    expect([await w.press('apps/b'), await w.press('apps/a')]).toEqual([two, three]);
    // a new name for one, or settings that are a program, and a new app beside it
    expo(b, 'deux', 'two', true);
    expo(join(w.project, 'apps/0'), 'four');
    expect(await w.press('apps/0')).not.toContain('asks');
    expect(await w.press('apps/b')).toBe(two);
  }, 30_000);
  it('asks once about a copy of an app, and then keeps to the answer', async () => {
    for (const say of ['yes', 'new'] as const) {
      const w = making(), session = join(w.base, 'session');
      expo(join(w.project, 'apps/mobile'), 'shop');
      const main = await w.press('apps/mobile');
      cpSync(w.project, session, { recursive: true });
      cpSync(join(session, 'apps/mobile'), join(session, 'apps/admin'), { recursive: true });
      expect(await w.press('apps/admin', undefined, session)).toBe('asks moved');
      const copy = await w.press('apps/admin', say, session);
      expect(copy === main).toBe(say === 'yes');
      if (say === 'new') expect(copy.split(' ').some((x) => main.includes(x))).toBe(false);
      for (let i = 0; i < 2; i++) expect([await w.press('apps/mobile'), await w.press('apps/admin', undefined, session)]).toEqual([main, copy]);
    }
  }, 30_000);
  it('keeps the key and the name of an app that moved, also in a session that is not merged yet', async () => {
    for (const config of [false, true]) {
      const w = making(), session = join(w.base, 'session');
      expo(w.project, 'shop', 'shop', config);
      const main = await w.press();
      put(session, { 'package.json': '{"name":"shop"}' });
      expo(join(session, 'apps/m'), 'shop', config ? 'mobile' : 'shop', config);
      expect(await w.press('apps/m', undefined, session)).toBe('asks moved');
      expect(await w.press('apps/m', 'yes', session)).toBe(main);
      for (let i = 0; i < 2; i++) expect([await w.press(), await w.press('apps/m', undefined, session)]).toEqual([main, main]);
      // the number of the version goes on over both
      const last = w.keys.version(w.project);
      await w.press('apps/m', undefined, session);
      expect(w.keys.version(w.project)).toBe(last + 1);
    }
    // the folder above it becomes the project
    const w = making(), up = { project: w.base, root: w.base, part: 'proj' };
    expo(w.project, 'shop');
    await w.press();
    expect(w.keys.question(placeOf(up), appIn(w.base, 'proj'), up)).toBe(null);
  }, 30_000);
  it('offers the key of an app that took the place of another one', async () => {
    const w = making(), a = join(w.project, 'a'), b = join(w.project, 'b');
    expo(a, 'one'); expo(b, 'two');
    const one = await w.press('a');
    await w.press('b');
    rmSync(b, { recursive: true });
    renameSync(a, b);
    expect(w.keys.question(b, appIn(w.project, 'b'), { project: w.project, root: w.project })?.keys.map((k) => k.print)).toContain(one.split(' ')[0]);
  }, 30_000);
  it('does not ask again after a no when making the app then fails, and shows no file of another key', async () => {
    const w = making();
    expo(w.project, 'one');
    const one = await w.press();
    expo(w.project, 'two');
    expect(await w.press()).toBe('asks same');
    w.at.fails = true;
    expect(await w.press('', 'new')).toBe('failed: npm');
    expect(w.apk.state(w.project).made).toBe(null);
    expect(await w.press()).toBe('failed: npm');
    w.at.fails = false;
    const two = await w.press();
    expect(new Set([...one.split(' '), ...two.split(' ')]).size).toBe(4);
    // lost, and a new one: the file with the old key is no longer good
    rmSync(join(w.dir, 'keys', `${stampOf(w.project)}.json`));
    expect(w.apk.state(w.project).made).toBeTruthy();
    put(join(w.dir, 'keys'), { [`${stampOf(w.project)}.json`]: JSON.stringify({ cairvio: 1, project: w.project, at: 1, print: 'd'.repeat(64), store: 'eA==', password: 'x' }) });
    expect(w.apk.state(w.project).made).toBe(null);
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
  it('offers an app that is back in its folder its own key again', async () => {
    const w = making(), s = join(w.base, 'session');
    expo(w.project, 'one'); expo(s, 'two');
    const one = await w.press();
    expect(await w.press('', undefined, s)).toBe('asks same');
    const two = await w.press('', 'new', s);
    for (let i = 0; i < 3; i++) for (const [root, print] of [[w.project, one], [s, two]] as const) {
      const app = { project: w.project, root, part: '' }, ask = w.keys.question(w.project, appIn(root, ''), app)!, own = ask.keys.find((k) => print.startsWith(k.print))!;
      expect([ask.about, ask.keys.length]).toEqual(['same', 2]);
      await w.apk.make(app, own.print);
      await vi.waitFor(() => expect(w.apk.state(w.project).busy).toBe(null));
      expect(await w.press('', undefined, root)).toBe(print);
    }
  });
  it('asks about a new app with the same name where a moved one stood, and not about a copy', async () => {
    const w = making(), a = join(w.project, 'apps/my-app'), b = join(w.project, 'apps/recipes');
    expo(a, 'my-app');
    const first = await w.press('apps/my-app');
    renameSync(a, b);
    expect(await w.press('apps/recipes', 'yes')).toBe(first);
    expo(a, 'my-app');
    expect(await w.press('apps/my-app')).toBe('asks same');
    expect(w.keys.question(a, appIn(a, ''), { project: w.project, root: w.project })?.moved).toBe(b);
    const fresh = await w.press('apps/my-app', 'new');
    expect(fresh.split(' ').some((x) => first.includes(x))).toBe(false);
    expect([await w.press('apps/my-app'), await w.press('apps/recipes')]).toEqual([fresh, first]);
    // a copy: the person says so in both places, and then neither asks again
    const c = join(w.project, 'apps/copy');
    cpSync(b, c, { recursive: true });
    expect(await w.press('apps/copy')).toBe('asks moved');
    await w.apk.make({ project: w.project, root: w.project, part: 'apps/copy' }, first.split(' ')[0]);
    await vi.waitFor(() => expect(w.apk.state(c).busy).toBe(null));
    expect(await w.press('apps/recipes')).toBe('asks same');
    expect(await w.press('apps/recipes', 'yes')).toBe(first);
    expect([await w.press('apps/recipes'), await w.press('apps/copy')]).toEqual([first, first]);
  });
  it('asks it too when the new app was there before the moved one had its answer, or the place was used before', async () => {
    const w = making(), a = join(w.project, 'apps/a'), b = join(w.project, 'apps/b');
    expo(a, 'my-app');
    const first = await w.press('apps/a');
    renameSync(a, b); expo(a, 'my-app');
    expect(await w.press('apps/b')).toBe('asks moved');
    expect(await w.press('apps/b', 'yes')).toBe(first);
    expect(await w.press('apps/a')).toBe('asks same');
    // also on a computer that gets it all from a backup, whichever comes first
    for (let i = 0; i < 2; i++) { const to = join(temp(), 'apk'); await bringKeys(w.dir, to, (p) => p); expect(new Keys(to).question(a, appIn(a, ''), { project: w.project, root: w.project })?.about).toBe('same'); }
    // moved there and back, and in a session that was thrown away
    for (const session of [false, true]) {
      const v = making(), s = join(v.base, 's'), one = join(v.project, 'apps/a'), two = join(v.project, 'apps/b');
      expo(one, 'my-app');
      const was = await v.press('apps/a');
      if (session) { expo(join(s, 'apps/b'), 'my-app'); await v.press('apps/b', 'yes', s); rmSync(s, { recursive: true }); } else { renameSync(one, two); await v.press('apps/b', 'yes'); renameSync(two, one); }
      expect(await v.press('apps/a')).toBe(was);
      expo(two, 'my-app');
      expect(await v.press('apps/b')).toBe('asks same');
    }
  });
  it('asks about a project whose folder and app both got a new name', async () => {
    const w = making(), now = join(w.base, 'recipes');
    expo(w.project, 'my-app');
    const at = Date.now() + 1000, print = 'd'.repeat(64);
    put(join(w.dir, 'keys'), { [`${stampOf(w.project)}.json`]: JSON.stringify({ cairvio: 1, project: w.project, at, print, store: 'eA==', password: 'x', apps: [appIn(w.project, '')] }) });
    renameSync(w.project, now); expo(now, 'recipes');
    expect(w.keys.question(now, appIn(now, ''), { project: now, root: now })).toMatchObject({ about: 'moved', keys: [{ print }] });
  });
  it('asks about a key that a backup brought after a yes to a new one', async () => {
    const w = making(), from = join(temp(), 'apk'), print = 'e'.repeat(64), key = `${stampOf(w.project)}.json`;
    expo(w.project, 'one');
    await w.press();
    rmSync(join(w.dir, 'keys', key));
    w.at.fails = true;
    await w.press('', 'new');
    put(join(from, 'keys'), { [key]: JSON.stringify({ cairvio: 1, project: w.project, at: 1, print, store: 'eA==', password: 'x', apps: [appIn(w.project, '')] }) });
    expect((await bringKeys(from, w.dir, (p) => p)).waits).toHaveLength(1);
    expect(w.keys.question(w.project, appIn(w.project, ''))).toMatchObject({ about: 'gone', keys: [{ print }] });
  });
  it('asks nothing in the project itself while an app only moved in a session', async () => {
    const w = making(), s = join(w.base, 'session');
    expo(join(w.project, 'apps/a'), 'a'); expo(join(s, 'apps/b'), 'a');
    const first = await w.press('apps/a');
    expect(await w.press('apps/b', 'yes', s)).toBe(first);
    expect(await w.press('apps/a')).toBe(first);
  });
  it('remembers that a new key may be made when the app could not be made then', async () => {
    const w = making();
    expo(w.project, 'one');
    const first = await w.press();
    rmSync(join(w.dir, 'keys', `${stampOf(w.project)}.json`));
    expect(await w.press()).toBe('asks gone');
    w.at.fails = true;
    expect(await w.press('', 'new')).toBe('failed: npm');
    w.at.fails = false;
    const next = await w.press();
    expect([next.split(' ')[1], next === first]).toEqual([first.split(' ')[1], false]);
    // it counted for that one only
    rmSync(join(w.dir, 'keys', `${stampOf(w.project)}.json`));
    expect(await w.press()).toBe('asks gone');
  });
  it('does not ask a new project about an app that is gone and has nothing in common with it', async () => {
    const a = computer(), old = join(temp(), 'try'), at = temp(), print = await a.give(old, { apps: [{ slug: 'try', npm: 'try' }] });
    expect(a.keys.question(at, { slug: 'x', npm: 'x' })).toBe(null);
    expect(a.keys.question(at, { slug: 'x', npm: 'try' })).toMatchObject({ about: 'moved', keys: [{ print }] });
  });
  it('does not ask again which key is right when the same backup is put back twice', async () => {
    const a = computer(), folder = temp();
    await a.give();
    await a.save(folder, 1);
    const b = computer(a.project), own = await b.give();
    await b.back(folder);
    await b.back(folder);
    expect(b.keys.question(b.project)?.about).toBe('two');
    await b.keys.use(b.project, own);
    await b.back(folder);
    expect([b.keys.question(b.project), b.keys.printOf(b.project)]).toEqual([null, own]);
  }, 30_000);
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
    const apk: Apk = new Apk({ data: join(w.base, 'data'), builds: w.builds, phone, env: () => process.env, tell: (s) => { told.push(s); }, address: '127.0.0.1', ready: async () => ({ ok: true, first: 'computer' }), make: (o) => makeApk({ ...o, tools: w.tools, programs, claim: simply, free: async () => Infinity }) });
    return { apk, told, phone, app: { project: w.project, root: w.project, part: '' } };
  }
  it('stops everything a build started, and the next one works', async () => {
    const w = world(), { apk, app } = window(w);
    w.mode('hang java');
    await apk.make(app);
    await vi.waitFor(() => expect(existsSync(`${w.log}.pids`)).toBe(true), { timeout: 15_000, interval: 50 });
    const pids = await vi.waitFor(() => { const p = w.pids(); expect(p.every(Boolean) && p.length === 2).toBe(true); return p; });
    expect(pids.map(runs)).toEqual([true, true]);
    expect(apk.working).toBe(true);
    await apk.cancel();
    expect(apk.working).toBe(false);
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
    await vi.waitFor(() => expect(apk.state(w.project)).toMatchObject({ busy: null, made: {} }), { timeout: 15_000 });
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
