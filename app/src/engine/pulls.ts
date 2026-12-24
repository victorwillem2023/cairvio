import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pull, PullRemark } from '../shared/pull-types';
import type { SessionInfo } from '../shared/types';
import { needsApproval, reviewsOf, watchesPulls, type PullReview } from '../../../payload/workflow/tools/lib/protect.mjs';

/** What a session knows and asks about pull requests. */
export interface PullTools {
  /** How finished work gets on main in this project. */
  way: (project: string) => { through: boolean; approval: boolean };
  read: (project: string, url: string) => Promise<Pull>;
}

const BAD = new Set(['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE']);
/** Only people who work on the project: in a public one anyone can write a review. */
const OURS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
/** GitHub needs a moment before it knows which checks to run. */
const SETTLES = 3 * 60_000;
const MOST = 20, LONG = 2000;

interface Check { name?: string; context?: string; workflowName?: string; status?: string; conclusion?: string; state?: string; startedAt?: string; detailsUrl?: string; targetUrl?: string }
/** The answer of `gh pr view`, as far as it is used. */
export interface Seen { url: string; number: number; title: string; state: string; isDraft?: boolean; reviewDecision?: string; mergeStateStatus?: string; mergeable?: string; updatedAt?: string; headRefOid?: string; reviews?: PullReview[]; statusCheckRollup?: Check[] }
export const FIELDS = 'url,number,title,state,isDraft,reviewDecision,mergeStateStatus,mergeable,updatedAt,headRefOid,reviews,statusCheckRollup';

/** One check can have run more than once: the last run counts. */
function checksIn(all: Check[]) {
  const last = new Map<string, Check>();
  for (const c of all) {
    const key = `${c.workflowName ?? ''} ${c.name ?? c.context ?? ''}`, was = last.get(key);
    if (!was || (c.startedAt ?? '') >= (was.startedAt ?? '')) last.set(key, c);
  }
  const now = [...last.values()], end = (c: Check) => (c.conclusion || c.state || '').toUpperCase();
  const busy = (c: Check) => (c.status ? c.status !== 'COMPLETED' : ['PENDING', 'EXPECTED', ''].includes(end(c)));
  const failed = now.filter((c) => !busy(c) && BAD.has(end(c)));
  return { of: now.length, done: now.filter((c) => !busy(c)).length, failed: failed.map((c) => c.name ?? c.context ?? 'a check'), links: failed.map((c) => c.detailsUrl ?? c.targetUrl ?? ''), skipped: now.length > 0 && !failed.length && !now.some((c) => busy(c) || end(c) === 'SUCCESS') };
}

/** What GitHub says, as one state. `approval`: someone else looks first; `checked`: the project has checks for GitHub to run. */
export function pullFrom(s: Seen, { approval, checked, now = Date.now() }: { approval: boolean; checked: boolean; now?: number }): Pull {
  const c = checksIn(s.statusCheckRollup ?? []), { asks, approved, asked, ok } = reviewsOf(s);
  const fresh = now - Date.parse(s.updatedAt ?? '') < SETTLES;
  const state = ((): Pull['state'] => {
    if (s.state === 'MERGED') return 'merged';
    if (s.state !== 'OPEN') return 'closed';
    if (asked) return 'asks';
    if (c.failed.length) return 'failed';
    if (s.mergeable === 'CONFLICTING' || s.mergeStateStatus === 'DIRTY' || s.mergeStateStatus === 'BEHIND') return 'behind';
    if (c.done < c.of || (!c.of && checked && fresh)) return 'busy';
    if (s.isDraft) return 'draft';
    if (s.reviewDecision === 'REVIEW_REQUIRED' || (approval && !ok)) return 'waits';
    if (s.mergeable === 'UNKNOWN' || s.mergeStateStatus === 'UNKNOWN') return 'busy';
    // the merge asks for them, so without them it would only be refused
    return s.mergeStateStatus === 'BLOCKED' || (c.of ? c.skipped : checked) ? 'held' : 'ready';
  })();
  const remarks = asks.map((name) => s.reviews!.findLast((r) => r.author?.login === name && r.state === 'CHANGES_REQUESTED')).filter((r) => r !== undefined).filter((r) => r.body?.trim()).map((r): PullRemark => ({ by: r.author?.login ?? 'Someone', text: r.body!.trim().slice(0, LONG) }));
  return { url: s.url, number: s.number, title: s.title, state, read: now,
    ...(c.of ? { checks: { of: c.of, done: c.done, ...(c.skipped ? { skipped: true } : {}), ...(c.failed.length ? { failed: c.failed, links: c.links } : {}) } } : checked ? { unchecked: true } : {}),
    ...(state === 'asks' ? { asks: asks.length ? asks : ['Someone'] } : {}), ...(approved.length ? { approved } : {}), ...(remarks.length ? { remarks } : {}) };
}

