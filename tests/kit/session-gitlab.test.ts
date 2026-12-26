// The pull-request flow on GitLab: a merge request, through glab. The place is a stand-in (fake-gitlab.cjs) that joins work in the
// throwaway origin the way GitLab does: a squashed commit and one that merges it, or only the first.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { commitIn, git, makeRepo, originHas, roots, run, type Repo } from './session-repo';
import { gitlabAt, pipelineIn } from '../../payload/workflow/tools/lib/pulls-gitlab.mjs';
import { deniedShell, needsWord } from '../../payload/workflow/scripts/stop-shell.mjs';

function labRepo(session = {}, files: Record<string, string> = {}) {
  const r = makeRepo(), state = join(r.root, 'gitlab.json');
  const cfg = JSON.parse(readFileSync(join(r.main, 'workflow/config.json'), 'utf8'));
  cfg.session = { ...cfg.session, flow: 'pr', ...session };
  writeFileSync(join(r.main, 'workflow/config.json'), JSON.stringify(cfg));
  for (const [f, text] of Object.entries(files)) writeFileSync(join(r.main, f), text);
  git(r.main, 'add', '-A', ...['workflow/config.json', ...Object.keys(files)]); git(r.main, 'commit', '-m', 'merge requests'); git(r.main, 'push', 'origin', 'main');
  // git goes to the folder, and the project says GitLab
  git(r.main, 'remote', 'set-url', 'origin', 'git@gitlab.com:studio/games/hopper.git');
  git(r.main, 'config', `url.${r.origin}.insteadOf`, 'git@gitlab.com:studio/games/hopper.git');
  r.env = { ...r.env, ORIGIN: r.origin, GITLAB_STATE: state, WORKFLOW_GLAB: resolve('tests/kit/fake-gitlab.cjs'), GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const now = () => JSON.parse(readFileSync(state, 'utf8')), set = (o: object) => writeFileSync(state, JSON.stringify({ ...now(), ...o }));
  return { r, now, set };
}
const finished = (r: Repo) => { run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); const d = run(r, '--finish', 'tiles'); assert.ok(d.ok, d.out); return d.out; };

