// What a reviewer gets to see of a change, and what it was not allowed to look up itself (reviewer.mjs).
import { spawnSync } from 'node:child_process';

/** Whether the whole change, without what `excludes` leaves out, is a few pages at most. */
export function isSmall(dir, { base, tree }, excludes) {
  const r = spawnSync('git', ['diff', '--no-ext-diff', '--no-textconv', base, tree, '--', '.', ...excludes], { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 160000 });
  return r.status === 0 && r.stdout.length <= 12_000;
}

/** Says what Claude Code refused the reviewer, so an odd question from it can be understood. */
export function sayRefused({ permission_denials: all }) {
  const refused = (Array.isArray(all) ? all : []).map((d) => String(d?.tool_input?.command ?? d?.tool_name ?? '').slice(0, 200)).filter(Boolean);
  if (refused.length) console.error(`The reviewer was not allowed to run: ${refused.join(' | ')}`);
}
