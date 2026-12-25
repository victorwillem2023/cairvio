// The app's own build (npm run build), for the checks that weigh, time or open what it makes (perfbudget.mjs, speed.mjs, starts.mjs).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { standalone } from './standalone.mjs';

const last = (text) => text.trim().split('\n').slice(-20).join('\n');
/** The line that builds the app, or null: the one cairvio.json names, else the build script. */
const buildLine = () => {
  if (standalone?.config.commands?.build) return standalone.config.commands.build;
  const pkg = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
  return pkg.scripts?.build ? 'npm run build --silent' : null;
};
/** The same as buildApp, while this program goes on with something else (starts.mjs has the dev server open beside it). */
export function buildBeside() {
  const line = buildLine();
  if (!line) return Promise.resolve({ ok: false, none: true, tail: '' });
  return new Promise((done) => {
    let said = '';
    // the project's own line, from its settings
    // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
    const b = spawn(line, { shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const out of [b.stdout, b.stderr]) out.setEncoding('utf8').on('data', (t) => { said = (said + t).slice(-64_000); });
    b.on('error', (e) => done({ ok: false, none: false, tail: e.message }));
    b.on('close', (code) => done({ ok: code === 0, none: false, tail: last(said) }));
  });
}

/** Runs the build: { ok, none } (none: there is no build script, so nothing to check), with its last lines when it failed. */
export function buildApp() {
  const line = buildLine();
  if (!line) return { ok: false, none: true, tail: '' };
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
  const b = spawnSync(line, { encoding: 'utf8', maxBuffer: 64 << 20, shell: true });
  return { ok: b.status === 0, none: false, tail: last(String(b.stdout + b.stderr)) };
}
