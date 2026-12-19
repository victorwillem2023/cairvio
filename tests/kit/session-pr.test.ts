// The pull-request flow of workflow/scripts/session.mjs ("flow": "pr"): --finish opens a pull request and leaves main alone, --merge
// lands it only with green checks. gh is a stand-in that merges in the throwaway origin the way GitHub's squash does.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRepo, run, git, commitIn, roots, originHas, type Repo } from './session-repo';

// pr view: none open yet; pr create: an address; pr checks: fails while CHECKS_RED is set; pr merge: one new commit on origin's main
const FAKE_GH = `const fs=require('fs'),{execFileSync}=require('child_process');const a=process.argv.slice(2);
fs.appendFileSync(process.env.GH_LOG,JSON.stringify({args:a})+'\\n');
const cmd=a.slice(0,2).join(' ');const g=(...x)=>execFileSync('git',x,{cwd:process.env.ORIGIN,encoding:'utf8'}).trim();
const landed=process.env.GH_LOG+'.merged';
if(cmd==='pr view'){
  if(a.includes('--jq'))process.exit(1);
  const merged=fs.existsSync(landed);
  console.log(JSON.stringify({url:'https://github.com/me/app/pull/7',number:7,state:merged?'MERGED':'OPEN',isDraft:false,isCrossRepository:false,baseRefName:'main',
    headRefName:'tiles',headRefOid:process.env.WRONG_HEAD||g('rev-parse','tiles'),reviewDecision:process.env.REVIEW||'',
    mergeCommit:merged?{oid:fs.readFileSync(landed,'utf8')}:null}));
}
else if(cmd==='pr create')console.log('https://github.com/me/app/pull/7');
else if(cmd==='pr checks'){
  if(process.env.NO_CHECKS){console.log('no checks reported');process.exit(1)}
  if(process.env.CHECKS_RED){console.log('gate\\tfail');process.exit(1)}
  console.log(JSON.stringify([{name:process.env.UNRELATED?'other':'gate',bucket:'pass'}]));
}
else if(cmd==='pr merge'){
  if(a[2]!=='https://github.com/me/app/pull/7'||a[a.indexOf('--match-head-commit')+1]!==g('rev-parse','tiles'))process.exit(1);
  if(!process.env.QUEUED){const c=g('commit-tree','tiles^{tree}','-p','main','-m','squashed');g('update-ref','refs/heads/main',c);fs.writeFileSync(landed,c)}
}
else if(cmd==='issue view')console.log(JSON.stringify({number:42,body:'',labels:[],state:'OPEN',projectItems:[{status:{name:'In progress'}}]}));
else if(cmd==='issue comment')fs.appendFileSync(process.env.GH_LOG,fs.readFileSync(0,'utf8')+'\\n');
else console.log('{}');`;

function prRepo(team = false): Repo {
  const r = makeRepo();
  const cfg = JSON.parse(readFileSync(join(r.main, 'workflow/config.json'), 'utf8'));
  cfg.session.flow = 'pr';
  cfg.project = { audience: team ? 'team' : 'me' };
  writeFileSync(join(r.main, 'workflow/config.json'), JSON.stringify(cfg));
  git(r.main, 'commit', '-am', 'pull requests'); git(r.main, 'push', 'origin', 'main');
  writeFileSync(join(r.root, 'fake-gh.cjs'), FAKE_GH);
  r.env = { ...r.env, ORIGIN: r.origin, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  return r;
}

describe('the pull-request flow', () => {
  after(() => { for (const d of roots) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

  it('--finish pushes the branch and opens a pull request; main is not touched and the session folder stays', () => {
    const r = prRepo();
    run(r, 'tiles');
    commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
    const before = git(r.main, 'rev-parse', 'main');
    const done = run(r, '--finish', 'tiles');
    assert.ok(done.ok, done.out);
    assert.match(done.out, /Pull request: https:\/\/github.com\/me\/app\/pull\/7/);
    assert.equal(git(r.main, 'rev-parse', 'main'), before, 'the local main did not move');
    assert.ok(!originHas(r, 'b.txt'), 'origin main does not have it yet');
    assert.equal(git(r.origin, 'rev-parse', 'tiles'), git(r.wt('tiles'), 'rev-parse', 'HEAD'), 'the branch is on origin');
    assert.ok(existsSync(r.wt('tiles')));
  });

  it('--merge refuses while the checks are red, and --push says this project uses pull requests', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); run(r, '--finish', 'tiles');
    r.env = { ...r.env, CHECKS_RED: '1' };
    const red = run(r, '--merge', 'tiles');
    assert.equal(red.ok, false);
    assert.match(red.out, /not green, so it is not merged/);
    assert.ok(!originHas(r, 'b.txt'));
    assert.match(run(r, '--push').out, /works with pull requests/);
  });

  it('requires team approval, a matching commit and passing checks, and retains queued work', () => {
    const r = prRepo(true);
    assert.ok(run(r, 'tiles', '--card', '42').ok);
    commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
    const opened = run(r, '--finish', 'tiles', '--partial', 'finish labels');
    assert.ok(opened.ok, opened.out);
    assert.match(run(r, '--resume', 'tiles').out, /pull\/7/);
    const merge = () => run(r, '--merge', 'tiles');
    assert.match(merge().out, /Waiting for review approval/);
    r.env.REVIEW = 'APPROVED';
    r.env.WRONG_HEAD = 'different';
    assert.match(merge().out, /does not match/);
    delete r.env.WRONG_HEAD;
    r.env.NO_CHECKS = '1';
    assert.match(merge().out, /not green/);
    delete r.env.NO_CHECKS;
    r.env.UNRELATED = '1';
    assert.match(merge().out, /team gate/);
    delete r.env.UNRELATED;
    r.env.QUEUED = '1';
    assert.match(merge().out, /Merge not confirmed/);
    assert.ok(existsSync(r.wt('tiles')));
    assert.ok(!originHas(r, 'b.txt'));
    delete r.env.QUEUED;
    const final = merge();
    assert.ok(final.ok, final.out);
    assert.match(readFileSync(r.ghLog, 'utf8'), /Merged into main\. Still open: finish labels/);
    assert.ok(originHas(r, 'b.txt'));
  });

  it('--merge with green checks lands it, brings the local main up to date and removes the session', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); run(r, '--finish', 'tiles');
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
    assert.ok(originHas(r, 'b.txt'));
    assert.ok(existsSync(join(r.main, 'b.txt')), 'the local main has the feature');
    assert.ok(!existsSync(r.wt('tiles')), 'the session folder is gone');
    assert.equal(git(r.main, 'branch', '--list', 'tiles'), '');
  });
});
