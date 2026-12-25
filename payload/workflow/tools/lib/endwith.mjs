// The app a check opened ends with that check, also when the check was stopped or killed and could not clean up (startapp.mjs).
// A small program beside it, not under it, looks every second whether the check still runs. When it is gone, the app, what the app
// started and the browsers of the check are ended. When the app ended by itself there is nothing left to watch.
//   node endwith.mjs <the check's pid> <the app's pid> <when the app started>
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { alive, stillUnder, treeOf } from './turntree.mjs';

const file = fileURLToPath(import.meta.url), windows = process.platform === 'win32';
/** Answers how to call it off, for a check that ended the app itself. */
export function endWith(app, owner = process.pid) {
  try {
    const w = spawn(process.execPath, [file, String(owner), String(app), String(Date.now())], { detached: true, stdio: 'ignore', windowsHide: true, cwd: tmpdir() }); // not in the project's folder: Windows can't remove one that a program stands in
    w.on('error', () => {});
    w.unref();
    return () => { try { w.kill('SIGKILL'); } catch { /* gone */ } };
  } catch { return () => {}; /* the check ends the app itself when it can */ }
}

function watch(owner, app, started) {
  let under = [];
  const look = setInterval(() => {
    if (alive(owner)) {
      if (!alive(app)) { clearInterval(look); return; }
      // once the check is gone, nobody can tell anymore which programs were its own
      if (!windows) under = treeOf([owner]).filter((pid) => pid !== owner && pid !== process.pid);
      return;
    }
    clearInterval(look);
    if (!windows) { for (const pid of [-app, ...under]) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } return; }
    // Windows keeps the number of a parent that is gone, so what is left is found by it, with the moment it started: a number that was
    // given to another program meanwhile is not ours. First what the app started, then the app
    for (const who of [{ child: app }, {}]) for (const { pid } of stillUnder({ pid: owner, started, ...who }) ?? []) {
      if (pid !== process.pid) try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10_000 }); } catch { /* gone */ }
    }
  }, 1000);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) watch(...process.argv.slice(2, 5).map(Number));
