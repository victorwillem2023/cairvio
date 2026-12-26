#!/usr/bin/env node
// Cairvio typecheck: scaffolds a fresh TypeScript project with every module via `cairvio new` +
// `cairvio module add --scaffold`, runs `tsc --noEmit`, and checks every runtime `.d.mts` declaration.
//   npm run typecheck
//   npm run typecheck -- --fresh
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const opts = (cwd, env = process.env) => ({ cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
const run = (cmd, args, cwd, env) => (cmd === 'npm'
  ? execSync(['npm', ...args].map(a => (/^[\w@.\/:=-]+$/.test(a) ? a : JSON.stringify(a))).join(' '), opts(cwd, env))
  : execFileSync(cmd, args, opts(cwd, env)));

const MODULES = ['ui', 'security', 'testing', 'dev', 'map', 'deploy', 'production', 'ai', 'cluster'];
const DEV_DEPS = ['tsx', 'typescript', '@types/node@^26', '@happy-dom/global-registrator', 'esbuild', '@babel/parser'];
const APP_DEPS = ['@anthropic-ai/sdk', 'zod'];
const depKey = createHash('sha256').update(JSON.stringify({ DEV_DEPS, APP_DEPS })).digest('hex').slice(0, 12);

const tmp = mkdtempSync(join(tmpdir(), 'cairvio-typecheck-'));
const home = join(tmp, 'home');
const dir = join(tmp, 'app');
mkdirSync(home, { recursive: true });
const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(tmp, 'empty.gitconfig') };

try {
  const bin = join(kit, 'bin/cairvio.mjs');
  run(process.execPath, [bin, 'new', dir, '--lang', 'typescript'], tmp, env);

  // Test the starter as created, using only its own package.json, before adding extra packages or modules.
  run('npm', ['install', '--silent', '--no-audit', '--no-fund'], dir, env);
  run('npm', ['run', 'typecheck', '--silent'], dir, env);
  run('npm', ['test', '--silent'], dir, env);
  console.log('typecheck: starter clean (cairvio new as created)');
  rmSync(join(dir, 'node_modules'), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  rmSync(join(dir, 'package-lock.json'), { force: true });

  run(process.execPath, [bin, 'module', 'add', ...MODULES, '--scaffold'], dir, env);

  const cacheBase = process.env.CAIRVIO_TYPECHECK_CACHE?.trim() || tmpdir();
  const cache = join(cacheBase, `cairvio-typecheck-deps-${depKey}`);
  const done = join(cache, 'installed');
  const fresh = existsSync(done) && Date.now() - statSync(done).mtimeMs < 7 * 864e5 && !process.argv.includes('--fresh');
  if (!fresh) {
    console.log(`typecheck: installing packages into ${cache} (again after 7 days, or with --fresh)`);
    rmSync(cache, { recursive: true, force: true });
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, 'package.json'), '{ "private": true }\n');
    run('npm', ['i', '--silent', '--no-audit', '--no-fund', ...DEV_DEPS, ...APP_DEPS], cache);
    writeFileSync(done, `${depKey}\n`);
  }
  symlinkSync(join(cache, 'node_modules'), join(dir, 'node_modules'), win ? 'junction' : 'dir');
  try {
    run('npm', ['run', 'typecheck', '--silent'], dir);
    console.log('typecheck: clean (cairvio new + all 9 modules)');
    const rt = run(process.execPath, [join(kit, 'scripts', 'typecheck-runtime.mjs'), '--node-modules', join(cache, 'node_modules')], kit);
    if (rt.trim()) console.log(rt.trim());
  } catch (e) {
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.trim();
    console.error(`${out}\n\ntypecheck: FAILED.`);
    process.exitCode = 1;
  }
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
