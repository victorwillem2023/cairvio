// Merge requests on GitLab, on gitlab.com or a studio's own, through GitLab's command line `glab`, which keeps the sign-in. The names
// it gives are those of lib/pulls.mjs. WORKFLOW_GLAB (tests): a node script that stands in for glab.
import { spawnSync } from 'node:child_process';
import { MAIN } from './branch.mjs';

const BUCKETS = { success: 'pass', failed: 'fail', canceled: 'cancel', canceling: 'cancel', skipped: 'skipping' };

/** { host, repo } of a git address on GitLab, or null. `own`: the host of a GitLab whose name doesn't say it is one (git config cairvio.gitlab). */
export function gitlabAt(url, own = '') {
  const u = String(url ?? '').trim();
  const [, at, path] = /^(?:https?|ssh|git):\/\/(?:[^/\s]+@)?([^@/\s]+)\/(.+)$/i.exec(u) ?? /^(?:[^@/\s]+@)?([^@:/\\\s]{2,}):(?!\/\/)(.+)$/.exec(u) ?? [];
  if (!at) return null;
  // glab knows a place by its name alone, and keeps a port of its own beside the sign-in (api_host)
  const host = at.toLowerCase().replace(/:\d+$/, '').replace(/^(?:altssh|ssh)\.(?=gitlab\.)/, '');
  if (!/(?:^|[.-])gitlab\./.test(host) && host !== own.trim().toLowerCase()) return null;
  return { host, repo: path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '') };
}

export function glabRun(args, input) {
  const custom = process.env.WORKFLOW_GLAB;
  return spawnSync(custom ? process.execPath : 'glab', custom ? [custom, ...args] : args, { input, encoding: 'utf8', shell: false, windowsHide: true, maxBuffer: 64 << 20, timeout: 60_000 });
}

/** What GitLab said, in one plain line. */
function why(r, host) {
  if (r.error?.code === 'ENOENT') return `glab, GitLab's command line, isn't on this computer: https://gitlab.com/gitlab-org/cli. Install it, then: glab auth login --hostname ${host}`;
  const said = `${r.stderr ?? ''}\n${r.stdout ?? ''}`;
  if (/\b401\b|unauthorized|not authenticated|no token/i.test(said)) return `glab isn't signed in to ${host}: glab auth login --hostname ${host}`;
  try { const m = JSON.parse(r.stdout).message; if (m) return [m].flat().join(' ').slice(0, 300); } catch { /* it said no JSON */ }
  return said.trim().split('\n').map((l) => l.trim()).find((l) => l && l !== 'ERROR')?.slice(0, 300) || r.error?.message || 'no answer';
}

/** Who approved the commit it is at now, never its own maker. An approval from before the newest push counts for what was there then. */
export function approvalsIn(mr, said, versions) {
  const now = versions.find((v) => v.head_commit_sha === mr.sha);
  return (said.approved_by ?? []).filter((a) => a.user?.username && a.user.username !== mr.author?.username).map((a) => ({
    state: 'APPROVED', author: { login: a.user.username }, authorAssociation: 'MEMBER',
    commit: { oid: now && Date.parse(a.approved_at) >= Date.parse(now.created_at) ? mr.sha : 'an earlier one' },
  }));
}
/** What GitLab itself decided about it, in GitHub's words. */
export const decisionIn = (mr) => ({ requested_changes: 'CHANGES_REQUESTED', not_approved: 'REVIEW_REQUIRED' }[mr.detailed_merge_status] ?? '');
const CI_WAITING = new Set(['ci_still_running', 'ci_must_pass', 'checking', 'unchecked', 'preparing']);
/** The pipeline of its newest commit, or null. One can also run on the work as it will be on main, and that is another commit. */
export function pipelineIn(mr, versions = []) {
  const run = mr.head_pipeline;
  if (!run) return null;
  if (run.sha === mr.sha) return run;
  if (!String(run.ref).endsWith(`/${mr.iid}/merge`)) return null;
  if ((run.status === 'success' && CI_WAITING.has(mr.detailed_merge_status)) || (run.status in BUCKETS && CI_WAITING.has(mr.detailed_merge_status) && mr.detailed_merge_status !== 'ci_must_pass')) return null;
  const now = versions.find((v) => v.head_commit_sha === mr.sha);
  if (run.created_at && now?.created_at && Date.parse(run.created_at) < Date.parse(now.created_at)) return null;
  return run;
}

