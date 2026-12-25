// Whether an approval still stands, and how often a change is looked at. An approval belongs to the content of a change: a commit,
// other settings, or a main that moved on underneath it ask for no new look. Something that was added gets a look at only that.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

/** Looks at one plan: a whole one with two at repairs, and two more at what was added later. After those the owner decides. */
export const MOST_LOOKS = 5;
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const NAMELESS = { GIT_AUTHOR_NAME: 'cairvio', GIT_AUTHOR_EMAIL: 'cairvio@localhost', GIT_COMMITTER_NAME: 'cairvio', GIT_COMMITTER_EMAIL: 'cairvio@localhost' };
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, env: { ...process.env, ...NAMELESS }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** What a verdict keeps of the change it is about. `asked`: the approved choices the reviewer had to check. */
export const aboutOf = ({ key, tree, base, scope, security, reviewContractVersion = 0, decisionRefs = [], decisionResolutionDigest, decisionResolutions }) => ({
  key, tree, scope,
  ...(base ? { base } : {}),
  security: Boolean(security),
  asked: digest([reviewContractVersion, decisionRefs.map((r) => [r.cardNumber ?? null, r.decisionId ?? null, r.statement])]),
  ...(decisionResolutionDigest ? { decisionResolutionDigest } : {}),
  ...(decisionResolutions ? { decisionResolutions } : {}),
});

/** The files of that look as git itself puts them on today's base, without anyone's hand in it. Null when git can't tell. */
export function onBase(dir, look, base) {
  if (!look?.tree || !look.base || !base) return null;
  try {
    // git cleans up files that are in no commit after a while
    git(dir, 'cat-file', '-e', `${look.tree}^{tree}`);
    if (look.base === base) return look.tree;
    git(dir, 'merge-base', '--is-ancestor', look.base, base);
    const then = git(dir, 'commit-tree', look.tree, '-p', look.base, '-m', 'what was looked at');
    const r = spawnSync('git', ['merge-tree', '--write-tree', '--no-messages', then, base], { cwd: dir, encoding: 'utf8', windowsHide: true });
    // it ends with 1 on a clash: somebody settles that by hand, and nobody looked at how
    return r.status === 0 ? /^[0-9a-f]{40,64}/.exec(r.stdout)?.[0] ?? null : null;
  } catch { return null; }
}

/** What differs from that look: the files, or null when git can't tell. The pages a finish writes again are no change of anybody. */
export function addedSince(dir, look, { base, tree, pages = [] }) {
  const was = onBase(dir, look, base);
  if (!was) return null;
  return git(dir, '-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', was, tree).split('\n').filter((f) => f && !pages.includes(f));
}

/** Whether that look was about the same plan, the same approved choices and the same kind of review. One from before 6.9 doesn't say which choices. */
export function sameTask(ctx, look) {
  const now = aboutOf(ctx);
  return Boolean(look?.scope) && look.scope === now.scope && (look.asked === undefined || look.asked === now.asked) && !(now.security && !look.security);
}

/** Whether what that look approved is what stands here now, for the same plan and the same choices. */
export function stands(dir, ctx, look) {
  if (!look?.base || !look.asked || look.findings.some((f) => f.action !== 'advice')) return false;
  if (!sameTask(ctx, look)) return false;
  return addedSince(dir, look, ctx)?.length === 0;
}

export const looksAt = (history, scope) => history.filter((h) => h.scope === scope).length;

/** The look before this one, for the reviewer: its files stand on today's base, so what main brought in isn't read as new work. */
export function lookBefore(dir, ctx, look) {
  if (!look?.base) return look;
  const { tree: _older, ...rest } = look, tree = onBase(dir, look, ctx.base);
  return tree ? { ...rest, tree } : rest;
}

/** When the looks are used up while something changed after the last one: what nobody looked at, as a finding for the owner. */
export function unlooked(dir, ctx, history) {
  const last = history.at(-1);
  if (!last || last.key === ctx.key || looksAt(history, ctx.scope) < MOST_LOOKS) return null;
  const files = addedSince(dir, last, ctx), some = files?.slice(0, 5).join(', ');
  return { kind: 'other', action: 'owner', location: files?.[0] ?? 'session',
    evidence: `This work was looked at ${MOST_LOOKS} times, which is the most. ${files?.length ? `Changed after the last look, and not reviewed: ${some}${files.length > 5 ? ` and ${files.length - 5} more` : ''}` : 'It changed after the last look'}. The owner decides whether it gets another look.` };
}
