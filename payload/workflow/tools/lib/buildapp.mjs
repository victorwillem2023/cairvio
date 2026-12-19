// The app's own build (npm run build), for the checks that weigh, time or open what it makes (perfbudget.mjs, speed.mjs, starts.mjs).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { standalone } from './standalone.mjs';

/** Runs the build: { ok, none } (none: there is no build script, so nothing to check), with its last lines when it failed. */
export function buildApp() {
  // standalone: the build command cairvio.json names, run like its test command (the project's own line, in a shell)
  const own = standalone?.config.commands?.build;
  if (own) {
    // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
    const b = spawnSync(own, { encoding: 'utf8', maxBuffer: 64 << 20, shell: true });
    return { ok: b.status === 0, none: false, tail: String(b.stdout + b.stderr).trim().split('\n').slice(-20).join('\n') };
  }
  const pkg = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
  if (!pkg.scripts?.build) return { ok: false, none: true, tail: '' };
  // a shell only on Windows, where npm is a .cmd file: there one fixed line (arguments beside a shell are deprecated), never outside input
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
  const opts = { encoding: 'utf8', maxBuffer: 64 << 20 };
  const b = process.platform === 'win32' ? spawnSync('npm run build --silent', { ...opts, shell: true }) : spawnSync('npm', ['run', 'build', '--silent'], opts);
  return { ok: b.status === 0, none: false, tail: String(b.stdout + b.stderr).trim().split('\n').slice(-20).join('\n') };
}
