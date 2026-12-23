// Without Node.js on a Windows computer the program runs these commands itself. It has no console, so each git or npm it
// starts would open a terminal window for a moment, unless told not to.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

if (process.platform === 'win32' && process.versions.electron) {
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync']) {
    const start = cp[name];
    cp[name] = (...args) => {
      const at = args.findIndex((a, i) => i > 0 && a !== null && typeof a === 'object' && !Array.isArray(a));
      if (at > 0) args[at] = { windowsHide: true, ...args[at] };
      else args.splice(typeof args.at(-1) === 'function' ? -1 : args.length, 0, { windowsHide: true });
      return start(...args);
    };
  }
  syncBuiltinESMExports();
}