interface Inline { user?: { login?: string } | null; author_association?: string; body?: string; path?: string; line?: number | null; position?: number | null }
/** Comments beside a line. Those on code that changed since have no place anymore. */
export const besideLines = (all: Inline[]): PullRemark[] => all.filter((r) => OURS.has(r.author_association ?? '') && r.body?.trim() && r.position !== null)
  .map((r) => ({ by: r.user?.login ?? 'Someone', text: r.body!.trim().slice(0, LONG), ...(r.path ? { where: `${r.path}${r.line ? `:${r.line}` : ''}` } : {}) }));

export type Gh = (project: string, args: string[]) => Promise<string>;
export const gh: Gh = (project, args) => new Promise((done, fail) => {
  execFile('gh', args, { cwd: project, windowsHide: true, timeout: 30_000, maxBuffer: 16e6 }, (error, out, err) => (error ? fail(Error(`${error.message}\n${err}`)) : done(out)));
});

const ADDRESS = /^https:\/\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/;
/** Whether the project has checks for GitHub to run. */
const hasChecks = (project: string) => { try { const at = join(project, '.github/workflows'); return existsSync(at) && readdirSync(at).some((f) => /\.ya?ml$/.test(f) && watchesPulls(readFileSync(join(at, f), 'utf8'))); } catch { return false; } };

export async function readPull(ask: Gh, project: string, url: string, approval: boolean): Promise<Pull> {
  const at = ADDRESS.exec(url);
  if (!at) throw Error('This is no pull request on GitHub.');
  const pull = pullFrom(JSON.parse(await ask(project, ['pr', 'view', url, '--json', FIELDS])) as Seen, { approval, checked: hasChecks(project) });
  if (pull.state !== 'asks') return pull;
  // what stands beside the code is worth a second question, and the rest is true without it
  const beside = await ask(project, ['api', '--hostname', at[1]!, `repos/${at[2]}/${at[3]}/pulls/${at[4]}/comments?per_page=100&sort=created&direction=desc`]).then((out) => besideLines(JSON.parse(out) as Inline[]), () => []);
  const remarks = [...(pull.remarks ?? []), ...beside].slice(0, MOST);
  return { ...pull, ...(remarks.length ? { remarks } : {}) };
}

export function whyLost(error: string): string {
  if (/ENOENT/.test(error)) return 'The GitHub program (gh) is not installed.';
  if (/auth login|not logged|HTTP 401/i.test(error)) return 'GitHub doesn’t know you here. Run “gh auth login” once in a terminal.';
  if (/HTTP 404|Could not resolve to a/i.test(error)) return 'GitHub doesn’t show it to you, or it is gone.';
  return 'GitHub can’t be reached right now.';
}

/** How finished work gets on main here, from the project's own settings. */
export function wayOf(project: string): { through: boolean; approval: boolean } {
  try {
    const doc = JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { session?: { flow?: unknown; approval?: unknown }; project?: { audience?: unknown } }, through = doc.session?.flow === 'pr';
    return { through, approval: through && needsApproval(doc) };
  } catch { return { through: false, approval: false }; }
}
/** A session asks this with each letter it writes, so the answer is kept for a moment. */
export function wayTools(ask: Gh = gh): PullTools {
  const kept = new Map<string, { at: number; way: ReturnType<typeof wayOf> }>();
  const way = (project: string) => {
    const was = kept.get(project);
    if (was && Date.now() - was.at < 2000) return was.way;
    const now = { at: Date.now(), way: wayOf(project) };
    kept.set(project, now);
    return now.way;
  };
  return { way, read: (project, url) => readPull(ask, project, url, way(project).approval) };
}

/** GitHub takes work on main only through a pull request there. Unknown counts as no. */
export async function asksForPulls(ask: Gh, project: string): Promise<boolean> {
  try {
    const { nameWithOwner: repo, defaultBranchRef } = JSON.parse(await ask(project, ['repo', 'view', '--json', 'nameWithOwner,defaultBranchRef'])) as { nameWithOwner: string; defaultBranchRef: { name: string } };
    const rules = JSON.parse(await ask(project, ['api', `repos/${repo}/rules/branches/${encodeURIComponent(defaultBranchRef.name)}`])) as { type?: string }[];
    return rules.some((r) => r.type === 'pull_request');
  } catch { return false; }
}

/** Still worth asking about: it can change on GitHub, or it is on main there and not here yet. */
export const goesOn = (s: SessionInfo) => Boolean(s.pull && !s.closed && s.landed !== 'main' && s.pull.state !== 'merged' && s.pull.state !== 'closed');
