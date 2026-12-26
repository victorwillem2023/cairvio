// Where a project's session worktrees live: by default next to the main folder (../<prefix>-<topic>), or in a configured
// directory ("worktreesDir" under "session" in config, or "managed" for ~/.cairvio/worktrees/<slug>). Existing sibling
// worktrees are always discovered and cleaned up seamlessly alongside managed ones.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

/** Resolves the configured worktree root directory for a session context, or null when using default sibling placement. */
export function worktreeRootOf(ctx) {
  const raw = String(ctx?.sessionCfg?.worktreesDir ?? '').trim();
  if (!raw) return null;
  if (raw.toLowerCase() === 'managed') {
    const home = process.env.CAIRVIO_HOME || join(homedir(), '.cairvio');
    const slug = `${basename(ctx.main)}-${createHash('sha1').update(resolve(ctx.main).toLowerCase()).digest('hex').slice(0, 8)}`;
    return join(home, 'worktrees', slug);
  }
  const expanded = raw
    .replace(/^~(?=$|[\\/])/, homedir())
    .split('{project}').join(basename(ctx.main))
    .split('{prefix}').join(ctx.PREFIX);
  return resolve(ctx.main, expanded);
}

/** Validates that a session topic is a single safe path segment (no traversal, slashes, leading dash, or control characters). */
export function isSafeTopic(topic) {
  if (typeof topic !== 'string' || !topic) return false;
  if (/^[-.]/.test(topic) || topic.includes('..')) return false;
  return !/[/\\\x00-\x1f\x7f\s]/.test(topic);
}

/** Where a new worktree for `topic` goes when git does not list one yet; preserves any existing sibling folder on disk. */
export function worktreeTargetOf(topic, ctx) {
  if (!isSafeTopic(topic)) throw new Error(`Invalid session topic "${topic}".`);
  const sibling = join(dirname(ctx.main), `${ctx.PREFIX}-${topic}`);
  const root = worktreeRootOf(ctx);
  if (!root || existsSync(sibling)) return sibling;
  return join(root, `${ctx.PREFIX}-${topic}`);
}

/** Directories to scan for leftover `<prefix>-*` folders: the main folder's parent plus any configured worktree root. */
export function searchRootsOf(ctx) {
  const siblingParent = dirname(ctx.main);
  const root = worktreeRootOf(ctx);
  if (!root || resolve(root).toLowerCase() === resolve(siblingParent).toLowerCase()) return [siblingParent];
  return [siblingParent, root];
}
