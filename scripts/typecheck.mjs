#!/usr/bin/env node
// The kit's own typecheck: installs the kit, every module and part, into a throwaway project and runs that project's
// npm run typecheck, as a project does after an update. A kit type that disagrees with its own test or code fails here,
// not in the owner's project. The packages the install line names are kept in a cache folder (once per package list).
//   npm run typecheck              before every release (CLAUDE.md, *A release*)
//   npm run typecheck -- --fresh   installs the packages again now (the cache is refreshed by itself after 7 days, so new
//                                  versions in the install line's ranges are checked as a new project gets them)
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const opts = (cwd) => ({ cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
// npm is npm.cmd on Windows, which runs only through a shell: one command line (the package names come from the install line;
// a range like @types/node@^26 goes in double quotes, where cmd.exe keeps its ^)
const run = (cmd, args, cwd) => (cmd === 'npm' ? execSync(['npm', ...args].map((a) => (/^[\w@.\/:=-]+$/.test(a) ? a : JSON.stringify(a))).join(' '), opts(cwd)) : execFileSync(cmd, args, opts(cwd)));
const MODULES = 'ui,security,testing,dev,map,deploy,production,cluster';

const tmp = mkdtempSync(join(tmpdir(), 'kit-typecheck-'));
const dir = join(tmp, 'app');
try {
  mkdirSync(dir);
  run('git', ['init', '-q'], dir);
  const said = run('node', [join(kit, 'install.mjs'), dir, '--project', 'Typecheck', '--repo', 'example/typecheck', '--modules', MODULES, '--with', 'ai', '--full'], kit);
  // the packages the install line asks for, what a fresh project installs before its first typecheck: one npm i per part
  // ("npm i -D <tools> && npm i <libraries>" with a module that brings libraries)
  const line = /(npm i -D [^\n]+)/.exec(said)?.[1]?.trim();
  if (!line) throw new Error(`typecheck: the install printed no "npm i -D" line:\n${said.slice(-1500)}`);
  const steps = line.split('&&').map((s) => s.trim().split(/\s+/).slice(2)).filter((a) => a.some((p) => !p.startsWith('-')));
  const cache = join(tmpdir(), `kit-typecheck-deps-${createHash('sha256').update(line).digest('hex').slice(0, 12)}`);
  // written only once every step installed: a half-filled cache (a network error, Ctrl+C) is filled again, an old one too
  const done = join(cache, 'installed');
  const fresh = existsSync(done) && Date.now() - statSync(done).mtimeMs < 7 * 864e5 && !process.argv.includes('--fresh');
  if (!fresh) {
    console.log(`typecheck: installing the packages into ${cache} (again after 7 days, or with --fresh)`);
    rmSync(cache, { recursive: true, force: true });
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, 'package.json'), '{ "private": true }\n');
    for (const args of steps) run('npm', ['i', '--silent', '--no-audit', '--no-fund', ...args], cache);
    writeFileSync(done, `${line}\n`);
  }
  symlinkSync(join(cache, 'node_modules'), join(dir, 'node_modules'), win ? 'junction' : 'dir');
  try {
    run('npm', ['run', 'typecheck', '--silent'], dir);
    console.log(`typecheck: clean (every module, --with ai --full)`);
    const rt = run('node', [join(kit, 'scripts', 'typecheck-runtime.mjs'), '--node-modules', join(cache, 'node_modules')], kit);
    if (rt.trim()) console.log(rt.trim());
  } catch (e) {
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.trim();
    // a project path names its kit file: payload/<path>, or modules/<name>/{payload,starter}/<path>
    console.error(`${out}\n\ntypecheck: FAILED. Each path above is a project path: its kit file is payload/<path> or modules/<name>/{payload,starter}/<path>.`);
    process.exitCode = 1;
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