export function gitlab(url, own) {
  const at = gitlabAt(url, own);
  if (!at) return null;
  const project = `projects/${encodeURIComponent(at.repo)}`;
  const ask = (method, path, body) => {
    const r = glabRun(['api', '--hostname', at.host, '-X', method, `${project}/${path}`, ...(body ? ['-H', 'Content-Type: application/json', '--input', '-'] : [])], body && JSON.stringify(body));
    if (r.error || r.status !== 0) throw new Error(`GitLab: ${why(r, at.host)}`);
    try { return JSON.parse(r.stdout); } catch { throw new Error('GitLab gave an answer that cannot be read.'); }
  };
  const numberOf = (ref) => Number(/\/-\/merge_requests\/(\d+)$/.exec(ref)?.[1] ?? NaN);
  /** The open one of a branch, never one from somebody else's copy of the project with the same branch name. */
  const openIn = (branch) => ask('GET', `merge_requests?state=opened&source_branch=${encodeURIComponent(branch)}`).find((m) => m.source_project_id === m.target_project_id);
  const one = (n) => ask('GET', `merge_requests/${n}`);


  return {
    name: 'GitLab',
    asks: 'merge request',
    headRef: (n) => `refs/merge-requests/${n}/head`,
    openOf: (branch) => openIn(branch)?.web_url ?? '',
    titleOf: (ref) => { try { return one(numberOf(ref)).title; } catch { return null; } },
    rename: (ref, title) => { try { ask('PUT', `merge_requests/${numberOf(ref)}`, { title }); return true; } catch { return false; } },
    create: ({ branch, title, body }) => ask('POST', 'merge_requests', { source_branch: branch, target_branch: MAIN, title, description: body }).web_url,
    view(ref) {
      const n = numberOf(ref), found = Number.isNaN(n) ? openIn(ref) : { iid: n };
      if (!found) throw new Error(`GitLab has no open merge request of "${ref}".`);
      const mr = one(found.iid), landed = mr.state === 'merged';
      return {
        url: mr.web_url, number: mr.iid, state: { opened: 'OPEN', merged: 'MERGED', closed: 'CLOSED' }[mr.state] ?? 'LOCKED', isDraft: mr.draft === true,
        headRefOid: mr.sha, headRefName: mr.source_branch, baseRefName: mr.target_branch, isCrossRepository: mr.source_project_id !== mr.target_project_id,
        reviewDecision: landed ? '' : decisionIn(mr),
        reviews: landed ? [] : approvalsIn(mr, ask('GET', `merge_requests/${mr.iid}/approvals`), ask('GET', `merge_requests/${mr.iid}/versions`)),
        // which of them there is depends on how the project joins work
        mergeCommit: landed ? { oid: mr.merge_commit_sha ?? mr.squash_commit_sha ?? mr.sha } : null,
      };
    },
    watched: (git, commit) => ({ any: Boolean(git('ls-tree', '--name-only', commit, '.gitlab-ci.yml')), gate: false }),
    checks({ number }, any) {
      const mr = one(number);
      const merged = mr.head_pipeline && mr.head_pipeline.sha !== mr.sha && String(mr.head_pipeline.ref).endsWith(`/${mr.iid}/merge`);
      const run = pipelineIn(mr, merged ? ask('GET', `merge_requests/${mr.iid}/versions`) : []);
      if (!run) return any || mr.head_pipeline || mr.detailed_merge_status === 'ci_still_running' || mr.detailed_merge_status === 'ci_must_pass' ? { why: 'GitLab has not checked this commit yet. Try again when its pipeline is done.' } : { none: true };
      return { results: [{ name: 'the pipeline', bucket: BUCKETS[run.status] ?? 'pending' }] };
    },
    /** Whether main is protected there. GitLab does that itself for a new project, and only its owners change it. */
    mainGuard() {
      const web = `https://${at.host}/${at.repo}/-/settings/repository`;
      try {
        const rule = ask('GET', `protected_branches/${encodeURIComponent(MAIN)}`);
        return rule.allow_force_push ? `GitLab: ${MAIN} is protected, but it can be rewritten. Switch off "Allowed to force push" under Protected branches: ${web}` : `GitLab: ${MAIN} is protected already`;
      } catch (e) { return /404|not found/i.test(e.message) ? `GitLab: ${MAIN} is not protected. Add it under Protected branches: ${web}` : `GitLab: not known. ${e.message.replace(/^GitLab: /, '')}`; }
    },
    merge: ({ number }, head) => { ask('PUT', `merge_requests/${number}/merge`, { sha: head, squash: true, should_remove_source_branch: false }); },
  };
}
