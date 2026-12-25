// The lasting ID of a session, kept in git's settings beside its branch.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const SESSION_ID_RE = /^[0-9a-f-]{8,64}$/i;
const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Git also ends with 1, its "there is none", when it can't open the settings of this repository. Then it only says so beside it. */
const held = (e) => e.status !== 1 || /unable to access '[^']*\.git[\\/]config'/.test(String(e.stderr ?? ''));

/**
 * What git keeps as the session ID of `topic`, '' when there is none. Windows can hold git's settings for a moment, or have them gone
 * while they are written: that is no "none". So it asks again, twice for a plain "none", and throws when git still can't tell.
 */
function keptId(mainDir, topic, read) {
  for (let left = 5, none = 0; ; left--) {
    try { return read(mainDir, 'config', '--get', `branch.${topic}.kitSessionId`); }
    catch (e) {
      if (!held(e)) { if (++none === 2) return ''; }
      else if (left <= 0) throw e;
      nap(none ? 50 : 100);
    }
  }
}

/** Returns the durable session ID stored on `branch.<topic>.kitSessionId`, or null if absent. */
export function sessionIdOf(mainDir, topic, read = git) {
  if (!topic) return null;
  let val = '';
  try { val = keptId(mainDir, topic, read); } catch { /* unreadable: nobody can say which session it is */ }
  return SESSION_ID_RE.test(val) ? val : null;
}

/** Returns the durable session ID for `topic`, creating and persisting one on the branch config if absent. One that can't be read is never replaced. */
export function ensureSessionId(mainDir, topic, read = git) {
  const existing = topic ? keptId(mainDir, topic, read) : '';
  if (SESSION_ID_RE.test(existing)) return existing;
  const id = randomUUID();
  git(mainDir, 'config', `branch.${topic}.kitSessionId`, id);
  return id;
}
