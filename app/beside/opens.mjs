/**
 * Does the Cairvio that was just built really open? Tests can all pass while the program stops at its start or its window stays
 * empty. So this starts the built program in practice, with a home of its own, and waits until its first page stands there.
 *
 *   npm run build && npm run opens          (on Linux without a screen: xvfb-run -a npm run opens)
 *
 * OPENS_FLAGS: what Electron gets along, such as --no-sandbox on a computer where its sandbox can't run.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A slow computer of GitHub needs a while for its first start. */
const MOST = 90_000;
const app = join(dirname(fileURLToPath(import.meta.url)), '..');

function no(why) { console.error(`Cairvio doesn’t open. ${why}`); process.exitCode = 1; }

/** What the program said about itself, without what Electron and the graphics card always say. */
const said = (text) => text.replace(/\x1b\[\d+m/g, '').trim().split('\n').filter((l) => l && !/^\[\d+:\d+\/|DevTools listening|dbus|libva|vaInitialize/i.test(l)).slice(-15).join('\n');

function opens() {
  const kept = mkdtempSync(join(tmpdir(), 'cairvio-practice-')), answer = join(kept, 'opened.json'), env = { ...process.env, CAIRVIO_PRACTICE: kept, CAIRVIO_OPENED: answer };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const flags = process.env.OPENS_FLAGS?.split(' ').filter(Boolean) ?? [];
  const child = spawn(createRequire(import.meta.url)('electron'), [...flags, '-r', join(app, 'beside', 'opened.cjs'), app, '--demo'], { cwd: app, env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let words = '', late = false;
  const began = Date.now();
  const limit = setTimeout(() => { late = true; child.kill('SIGKILL'); }, MOST);
  child.stderr.on('data', (d) => { words = (words + d).slice(-20_000); });
  child.on('error', (e) => { clearTimeout(limit); no(e.message); });
  child.on('exit', (code) => {
    clearTimeout(limit);
    const found = existsSync(answer) ? JSON.parse(readFileSync(answer, 'utf8')) : null;
    try { rmSync(kept, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows can hold it a moment longer; it is in the temporary folder */ }
    if (found?.ok) console.log(`Cairvio opens: its first page stood there after ${((Date.now() - began) / 1000).toFixed(1)} seconds, with “${found.shows}”.`);
    else no([found?.why ?? (late ? `Its first page wasn’t there after ${MOST / 1000} seconds.` : `It ended by itself with code ${code}.`), said(words)].filter(Boolean).join('\n'));
  });
}

if (existsSync(join(app, 'out', 'main', 'index.js')) && existsSync(join(app, 'out', 'renderer', 'index.html'))) opens();
else no('It isn’t built yet: run npm run build first.');