describe('merge requests on GitLab', () => {
  after(() => { for (const d of roots) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

  it('--finish opens one with the text of the work, and --merge joins it and cleans up', () => {
    const { r, now } = labRepo();
    const said = finished(r);
    assert.match(said, /^Merge request: https:\/\/gitlab\.com\/studio\/games\/hopper\/-\/merge_requests\/7$/m);
    assert.match(said, /GitLab runs the checks on it/);
    assert.equal(now().mr.title, 'Map: tiles');
    assert.equal(now().mr.target_branch, 'main');
    assert.ok(!originHas(r, 'b.txt'));
    const again = run(r, '--finish', 'tiles');
    assert.ok(again.ok, again.out);
    assert.equal(now().calls.filter((c: { method: string }) => c.method === 'POST').length, 1, 'the open one is used again');
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
    assert.ok(originHas(r, 'b.txt'));
    assert.match(git(r.main, 'log', '--format=%s', 'main'), /merged/);
    assert.equal(git(r.main, 'branch', '--list', 'tiles'), '');
  });

  it('one that GitLab joins without a commit of its own lands too', () => {
    const { r, set } = labRepo();
    finished(r); set({ fast: true });
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
  });

  it('the pipeline has to pass, and only where the project has one', () => {
    const { r, set } = labRepo({}, { '.gitlab-ci.yml': 'gate:\n  script: npm test\n' });
    finished(r);
    const no = (words: RegExp) => { const m = run(r, '--merge', 'tiles'); assert.equal(m.ok, false, m.out); assert.match(m.out, words); };
    no(/has not checked this commit yet/);
    set({ pipeline: 'running' }); no(/Waiting for successful merge request checks/);
    set({ pipeline: 'failed' }); no(/A check on GitLab failed.*the pipeline/);
    set({ pipeline: 'canceled' }); no(/stopped on GitLab/);
    set({ pipeline: 'success', pipelineSha: 'older' }); no(/has not checked this commit yet/);
    set({ pipelineSha: undefined, refuse: true }); no(/405 Method Not Allowed/);
    set({ refuse: false });
    assert.ok(run(r, '--merge', 'tiles').ok);
  });

  it('a team waits for somebody else, who saw this version', () => {
    const { r, set } = labRepo({ approval: true });
    finished(r);
    const by = (username: string, at: string) => set({ approved: [{ user: { username }, approved_at: at }] });
    const no = (words: RegExp) => { const m = run(r, '--merge', 'tiles'); assert.equal(m.ok, false, m.out); assert.match(m.out, words); };
    no(/Waiting for review approval/);
    by('maker', '2026-12-26T11:00:00Z'); no(/Waiting for review approval/);
    by('anna', '2026-12-26T09:00:00Z'); no(/Waiting for review approval/);
    by('anna', '2026-12-26T11:00:00Z'); set({ status: 'requested_changes' }); no(/Waiting for review approval/);
    set({ status: 'mergeable' });
    assert.ok(run(r, '--merge', 'tiles').ok);
  });

  it('knows a GitLab by its address', () => {
    const of = (u: string, own?: string) => { const a = gitlabAt(u, own); return a && `${a.host} ${a.repo}`; };
    assert.equal(of('https://gitlab.com/a/b.git'), 'gitlab.com a/b');
    assert.equal(of('git@gitlab.studio.be:a/b/c.git'), 'gitlab.studio.be a/b/c');
    assert.equal(of('ssh://git@gitlab.studio.be:2222/a/b.git'), 'gitlab.studio.be a/b');
    assert.equal(of('https://me:x@gitlab.studio.be:8443/a/b'), 'gitlab.studio.be a/b');
    assert.equal(of('ssh://git@altssh.gitlab.com:443/a/b.git'), 'gitlab.com a/b');
    assert.equal(of('https://code.studio.be/a/b.git', 'code.studio.be'), 'code.studio.be a/b');
    for (const u of ['https://github.com/gitlab/b.git', 'git@github.com:a/gitlab.com.git', 'C:\\gitlab.com\\x', '/srv/gitlab.com/x', '']) assert.equal(of(u), null, u);
  });

  it('merging and opening wait for the owner, and no agent approves', () => {
    for (const c of [
      'glab mr merge 7', 'glab mr accept 7 --yes', 'glab api -X PUT projects/a%2Fb/merge_requests/7/merge',
      'glab api -X PUT projects/a%2Fb/merge_requests/7/merge?sha=abc', 'GLAB.EXE mr merge 7',
      'glab api -X PUT projects/1/merge_requests/7/merge>/dev/null',
      'glab api -X PUT projects/1/merge_requests/7/merge\\?sha=1',
      'glab api -X PUT projects/1/merge_requests/7/merge$Q',
      'glab api -X PUT projects/1/merge_requests/7/merge%20',
      'glab api -X PUT projects/1/merge_requests/7/mer""ge',
      'glab api -X PUT projects/1/merge_requests/7//merge',
      'glab api -X PUT projects/1/merge_requests/7%2Fmerge',
      'glab api -X PUT https://gitlab.com/api/v4/projects/1/merge_requests/7/MERGE',
    ]) assert.equal(needsWord(c), 'merge', c);
    for (const c of [
      'glab mr create --fill', 'glab mr update 7 --ready', 'glab api projects/1/merge_requests -f title=x',
      'glab api -X POST "projects/123/merge_requests?source_branch=feat&target_branch=main&title=hi"',
      'glab api -X POST projects/123/merge_requests/ -f title=hi',
      'glab api -X POST projects/123/merge_requests>x -f title=hi',
      'glab api -X POST projects/123/merge_requests\\?a=1 -f title=hi',
      'glab api -X POST projects/123/merge_requests$Q -f title=hi',
      'glab api -X POST projects/123/merge_requests%20 -f title=hi',
      'glab api -X POST projects/123/merge_""requests -f title=hi',
      'glab api -X POST projects/123/merge_requests] -f title=hi',
      'glab api -X POST projects/123/merge_requests#x -f title=hi',
      'glab api -X POST projects/123/merge_requests;echo -f title=hi',
      'glab api -X POST projects/123/merge_requests& -f title=hi',
      'glab api -X POST projects/123/merge_requests|cat -f title=hi',
      'glab api -X POST projects/123//merge_requests// -f title=hi',
      'glab api -X POST projects/123/MERGE_REQUESTS -f title=hi',
      'glab api -X POST projects/123%2Fmerge_requests -f title=hi',
      'glab api -X POST https://gitlab.com/api/v4/projects/123/merge_requests -f title=hi',
      'glab api -X POST "projects/123/repository/branches?branch=feat&ref=main"',
      'glab api -X POST projects/123/repository/branches>o -f branch=feat',
      'glab api -X POST projects/123/repository/branches$Q -f branch=feat',
      'glab api -X POST projects/1/repository/commits --input x',
      'glab api -X POST projects/1/repository/commits>o --input x',
      'glab api -X POST "$URL" -f title=hi',
      'glab api -X POST $EP -f title=hi',
    ]) assert.equal(needsWord(c), 'push', c);
    for (const c of [
      'glab mr view 7', 'glab mr list', 'glab api projects/1/merge_requests/7',
      'glab api projects/1/merge_requests?state=opened',
      'glab api -X POST projects/1/merge_requests/7/notes -f body=hi',
      'glab api -X POST "projects/$ID/merge_requests/$MR/notes" -f body=hi',
      'echo "about glab mr things"',
    ]) assert.equal(needsWord(c), null, c);
    for (const c of [
      'glab mr approve 7', 'glab -R a/b mr approve', 'glab api -X POST projects/1/merge_requests/7/approve',
      'glab api -X POST projects/123/merge_requests/7/approve?sha=deadbeef',
      'glab api -X POST "projects/studio%2Fgame/merge_requests/7/approve?sha=deadbeef"',
      'glab api -X POST projects/123/merge_requests/7/approve/',
      'glab api -X POST projects/123/merge_requests/7/approve>/dev/null',
      'glab api -X POST projects/123/merge_requests/7/approve\\?sha=1',
      'glab api -X POST projects/123/merge_requests/7/approve%20',
      'glab api -X POST projects/123/merge_requests/7/approve$Q',
      'glab api -X POST projects/123/merge_requests/7/approve${Q}',
      'glab api -X POST projects/123/merge_requests/7/app""rove',
      "glab api -X POST projects/123/merge_requests/7/app''rove",
      'glab api -X POST projects/123/merge_requests/7/ap\\prove',
      'glab api -X POST projects/123/merge_requests/7/approve]',
      'glab api -X POST projects/123/merge_requests/7/approve#x',
      'glab api -X POST projects/123/merge_requests/7/approve;echo hi',
      'glab api -X POST projects/123/merge_requests/7/approve&',
      'glab api -X POST projects/123/merge_requests/7/approve|cat',
      'glab api -X POST projects/123/merge_requests/7//approve//',
      'glab api -X POST projects/123/merge_requests/7/APPROVE',
      'glab api -X POST projects/123/merge_requests/7%2Fapprove',
      'glab api -X POST https://gitlab.com/api/v4/projects/123/merge_requests/7/approve',
      'glab api -X POST "$URL"',
      'glab api -X POST $EP',
      'glab api -X POST projects/123/merge_requests/7/$ACT',
    ]) assert.match(String(deniedShell(c)), /for a person/, c);
    for (const c of [
      'glab mr view 7',
      'glab api projects/1/merge_requests/7/approvals',
      'glab api -X POST projects/1/merge_requests/7/notes -f body=hi',
      'glab api -X POST "projects/$ID/merge_requests/$MR/notes" -f body=hi',
      'glab mr list --search "approve"',
    ]) assert.equal(deniedShell(c), null, c);
  });

  it('does not accept a stale passing merged-results pipeline from before the newest push', () => {
    const old = { sha: 'old-synthetic', ref: 'refs/merge-requests/7/merge', status: 'success', created_at: '2026-12-26T09:00:00Z' };
    assert.equal(pipelineIn({ iid: 7, sha: 'new-sha', detailed_merge_status: 'ci_still_running', head_pipeline: old }), null);
    assert.equal(pipelineIn({ iid: 7, sha: 'new-sha', detailed_merge_status: 'ci_must_pass', head_pipeline: old }), null);
    assert.equal(pipelineIn({ iid: 7, sha: 'new-sha', detailed_merge_status: 'mergeable', head_pipeline: old }, [{ head_commit_sha: 'new-sha', created_at: '2026-12-26T10:00:00Z' }]), null);
    const fresh = { sha: 'new-synthetic', ref: 'refs/merge-requests/7/merge', status: 'success', created_at: '2026-12-26T10:05:00Z' };
    assert.deepEqual(pipelineIn({ iid: 7, sha: 'new-sha', detailed_merge_status: 'mergeable', head_pipeline: fresh }, [{ head_commit_sha: 'new-sha', created_at: '2026-12-26T10:00:00Z' }]), fresh);
  });
});
