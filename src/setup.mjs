// `cairvio setup`: prepares CAIRVIO_HOME and installs an exact runtime release atomically.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isExactVersion, isInstalledVersion, versionDir } from './versions.mjs';
import { isHeld } from './locked.mjs';
import { version as bundledVersion } from './project.mjs';
import { setupWelcome } from './welcome.mjs';
import { localBranchGuardState } from './protect-local.mjs';

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Acquires an exclusive lockfile for serializing concurrent installs of the same version. */
function acquireLock(lockPath, timeoutMs = 30000) {
  mkdirSync(dirname(lockPath), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      const fd = openSync(lockPath, 'wx');
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }) + '\n');
      closeSync(fd);
      return () => { try { unlinkSync(lockPath); } catch { /* already gone */ } };
    } catch (err) {
      if (!isHeld(err)) throw err;
      // Clear stale locks older than 5 minutes
      try {
        if (Date.now() - statSync(lockPath).mtimeMs > 5 * 60 * 1000) { unlinkSync(lockPath); continue; }
      } catch { /* raced with unlock */ }
      if (Date.now() >= deadline) throw err.code !== 'EEXIST' ? err : Error('Timed out waiting for another cairvio setup to finish: ' + lockPath);
      sleepMs(50);
    }
  }
}

function locateTarball(from, ver) {
  const source = from ?? process.env.CAIRVIO_DIST;
  if (!source) throw Error(`Cairvio ${ver} has to come from a file, and none was named. In a copy of the Cairvio repository at that version, npm run pack:cairvio makes dist-cairvio/cairvio-${ver}.tgz. Then: cairvio setup --version ${ver} --from <that file>.`);
  const resolved = resolve(source);
  if (!existsSync(resolved)) throw Error('Distribution source not found: ' + resolved);
  if (statSync(resolved).isDirectory()) {
    const candidate = join(resolved, `cairvio-${ver}.tgz`);
    if (!existsSync(candidate)) throw Error(`Release archive not found: ${candidate}`);
    return candidate;
  }
  return resolved;
}

function verifyIntegrity(tarball, explicitSha) {
  let expected = explicitSha;
  if (expected !== null && expected !== undefined) {
    if (!/^[0-9a-f]{64}$/i.test(String(expected).trim())) {
      throw Error(`Invalid --sha256 digest: ${JSON.stringify(expected)}`);
    }
    expected = String(expected).trim();
  } else if (existsSync(tarball + '.sha256')) {
    const parsed = readFileSync(tarball + '.sha256', 'utf8').trim().split(/\s+/)[0] ?? '';
    if (!/^[0-9a-f]{64}$/i.test(parsed)) {
      throw Error(`Integrity check failed: invalid or empty sidecar ${tarball}.sha256`);
    }
    expected = parsed;
  }
  const actual = createHash('sha256').update(readFileSync(tarball)).digest('hex');
  if (expected && actual.toLowerCase() !== expected.toLowerCase()) {
    throw Error(`Integrity check failed for ${tarball}: expected sha256 ${expected}, got ${actual}`);
  }
  return actual;
}

function tarBinary() {
  if (process.platform === 'win32') {
    const sysTar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    if (existsSync(sysTar)) return sysTar;
  }
  return 'tar';
}

function renameWithRetry(from, to) {
  for (let i = 0; i < 6; i++) {
    try { renameSync(from, to); return; }
    catch (err) {
      if (i === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err?.code)) throw err;
      sleepMs(100 * (i + 1));
    }
  }
}

