import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, join, resolve } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { addToPath, commandFiles, keepVersion, leave, onPath, putCommand, putModels, putStopPoints, runNode, takenOff } from '../src/engine/computer';
import { projectAt } from '../src/engine/store';

const program = resolve(__dirname, '../../bin/cairvio.mjs');
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const unix = test.skipIf(process.platform === 'win32');
afterEach(() => vi.unstubAllEnvs());

/** A home of its own, so no test touches the agents of whoever runs it. */
function home() {
  const dir = temp();
  for (const [k, v] of Object.entries({ HOME: dir, USERPROFILE: dir, CAIRVIO_HOME: join(dir, '.cairvio'), CLAUDE_CONFIG_DIR: join(dir, '.claude'), CODEX_HOME: join(dir, '.codex'), XDG_CONFIG_HOME: join(dir, '.config') })) vi.stubEnv(k, v);
  return dir;
}

test('the command for Windows names the person’s folder by its variable, and an answer with a ) in it can’t end it early', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\Zoë\\AppData\\Local', USERPROFILE: 'C:\\Users\\Zoë' };
  const kit = 'C:\\Users\\Zoë\\AppData\\Local\\Programs\\cairvio-app\\resources\\cairvio\\bin\\cairvio.mjs', self = 'C:\\Users\\Zoë\\AppData\\Local\\Programs\\cairvio-app\\Cairvio.exe';
  const { 'cairvio.cmd': cmd, cairvio } = commandFiles(kit, 'C:\\Program Files\\nodejs\\node.exe', self, env);
  expect(cmd).not.toMatch(/Zoë|^\s*[()]|\($/m);
  expect(cmd!.split('\r\n').slice(2, 8)).toEqual([
    'if not exist "C:\\Program Files\\nodejs\\node.exe" goto self',
    '"C:\\Program Files\\nodejs\\node.exe" "%LOCALAPPDATA%\\Programs\\cairvio-app\\resources\\cairvio\\bin\\cairvio.mjs" %*',
    'exit /b %ERRORLEVEL%', ':self', 'set ELECTRON_RUN_AS_NODE=1',
    '"%LOCALAPPDATA%\\Programs\\cairvio-app\\Cairvio.exe" "%LOCALAPPDATA%\\Programs\\cairvio-app\\resources\\cairvio\\bin\\cairvio.mjs" %*',
  ]);
  expect(cairvio).toContain("exec 'C:/Program Files/nodejs/node.exe'");
  expect(commandFiles(kit, null, self, env)['cairvio.cmd']).not.toContain('if not exist');
});

unix('the command works with Node.js, and without it through the program itself', () => {
  const dir = temp();
  const self = join(dir, 'it’s me');
  writeFileSync(self, `#!/bin/sh\n[ "$ELECTRON_RUN_AS_NODE" = 1 ] || exit 9\nexec '${process.execPath}' "$@"\n`); chmodSync(self, 0o755);
  for (const [name, node] of [['with', process.execPath], ['without', null], ['gone', join(dir, 'old-node')]] as const) {
    const file = join(dir, name);
    writeFileSync(file, commandFiles(program, node, self)['cairvio']!); chmodSync(file, 0o755);
    expect(execFileSync(file, ['--version'], { encoding: 'utf8' }), name).toMatch(/\d+\.\d+\.\d+/);
  }
});

unix('it comes first in the path, once, and an older one of the person’s own stays behind it', () => {
  home();
  const old = temp(); writeFileSync(join(old, 'cairvio'), ''); vi.stubEnv('PATH', [old, process.env.PATH].join(delimiter));
  const folder = putCommand(program); putCommand(program);
  expect(process.env.PATH!.split(delimiter).filter((f) => f === folder)).toHaveLength(1);
  expect(onPath('cairvio')).toBe(join(folder, 'cairvio'));
  const env = { Path: 'a' }; addToPath(env, ['b']); expect(env).toEqual({ Path: `a${delimiter}b` });
});

test('it knows two models for a review, and never touches what somebody chose', () => {
  const at = join(home(), '.cairvio'), file = join(at, 'config.json'), read = () => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  expect(putModels()).toBe(true);
  expect(read()).toMatchObject({ schemaVersion: 1, assignments: { build: 'primary', review: 'opposite' } });
  expect(putModels()).toBe(false);
  for (const own of ['{"models":{}}', '{"assignments":{"review":"primary"}}', '[]', 'not json']) { writeFileSync(file, own); expect([putModels(), readFileSync(file, 'utf8')]).toEqual([false, own]); }
  writeFileSync(file, '{"schemaVersion":1,"editor":"vim"}');
  expect([putModels(), read().editor]).toEqual([true, 'vim']);
});

