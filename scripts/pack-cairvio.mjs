#!/usr/bin/env node
// Stages a clean Cairvio runtime package (explicit allowlist; no internal tests, fixtures or legacy installers)
// and packs it with `npm pack`.
//   node scripts/pack-cairvio.mjs [--out DIR] [--version X.Y.Z] [--dry-run] [--json]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractReleaseNotes } from './release-notes.mjs';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';

/** Explicit allowlist of paths copied into a Cairvio release package. */
export const RELEASE_ALLOWLIST = [
  'bin/cairvio.mjs',
  'src',
  'defaults',
  'schemas',
  'templates',
  'modules',
  'starter/lang.json',
  'starter/others.json',
  'starter/package-scripts.json',
  'starter/settings.local.json',
  'starter/tsconfig.json',
  'starter-ts',
  'starter-python',
  'starter/docs',
  'payload/.claude/skills',
  'payload/docs',
  'payload/workflow/guides',
  'payload/workflow/tools',
  'payload/workflow/scripts',
];

/** Fails if release docs, app/package.json, or CHANGELOG.md disagree with `ver`. */
export function checkReleaseDocVersions(root, ver) {
  const mismatches = [];
  for (const rel of ['README.md', 'docs/CAIRVIO-GUIDE.md', 'docs/WINDOW.md']) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, 'utf8');
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      for (const m of lines[i].matchAll(/\b(6\.\d+\.\d+)\b/g)) {
        if (m[1] !== ver) mismatches.push(`${rel}:${i + 1} names ${m[1]} (expected ${ver})`);
      }
    }
  }
  const appPkg = join(root, 'app/package.json');
  if (existsSync(appPkg)) {
    const appVer = JSON.parse(readFileSync(appPkg, 'utf8')).version;
    if (appVer !== ver) mismatches.push(`app/package.json has version ${appVer} (expected ${ver})`);
  }
  const changelog = join(root, 'CHANGELOG.md');
  if (existsSync(changelog)) {
    try {
      extractReleaseNotes(readFileSync(changelog, 'utf8'), ver);
    } catch (err) {
      mismatches.push(err.message);
    }
  }
  if (mismatches.length) {
    throw Error('Release docs name another Cairvio version:\n  ' + mismatches.join('\n  '));
  }
}

/** Stages a clean Cairvio release tree into `stageDir` with explicit metadata and VERSION. */
export function stageRelease({ root = kitRoot, stageDir, versionOverride } = {}) {
  const ver = versionOverride ?? readFileSync(join(root, 'VERSION'), 'utf8').trim();
  if (!/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(ver)) {
    throw Error('Invalid release version: ' + ver);
  }
  if (!versionOverride) checkReleaseDocVersions(root, ver);
  mkdirSync(stageDir, { recursive: true });
  writeFileSync(join(stageDir, 'VERSION'), ver + '\n');
  for (const rel of RELEASE_ALLOWLIST) {
    const from = join(root, rel);
    if (!existsSync(from)) throw Error('Missing allowlisted release asset: ' + rel);
    const to = join(stageDir, rel);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true });
  }
  const pkg = {
    name: 'cairvio',
    version: ver,
    type: 'module',
    description: 'Cairvio standalone workflow CLI and runtime.',
    bin: { cairvio: 'bin/cairvio.mjs' },
    engines: { node: '>=24' },
    files: [
      'VERSION',
      'bin/',
      'src/',
      'defaults/',
      'schemas/',
      'templates/',
      'modules/',
      'starter/lang.json',
      'starter/others.json',
      'starter/package-scripts.json',
      'starter/settings.local.json',
      'starter/tsconfig.json',
      'starter-ts/',
      'starter-python/',
      'starter/docs/',
      'payload/.claude/skills/',
      'payload/docs/',
      'payload/workflow/guides/',
      'payload/workflow/tools/',
      'payload/workflow/scripts/',
    ],
  };
  writeFileSync(join(stageDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  return { version: ver, stageDir };
}

/** Packs a staged Cairvio release with `npm pack`. Returns { version, tarball, sha256, output } (tarball is null on dryRun). */
export function packRelease({ root = kitRoot, outDir, versionOverride, dryRun = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'cairvio-stage-'));
  const stageDir = join(tmp, 'pkg');
  try {
    const { version } = stageRelease({ root, stageDir, versionOverride });
    const cmd = dryRun ? 'pack --dry-run' : 'pack';
    const r = win
      ? spawnSync(`npm.cmd ${cmd}`, { cwd: stageDir, encoding: 'utf8', shell: true, windowsHide: true, maxBuffer: 32 << 20 })
      : spawnSync('npm', dryRun ? ['pack', '--dry-run'] : ['pack'], { cwd: stageDir, encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20 });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
    if (r.status !== 0) throw Error('npm pack failed:\n' + out);
    if (dryRun) return { version, tarball: null, sha256: null, output: out };
    const name = (r.stdout ?? '').trim().split(/\r?\n/).at(-1)?.trim();
    const stagedTgz = join(stageDir, name);
    const destDir = outDir ? resolve(outDir) : stageDir;
    if (outDir) {
      mkdirSync(destDir, { recursive: true });
      copyFileSync(stagedTgz, join(destDir, name));
    }
    const tarball = join(destDir, name);
    const sha256 = createHash('sha256').update(readFileSync(tarball)).digest('hex');
    if (outDir) writeFileSync(tarball + '.sha256', `${sha256}  ${name}\n`);
    return { version, tarball, sha256, output: out };
  } finally {
    if (dryRun || outDir) rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const opt = f => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  const dryRun = args.includes('--dry-run');
  const outDir = opt('--out') ?? (dryRun ? undefined : join(kitRoot, 'dist-cairvio'));
  const res = packRelease({ root: kitRoot, outDir, versionOverride: opt('--version'), dryRun });
  if (args.includes('--json')) console.log(JSON.stringify(res, null, 2));
  else if (dryRun) console.log(res.output);
  else console.log(`Packed cairvio ${res.version}: ${res.tarball} (sha256:${res.sha256})`);
}