/** Installs an exact release into `<home>/versions/<version>/` atomically with lock serialization. */
export function installVersion({ home, targetVersion, from, sha256 }) {
  if (!isExactVersion(targetVersion)) {
    throw Error('Invalid version ' + JSON.stringify(targetVersion) + ' (expected exact X.Y.Z)');
  }
  const versionsDir = join(home, 'versions');
  mkdirSync(versionsDir, { recursive: true });
  const finalDir = versionDir(home, targetVersion);
  if (isInstalledVersion(home, targetVersion)) {
    return { version: targetVersion, dir: finalDir, source: 'cached', alreadyInstalled: true };
  }
  const release = acquireLock(join(versionsDir, `.lock-${targetVersion}`));
  const tmpDir = join(versionsDir, `.tmp-${targetVersion}-${process.pid}-${randomBytes(4).toString('hex')}`);
  try {
    // Re-check after acquiring lock: another process may have finished installing it.
    if (isInstalledVersion(home, targetVersion)) {
      return { version: targetVersion, dir: finalDir, source: 'cached', alreadyInstalled: true };
    }
    const tarball = locateTarball(from, targetVersion);
    const digest = verifyIntegrity(tarball, sha256);
    mkdirSync(tmpDir, { recursive: true });
    const untar = spawnSync(tarBinary(), ['-xzf', tarball, '-C', tmpDir], {
      encoding: 'utf8', windowsHide: true,
    });
    if (untar.error || untar.status !== 0) {
      throw Error('Failed to unpack release archive (damaged or invalid tarball): ' + (untar.error?.message || untar.stderr || untar.stdout || '').trim());
    }
    const unpacked = existsSync(join(tmpDir, 'package', 'VERSION')) ? join(tmpDir, 'package') : tmpDir;
    const versionFile = join(unpacked, 'VERSION');
    const binFile = join(unpacked, 'bin/cairvio.mjs');
    if (!existsSync(versionFile) || !existsSync(binFile)) {
      throw Error('Unpacked archive is missing VERSION or bin/cairvio.mjs');
    }
    const actualVer = readFileSync(versionFile, 'utf8').trim();
    if (actualVer !== targetVersion) {
      throw Error(`Archive contains Cairvio ${actualVer}, expected ${targetVersion}`);
    }
    const smoke = spawnSync(process.execPath, [binFile, '--version'], {
      encoding: 'utf8', windowsHide: true,
    });
    if (smoke.status !== 0 || smoke.stdout.trim() !== targetVersion) {
      throw Error('Smoke test failed for unpacked Cairvio ' + targetVersion + ': ' + (smoke.stderr || smoke.stdout).trim());
    }
    writeFileSync(join(unpacked, '.complete'), JSON.stringify({ version: targetVersion, sha256: digest }) + '\n');
    // Remove any leftover incomplete directory before atomic promotion.
    if (existsSync(finalDir)) rmSync(finalDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    renameWithRetry(unpacked, finalDir);
    return { version: targetVersion, dir: finalDir, source: 'cached', sha256: digest, alreadyInstalled: false };
  } finally {
    try { rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* best effort */ }
    release();
  }
}

export function runSetup(args, context) {
  let requestedVersion = null;
  let from = null;
  let sha256 = null;
  let quiet = false;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--quiet' || a === '-q') quiet = true;
    else if (a === '--json') json = true;
    else if (a === '--version') { requestedVersion = args[++i]; if (!requestedVersion) throw Error('--version needs X.Y.Z'); }
    else if (a === '--from') { from = args[++i]; if (!from) throw Error('--from needs a tarball or directory'); }
    else if (a === '--sha256') { sha256 = args[++i]; if (!sha256) throw Error('--sha256 needs a hex digest'); }
    else throw Error('Unsupported setup option: ' + a);
  }
  let targetVersion = requestedVersion;
  if (!targetVersion && context.mode === 'standalone' && context.projectRoot) {
    try { targetVersion = JSON.parse(readFileSync(join(context.projectRoot, 'cairvio.json'), 'utf8'))?.version; } catch { /* fall back */ }
  }
  targetVersion ??= bundledVersion;
  if (!isExactVersion(targetVersion)) {
    throw Error('setup: version must be an exact release number (X.Y.Z), got ' + JSON.stringify(targetVersion));
  }
  mkdirSync(context.home, { recursive: true });
  const marker = join(context.home, 'setup.json');
  const hadSetup = existsSync(marker);
  let result;
  if (targetVersion === bundledVersion && !from) {
    result = { version: bundledVersion, dir: context.runtimeRoot, source: 'bundled', alreadyInstalled: hadSetup };
  } else {
    result = installVersion({ home: context.home, targetVersion, from, sha256 });
  }
  if (!hadSetup) writeFileSync(marker, JSON.stringify({ version: result.version }) + '\n');
  if (json) return console.log(JSON.stringify(result, null, 2));
  const banner = setupWelcome({
    version: result.version,
    ok: true,
    tty: Boolean(process.stdout.isTTY),
    ci: Boolean(process.env.CI),
    columns: process.stdout.columns ?? 80,
    ascii: process.env.CAIRVIO_ASCII === '1',
    color: !process.env.NO_COLOR && process.stdout.hasColors?.(2 ** 24),
    json,
    quiet,
    hook: false,
    update: hadSetup || result.alreadyInstalled,
  });
  if (banner) console.log(banner);
  else if (!quiet) console.log(`Cairvio ${result.version} ready (${result.source}).`);
  if (!quiet && context.mode === 'standalone' && context.worktreeRoot) {
    let doc = null;
    try { doc = JSON.parse(readFileSync(join(context.projectRoot, 'cairvio.json'), 'utf8')); } catch { /* ignore */ }
    const guard = localBranchGuardState(context.worktreeRoot, doc);
    if (guard.state === 'off') console.log(`Branch protection: your ${guard.branch} branch isn't protected yet. Run "cairvio protect" to guard it on this computer and on GitHub.`);
  }
  return result;
}