test('a script runs without Node.js on the computer', async () => {
  vi.stubEnv('PATH', temp());
  const out = await new Promise((done) => runNode(['-p', 'process.env.ELECTRON_RUN_AS_NODE'], { cwd: tmpdir(), timeout: 20_000, maxBuffer: 1 << 20 }, (_e, o) => done(o.trim())));
  expect(out).toBe('1');
});

test('a project can count on the stop points of the computer, and they go when the program goes', async () => {
  const dir = home();
  const cairvio = async (cwd: string, args: string[]) => execFileSync(process.execPath, [program, ...args], { cwd, encoding: 'utf8' });
  const project = join(temp(), 'app');
  mkdirSync(project); execFileSync('git', ['init', '-q'], { cwd: project });
  const where = await putStopPoints(cairvio, ['claude', 'codex']);
  await cairvio(project, ['init', '--agents', 'claude,codex', ...where]);
  expect(existsSync(join(project, '.claude')) || existsSync(join(project, '.codex'))).toBe(false);
  expect(projectAt(project)).toEqual({ path: project, name: basename(project), cairvio: true, without: ['opencode', 'antigravity'] });
  mkdirSync(join(dir, '.cairvio/bin'), { recursive: true });
  await leave(program);
  expect(projectAt(project).cairvio).toBe(false);
  expect(existsSync(join(dir, '.cairvio/bin'))).toBe(false);
  // that was the program going, not the person's wish. A wish is kept, until they ask for them again
  expect(takenOff()).toEqual([]);
  await cairvio(project, ['computer', '--agents', 'codex', '--remove']);
  expect(takenOff()).toEqual(['codex']);
  await putStopPoints(cairvio, ['codex']);
  expect(takenOff()).toEqual([]);
  // another project doesn't count on them, whatever the computer has
  await putStopPoints(cairvio, ['claude']);
  writeFileSync(join(project, 'cairvio.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')), agentFiles: 'project' }));
  expect(projectAt(project).cairvio).toBe(false);
  expect(await putStopPoints(async () => { throw Error('an older Cairvio'); }, ['claude'])).toEqual([]);
}, 60_000);

test('an agent whose settings can’t be read isn’t held after the program is gone', async () => {
  const dir = home();
  execFileSync(process.execPath, [program, 'computer', '--agents', 'claude,codex'], { cwd: dir });
  const bin = putCommand(program), broken = join(dir, '.claude/settings.json');
  writeFileSync(broken, `${readFileSync(broken, 'utf8')},`);
  await leave(program);
  expect(existsSync(join(dir, '.codex/hooks.json'))).toBe(false);
  for (const f of ['cairvio', 'cairvio.cmd']) expect(readFileSync(join(bin, f), 'utf8')).toContain('settings of claude');
  if (process.platform !== 'win32') execFileSync(join(bin, 'cairvio'), ['stop-points', '--everywhere', '--tool'], { stdio: 'ignore' });
}, 60_000);

test('the version a project names stays on the computer when a newer one comes', async () => {
  const dir = home(), kit = temp(), at = join(dir, '.cairvio/versions/1.2.3');
  mkdirSync(join(kit, 'bin'));
  const make = (text: string) => { writeFileSync(join(kit, 'VERSION'), '1.2.3\n'); writeFileSync(join(kit, 'bin/cairvio.mjs'), text); };
  make('one'); await keepVersion(kit, 'a');
  make('two'); await keepVersion(kit); await keepVersion(kit, 'a');
  expect(readFileSync(join(at, 'bin/cairvio.mjs'), 'utf8')).toBe('one');
  await keepVersion(kit, 'b');
  expect(readFileSync(join(at, 'bin/cairvio.mjs'), 'utf8')).toBe('two');
  expect(existsSync(join(at, '.complete'))).toBe(true);
});

test('leaves the agents’ own folders alone once it is only tried out', async () => {
  vi.resetModules();
  const own = await import('../src/engine/computer'), asked: string[][] = [], cairvio = async (_cwd: string, args: string[]) => { asked.push(args); return ''; };
  expect(await own.putStopPoints(cairvio, ['claude'])).toEqual(own.ON_COMPUTER);
  own.staysOff();
  expect(await own.putStopPoints(cairvio, ['claude'])).toEqual([]);
  expect(asked).toHaveLength(1);
});
