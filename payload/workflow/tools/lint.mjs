#!/usr/bin/env node
// The gate's `lint` check: Biome, over the files this change touches. In production, and where a change can't be told, over all of
// them. So a project whose first version was made quickly is not stopped for old code, and new code always keeps the rules.
//   node workflow/tools/lint.mjs
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { changeBase } from './lib/branch.mjs';
import { FILE, readLevels } from './lib/levels.mjs';
import { standalone } from './lib/standalone.mjs';

process.chdir(standalone?.projectRoot ?? execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim());
const BIOME = 'node_modules/@biomejs/biome/bin/biome';
const AT_ONCE = 100; // Windows takes about 32,000 letters in one command
if (!existsSync(BIOME)) {
  console.log('lint: Biome is not installed here, so nothing was checked. Install the packages first: npm install, then run it again.');
  process.exit(1);
}

const git = (...args) => { try { return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
/** The files to read: the changed ones, or the whole folder. */
function toRead() {
  const file = standalone ? '.cairvio/levels.json' : FILE;
  if (readLevels(existsSync(file) ? readFileSync(file, 'utf8') : null).phase === 'production') return ['.'];
  const base = process.env.CAIRVIO_GATE_BASE || changeBase(git);
  const changed = base ? git('diff', '--name-only', '--diff-filter=d', '-z', base) : null;
  // other rules, or another Biome, are about every file
  if (changed === null) return ['.'];
  const all = [...changed.split('\0'), ...(git('ls-files', '--others', '--exclude-standard', '-z') ?? '').split('\0')].filter(Boolean);
  return all.includes('biome.json') || all.includes('biome.jsonc') ? ['.'] : [...new Set(all)];
}

const files = toRead();
let failed = false;
for (let i = 0; i < files.length; i += AT_ONCE) {
  const r = spawnSync(process.execPath, [BIOME, 'check', '--no-errors-on-unmatched', '--files-ignore-unknown=true', ...files.slice(i, i + AT_ONCE)], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status === 0) continue;
  failed = true;
  console.log(`${r.stdout ?? ''}${r.stderr ?? ''}`);
}
if (failed) { console.log('lint: npx biome check --write <file> mends the layout and most of the rest'); process.exit(1); }
console.log(files[0] === '.' ? 'lint: every file is fine' : `lint: ${files.length} changed file${files.length === 1 ? '' : 's'} read, nothing wrong`);
