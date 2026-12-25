// The pull-request flow of workflow/scripts/session.mjs ("flow": "pr"): --finish opens a pull request and leaves main alone, --merge
// lands it only with green checks. gh is a stand-in that merges in the throwaway origin the way GitHub's squash does.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { makeRepo, run, git, commitIn, roots, originHas, type Repo } from './session-repo';
import { PLAN_MARK } from '../../payload/workflow/tools/lib/board.mjs';
import { recordGatePass, recordShipPass, treeOf, untrackedInputs } from '../../payload/workflow/tools/lib/shippass.mjs';
import { proposeDecision, resolveDecision } from '../../payload/workflow/tools/lib/history-decisions.mjs';
import { captureBoardPlanSave } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { codeMark, proofFiles, testMark } from '../../payload/workflow/tools/lib/proof.mjs';
import { sessionIdOf } from '../../payload/workflow/tools/lib/history-session.mjs';

// pr view: none open yet; pr create: an address; pr checks: fails while CHECKS_RED is set; pr merge: one new commit on origin's main
const FAKE_GH = `const fs=require('fs'),{execFileSync}=require('child_process');const a=process.argv.slice(2);
fs.appendFileSync(process.env.GH_LOG,JSON.stringify({args:a})+'\\n');
const cmd=a.slice(0,2).join(' ');const g=(...x)=>execFileSync('git',x,{cwd:process.env.ORIGIN,encoding:'utf8'}).trim();
const landed=process.env.GH_LOG+'.merged';
if(cmd==='pr view'){
  if(a.includes('--jq')){if(!process.env.TITLE)process.exit(1);console.log(a.includes('title')?process.env.TITLE:'https://github.com/me/app/pull/7');process.exit(0)}
  const merged=fs.existsSync(landed);
  console.log(JSON.stringify({url:'https://github.com/me/app/pull/7',number:7,state:merged?'MERGED':'OPEN',isDraft:false,isCrossRepository:false,baseRefName:'main',
    headRefName:'tiles',headRefOid:process.env.WRONG_HEAD||g('rev-parse','tiles'),reviewDecision:process.env.REVIEW||'',reviews:JSON.parse(process.env.REVIEWS||'[]').map(x=>({authorAssociation:'MEMBER',commit:{oid:g('rev-parse','tiles')},...x})),
    mergeCommit:merged?{oid:fs.readFileSync(landed,'utf8')}:null}));
}
else if(cmd==='pr create')console.log('https://github.com/me/app/pull/7');
else if(cmd==='pr checks'){
  if(process.env.NO_CHECKS){console.log('no checks reported');process.exit(1)}
  if(process.env.CHECKS_RED){console.log('gate\\tfail');process.exit(1)}
  console.log(JSON.stringify([{name:process.env.UNRELATED?'other':'gate',bucket:process.env.BUCKET||'pass'}]));
}
else if(cmd==='pr merge'){
  if(a[2]!=='https://github.com/me/app/pull/7'||a[a.indexOf('--match-head-commit')+1]!==g('rev-parse','tiles'))process.exit(1);
  if(!process.env.QUEUED){const c=g('commit-tree','tiles^{tree}','-p','main','-m','squashed');g('update-ref','refs/heads/main',c);fs.writeFileSync(landed,c)}
}
else if(cmd==='repo view')console.log(process.env.VISIBILITY||'PRIVATE');
else if(a[0]==='api'&&a.includes('PUT')){
  const sent=JSON.parse(fs.readFileSync(0,'utf8'));fs.appendFileSync(process.env.GH_LOG,JSON.stringify({sent})+'\\n');
  if(process.env.NO_PREVIEW){console.error('gh: Not Found (HTTP 404)');process.exit(1)}
  if(process.env.TOO_LARGE&&sent.body.includes('<img')){console.error('gh: Validation Failed (HTTP 422)');process.exit(1)}
  console.log('{}');
}
else if(cmd==='issue view')console.log(JSON.stringify({number:42,body:'',labels:[],state:'OPEN',projectItems:[{status:{name:'In progress'}}]}));
else if(cmd==='issue comment')fs.appendFileSync(process.env.GH_LOG,fs.readFileSync(0,'utf8')+'\\n');
else console.log('{}');`;

function prRepo(team = false): Repo {
  const r = makeRepo();
  const cfg = JSON.parse(readFileSync(join(r.main, 'workflow/config.json'), 'utf8'));
  cfg.session.flow = 'pr';
  if (team) { cfg.session.approval = true; mkdirSync(join(r.main, '.github/workflows'), { recursive: true }); writeFileSync(join(r.main, '.github/workflows/cairvio-gate.yml'), 'name: gate\n'); git(r.main, 'add', '.github'); }
  cfg.project = { audience: 'me' };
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

  describe('the proof page', () => {
    const PAGE = '<p>proof</p><!--pictures--><img src="data:image/jpeg;base64,AA"><!--/pictures--><p>end</p>';
    /** A session whose window made a proof page of the code as it is, or of `code`. */
    function proven(code?: string, later?: string) {
      const r = prRepo();
      run(r, 'tiles');
      commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
      const wt = r.wt('tiles');
      const { folder, page, about } = proofFiles(resolve(r.main, '.git'), 'tiles');
      mkdirSync(folder, { recursive: true });
      writeFileSync(page, PAGE);
      const raw = git(wt, 'diff', '--raw', '--no-abbrev', '--no-renames', '-z', 'main', 'HEAD');
      writeFileSync(about, JSON.stringify({ code: code ?? codeMark(raw), tests: testMark(raw) }));
      if (later) commitIn(wt, later, 'x\n', 'Later');
      const finish = () => { const done = run(r, '--finish', 'tiles'); assert.ok(done.ok, done.out); return done.out; };
      const sent = () => readFileSync(r.ghLog, 'utf8').split('\n').filter((l) => l.startsWith('{"sent"')).map((l) => JSON.parse(l).sent);
      return { r, finish, sent, head: () => git(wt, 'rev-parse', 'HEAD') };
    }

    it('goes to the pull request, for exactly that commit, also when main moved on in other files', () => {
      const { r, finish, sent, head } = proven();
      commitIn(r.main, 'other.txt', 'o\n', 'Something else');
      assert.match(finish(), /Proof page: on the pull request/);
      assert.deepEqual(sent(), [{ type: 'embedded_html', body: PAGE, commit_oid: head() }]);
      assert.match(readFileSync(r.ghLog, 'utf8'), /repos\/me\/app\/pulls\/7\/artifacts\/cairvio-proof/);
    });

    it('stays here when it is about other code, or when everyone can read the repository', () => {
      const old = proven('older');
      assert.match(old.finish(), /stays on this computer: it is about other code/);
      assert.equal(old.sent().length, 0);
      const untested = proven(undefined, 'b.test.ts');
      assert.match(untested.finish(), /it is about other code/);
      assert.equal(untested.sent().length, 0);
      const open = proven();
      open.r.env.VISIBILITY = 'PUBLIC';
      assert.match(open.finish(), /everyone can read this repository/);
      assert.equal(open.sent().length, 0);
      git(open.r.main, 'config', 'cairvio.publicProof', 'true');
      assert.match(open.finish(), /Proof page: on the pull request/);
    });

    it('goes without its pictures when GitHub refuses them, and a refusal never stops the finish', () => {
      const large = proven();
      large.r.env.TOO_LARGE = '1';
      assert.match(large.finish(), /without the pictures/);
      assert.ok(!large.sent()[1].body.includes('<img') && large.sent()[1].body.endsWith('<p>end</p>'));
      const off = proven();
      off.r.env.NO_PREVIEW = '1';
      const said = off.finish();
      assert.match(said, /GitHub didn't take it .*Feature preview/);
      assert.match(said, /Pull request: https/);
    });
  });

  it('--merge refuses while the checks are red, and --push says this project uses pull requests', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); run(r, '--finish', 'tiles');
    r.env = { ...r.env, CHECKS_RED: '1' };
    const red = run(r, '--merge', 'tiles');
    assert.equal(red.ok, false);
    assert.match(red.out, /not green, so it is not merged/);
    // a newer gh answers with the list, also when a check failed
    r.env = { ...r.env, CHECKS_RED: '', BUCKET: 'fail' };
    assert.match(run(r, '--merge', 'tiles').out, /A check on GitHub failed, so it is not merged: gate\. Waiting doesn't help/);
    r.env.BUCKET = 'pending';
    assert.match(run(r, '--merge', 'tiles').out, /Waiting for successful pull request checks/);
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
    assert.match(merge().out, /gate on GitHub/);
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

  it('a project with nothing on GitHub that looks at it lands on the checks that passed here', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); run(r, '--finish', 'tiles');
    r.env.NO_CHECKS = '1';
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
    assert.ok(originHas(r, 'b.txt'));
  });

  it('what was saved on the local main goes along with the next pull request, and never holds up a session', () => {
    const r = prRepo();
    const other = join(r.root, 'other');
    git(r.root, 'clone', r.origin, other);
    const theirs = (file: string) => { git(other, 'pull', '--rebase'); commitIn(other, file, 'o\n', `Other: ${file}`); git(other, 'push', 'origin', 'HEAD:main'); };
    // the same line twice: the second can't be put on top of a main that has both
    commitIn(r.main, 'rules.txt', 'pilot\n', 'Settings: pilot phase');
    commitIn(r.main, 'rules.txt', 'production\n', 'Settings: production phase');
    theirs('o1.txt');
    const begun = run(r, 'tiles');
    assert.ok(begun.ok, begun.out);
    assert.ok(existsSync(join(r.main, 'o1.txt')) && existsSync(join(r.wt('tiles'), 'rules.txt')));
    commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
    const done = run(r, '--finish', 'tiles');
    assert.ok(done.ok, done.out);
    assert.match(readFileSync(r.ghLog, 'utf8'), /"--title","Map: tiles","--body","Also in it, saved on main before:\\n- Settings: production phase\\n- Settings: pilot phase"/);
    // saved after the pull request was opened, so it isn't in it
    commitIn(r.main, 'late.txt', 'x\n', 'Settings: later');
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
    assert.equal(git(r.main, 'log', '--format=%s', 'origin/main..main'), 'Settings: later');
    assert.equal(readFileSync(join(r.main, 'rules.txt'), 'utf8'), 'production\n');
    assert.equal(git(r.main, 'worktree', 'list').split('\n').length, 1);
  });

  it('puts only its own commits on top, not what others landed and changed since', () => {
    const r = prRepo();
    const other = join(r.root, 'other');
    git(r.root, 'clone', r.origin, other);
    const theirs = (text: string) => { git(other, 'pull', '--rebase'); commitIn(other, 'o.txt', text, `Other: ${text.trim()}`); git(other, 'push', 'origin', 'HEAD:main'); };
    assert.ok(run(r, 'tiles').ok);
    commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
    assert.ok(run(r, '--finish', 'tiles').ok);
    commitIn(r.main, 'rules.txt', 'x\n', 'Settings: own');
    theirs('one\n');
    assert.ok(run(r, 'two').ok); // brings the local main up to date, with the setting on top
    theirs('two\n');
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
    assert.equal(git(r.main, 'log', '--format=%s', 'origin/main..main'), 'Settings: own');
  });

  it('leaves a branch of someone else alone, and makes its own again after GitHub deleted it', () => {
    const r = prRepo();
    const other = join(r.root, 'other');
    git(r.root, 'clone', r.origin, other);
    git(other, 'checkout', '-b', 'tiles'); commitIn(other, 'o.txt', 'o\n', 'Other: tiles'); git(other, 'push', 'origin', 'tiles');
    const theirs = git(r.origin, 'rev-parse', 'tiles');
    assert.ok(run(r, 'tiles').ok);
    commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
    const no = run(r, '--finish', 'tiles');
    assert.equal(no.ok, false);
    assert.match(no.out, /has a branch "tiles" already/);
    assert.equal(git(r.origin, 'rev-parse', 'tiles'), theirs);
    for (let i = 0; i < 2; i++) {
      git(r.origin, 'update-ref', '-d', 'refs/heads/tiles');
      const done = run(r, '--finish', 'tiles');
      assert.ok(done.ok, done.out);
      assert.equal(git(r.origin, 'rev-parse', 'tiles'), git(r.wt('tiles'), 'rev-parse', 'HEAD'));
    }
  });

  it('lands with an approval of this commit where GitHub has no rule for it, and not while someone asks for a change', () => {
    const r = prRepo(true);
    assert.ok(run(r, 'tiles').ok);
    commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles');
    assert.ok(run(r, '--finish', 'tiles').ok);
    for (const all of [[], [{ author: { login: 'a' }, state: 'APPROVED', commit: { oid: 'old' } }], [{ author: { login: 'a' }, state: 'APPROVED' }, { author: { login: 'b' }, state: 'CHANGES_REQUESTED' }]]) {
      r.env.REVIEWS = JSON.stringify(all);
      assert.match(run(r, '--merge', 'tiles').out, /Waiting for review approval/);
    }
    r.env.REVIEWS = JSON.stringify([{ author: { login: 'a' }, state: 'APPROVED' }]);
    const ok = run(r, '--merge', 'tiles');
    assert.ok(ok.ok, ok.out);
  });

  it('lands what it had from the local main once, also after main was put on top of others since', () => {
    const r = prRepo();
    const other = join(r.root, 'other');
    git(r.root, 'clone', r.origin, other);
    commitIn(r.main, 'rules.txt', 'one\n', 'Settings: one');
    commitIn(r.main, 'gone.txt', 'x\n', 'Settings: gone');
    assert.ok(run(r, 'tiles').ok);
    commitIn(r.wt('tiles'), 'rules.txt', 'two\n', 'Map: tiles');
    git(r.wt('tiles'), 'rm', '-q', 'gone.txt'); git(r.wt('tiles'), 'commit', '-qm', 'Take it away');
    const done = run(r, '--finish', 'tiles', '--subject', 'Map: tiles');
    assert.ok(done.ok, done.out);
    commitIn(other, 'o.txt', 'o\n', 'Other'); git(other, 'push', 'origin', 'HEAD:main');
    const begun = run(r, 'two');
    assert.ok(begun.ok, begun.out);
    const merged = run(r, '--merge', 'tiles');
    assert.ok(merged.ok, merged.out);
    assert.equal(git(r.main, 'log', '--format=%s', 'origin/main..main'), '');
    assert.equal(existsSync(join(r.main, 'gone.txt')), false);
  });

  it('a merge on the local main with changes of its own is never dropped', () => {
    const r = prRepo();
    const other = join(r.root, 'other');
    git(r.root, 'clone', r.origin, other);
    git(r.main, 'checkout', '-qb', 'side'); commitIn(r.main, 's.txt', 's\n', 'Side'); git(r.main, 'checkout', '-q', 'main');
    git(r.main, 'merge', '--no-ff', '--no-commit', 'side'); commitIn(r.main, 'own.txt', 'own\n', 'Merge side');
    commitIn(other, 'o.txt', 'o\n', 'Other'); git(other, 'push', 'origin', 'HEAD:main');
    const no = run(r, 'tiles');
    assert.equal(no.ok, false);
    assert.match(no.out, /a merge with changes of its own/);
    assert.ok(existsSync(join(r.main, 'own.txt')));
    git(r.main, 'merge', '--no-edit', 'origin/main');
    assert.ok(run(r, 'tiles').ok);
  });

  it('keeps what a colleague added to a pull request from an older Cairvio', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); assert.ok(run(r, '--finish', 'tiles').ok);
    git(r.main, 'config', '--unset', 'branch.tiles.kitSent');
    commitIn(r.wt('tiles'), 'c.txt', 'c\n', 'More');
    const own = run(r, '--finish', 'tiles');
    assert.ok(own.ok, own.out);
    git(r.main, 'config', '--unset', 'branch.tiles.kitSent');
    const anna = join(r.root, 'anna');
    git(r.root, 'clone', '-b', 'tiles', r.origin, anna);
    commitIn(anna, 'anna.txt', 'a\n', 'Anna: a fix'); git(anna, 'push', 'origin', 'tiles');
    commitIn(r.wt('tiles'), 'd.txt', 'd\n', 'Even more');
    assert.match(run(r, '--finish', 'tiles').out, /in the session now: Anna: a fix/);
    const done = run(r, '--finish', 'tiles');
    assert.ok(done.ok, done.out);
    assert.ok(git(r.origin, 'ls-tree', '--name-only', 'tiles').includes('anna.txt'));
  });

  it('a finish with another subject renames its pull request, and leaves a name someone gave it', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); assert.ok(run(r, '--finish', 'tiles', '--subject', 'First').ok);
    const renames = () => (readFileSync(r.ghLog, 'utf8').match(/"PATCH","repos\/me\/app\/pulls\/7","-f","title=[^"]*"/g) ?? []).map((l) => l.split('title=')[1]);
    r.env.TITLE = 'First';
    commitIn(r.wt('tiles'), 'c.txt', 'c\n', 'More');
    const again = run(r, '--finish', 'tiles', '--subject', 'Second');
    assert.ok(again.ok, again.out);
    assert.deepEqual(renames(), ['Second"']);
    r.env.TITLE = 'A name from Anna';
    commitIn(r.wt('tiles'), 'd.txt', 'd\n', 'Even more');
    assert.ok(run(r, '--finish', 'tiles', '--subject', 'Third').ok);
    assert.deepEqual(renames(), ['Second"']);
  });

  it('kept commits never give the pull request the name of the last one', () => {
    const r = prRepo(), renames = () => readFileSync(r.ghLog, 'utf8').includes('"PATCH"');
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); assert.ok(run(r, '--finish', 'tiles', '--subject', 'First').ok);
    r.env.TITLE = 'First';
    commitIn(r.wt('tiles'), 'c.txt', 'c\n', 'fix typo');
    assert.ok(run(r, '--finish', 'tiles', '--keep-commits').ok);
    assert.equal(renames(), false);
    commitIn(r.wt('tiles'), 'd.txt', 'd\n', 'another typo');
    assert.ok(run(r, '--finish', 'tiles', '--keep-commits', '--subject', 'Second').ok);
    assert.match(readFileSync(r.ghLog, 'utf8'), /"--hostname","github\.com","-X","PATCH","repos\/me\/app\/pulls\/7","-f","title=Second"/);
  });

  it('a game that is open in Godot is closed before the merge takes its folder', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); assert.ok(run(r, '--finish', 'tiles').ok);
    const wt = r.wt('tiles'), mark = join(resolve(wt, git(wt, 'rev-parse', '--git-dir')), 'cairvio-godot.json'), now = join(r.root, 'now');
    writeFileSync(now, '{}'); writeFileSync(mark, JSON.stringify({ pid: process.pid, now }));
    assert.match(run(r, '--merge', 'tiles').out, /is open in Godot/);
    assert.ok(existsSync(wt) && !originHas(r, 'b.txt'));
  });

  it('two changes of the same line leave main as it was, and say so', () => {
    const r = prRepo();
    const other = join(r.root, 'other');
    git(r.root, 'clone', r.origin, other);
    commitIn(r.main, 'rules.txt', 'mine\n', 'Settings: mine');
    commitIn(other, 'rules.txt', 'theirs\n', 'Theirs'); git(other, 'push', 'origin', 'HEAD:main');
    const was = git(r.main, 'rev-parse', 'main');
    const no = run(r, 'tiles');
    assert.equal(no.ok, false);
    assert.match(no.out, /Settings: mine.*change the same lines/);
    assert.equal(git(r.main, 'rev-parse', 'main'), was);
  });

  it('work that someone added to the pull request is taken in and never written over', () => {
    const r = prRepo();
    run(r, 'tiles'); commitIn(r.wt('tiles'), 'b.txt', 'b\n', 'Map: tiles'); assert.ok(run(r, '--finish', 'tiles').ok);
    const anna = join(r.root, 'anna');
    git(r.root, 'clone', '-b', 'tiles', r.origin, anna);
    commitIn(anna, 'anna.txt', 'a\n', 'Anna: a small fix'); git(anna, 'push', 'origin', 'tiles');
    git(r.origin, 'update-ref', 'refs/pull/7/head', 'tiles');
    const merge = run(r, '--merge', 'tiles');
    assert.match(merge.out, /got newer work on GitHub/);
    assert.ok(existsSync(join(r.wt('tiles'), 'anna.txt')));
    commitIn(anna, 'anna2.txt', 'a\n', 'Anna: one more'); git(anna, 'push', 'origin', 'tiles');
    commitIn(r.wt('tiles'), 'c.txt', 'c\n', 'More');
    const first = run(r, '--finish', 'tiles');
    assert.equal(first.ok, false);
    assert.match(first.out, /in the session now: Anna: one more/);
    const second = run(r, '--finish', 'tiles');
    assert.ok(second.ok, second.out);
    assert.ok(git(r.origin, 'ls-tree', '--name-only', 'tiles').includes('anna2.txt'));
    git(r.origin, 'update-ref', 'refs/pull/7/head', 'tiles');
    const landed = run(r, '--merge', 'tiles');
    assert.ok(landed.ok, landed.out);
    assert.ok(originHas(r, 'anna2.txt') && originHas(r, 'c.txt'));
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

  it('Finding 3: real guard blocks PR merge on missing/wrong/dirty/mismatched worktree, pending departure, or stale review, and allows eligible PR + merged recovery', () => {
    const r = prRepo();
    const libSrc = resolve(import.meta.dirname, '../../payload/workflow/tools/lib');
    for (const f of readdirSync(libSrc).filter((n) => n.endsWith('.mjs') || n.endsWith('.json'))) {
      copyFileSync(join(libSrc, f), join(r.main, 'workflow/tools/lib', f));
    }
    const cfg = JSON.parse(readFileSync(join(r.main, 'workflow/config.json'), 'utf8'));
    cfg.board = { ...cfg.board, owner: 'me', repo: 'me/app', project: 1, columns: ['Backlog', 'In progress', 'Waiting for your check', 'Done'] };
    writeFileSync(join(r.main, 'workflow/config.json'), JSON.stringify(cfg));
    // Fake gh also returns an approved plan on issue view for card 42
    const planComment = `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\nUpdate b.txt.\n\n## Decisions\n- Keep duplicate IDs intact\n\n**Touches:** \`b.txt\``;
    const fakeGhWithPlan = FAKE_GH.replace(
      `else if(cmd==='issue view')console.log(JSON.stringify({number:42,body:'',labels:[],state:'OPEN',projectItems:[{status:{name:'In progress'}}]}));`,
      `else if(cmd==='issue view')console.log(JSON.stringify({number:42,body:'',labels:[{name:'effort: small'}],comments:[{id:'c42',body:${JSON.stringify(planComment)},updatedAt:'2026-12-21T00:00:00Z'}],state:'OPEN',projectItems:[{status:{name:'In progress'}}]}));`,
    );
    writeFileSync(join(r.root, 'fake-gh.cjs'), fakeGhWithPlan);
    git(r.main, 'add', '-A');
    git(r.main, 'commit', '-q', '-m', 'install real review guard');
    git(r.main, 'push', 'origin', 'main');

    const home = r.env.CAIRVIO_HOME;
    captureBoardPlanSave(r.main, {
      home, boardRepo: 'me/app', cardNumber: 42,
      text: 'Update b.txt.\n\n## Decisions\n- Keep duplicate IDs intact',
      touches: ['b.txt'], approvedOn: '2026-12-21', commentId: 'c42',
    });

    const created = run(r, 'tiles', '--card', '42', '--approved');
    assert.ok(created.ok, created.out);
    const wt = r.wt('tiles');
    // Copy the real reviewstate into the worktree too (session-pr imports from main, but keep consistent)
    const base = git(wt, 'merge-base', 'main', 'HEAD');
    commitIn(wt, 'b.txt', 'b\n', 'Map: tiles');
    // Match the map file that --finish generates so the tree stays exact
    writeFileSync(join(wt, 'docs/MAP.md'), '# map\n- a.txt\n- b.txt\n');
    git(wt, 'add', 'docs/MAP.md');
    git(wt, 'commit', '-q', '--amend', '--no-edit');
    const headTree = treeOf(wt);
    recordGatePass(wt, [headTree, base, '', untrackedInputs(wt)].join(' '));
    recordShipPass(wt, headTree);
    const opened = run(r, '--finish', 'tiles');
    assert.ok(opened.ok, opened.out);

    const mergeCalls = () =>
      readFileSync(r.ghLog, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => { try { return JSON.parse(l); } catch { return null; } })
        .filter((e) => e?.args?.[0] === 'pr' && e?.args?.[1] === 'merge').length;

    // 1. Dirty worktree -> blocked, 0 merge calls
    writeFileSync(join(wt, 'dirty.txt'), 'uncommitted\n');
    const dirtyRes = run(r, '--merge', 'tiles');
    assert.equal(dirtyRes.ok, false, 'dirty worktree must block PR merge');
    assert.equal(mergeCalls(), 0);
    rmSync(join(wt, 'dirty.txt'));

    // 2. Missing worktree -> blocked with recovery guidance, 0 merge calls
    git(r.main, 'worktree', 'remove', '--force', wt);
    const missingRes = run(r, '--merge', 'tiles');
    assert.equal(missingRes.ok, false, 'missing worktree must block open PR merge');
    assert.equal(mergeCalls(), 0, 'missing worktree must never call gh pr merge');

    // 3. Wrong repo placed at the worktree path -> blocked, 0 merge calls
    mkdirSync(wt, { recursive: true });
    git(wt, 'init', '-q', '-b', 'tiles');
    writeFileSync(join(wt, 'x.txt'), 'x\n');
    git(wt, 'add', '.');
    git(wt, 'commit', '-q', '-m', 'other repo');
    const wrongRepoRes = run(r, '--merge', 'tiles');
    assert.equal(wrongRepoRes.ok, false, 'unrelated repo at worktree path must block PR merge');
    assert.equal(mergeCalls(), 0);
    rmSync(wt, { recursive: true, force: true });

    // Restore valid worktree for remaining checks
    git(r.main, 'worktree', 'add', wt, 'tiles');
    recordGatePass(wt, [treeOf(wt), base, '', untrackedInputs(wt)].join(' '));

    // 4. Pending material departure -> blocked, 0 merge calls
    const sessId = sessionIdOf(r.main, 'tiles')!;
    const prop = proposeDecision(r.main, {
      home, mainDir: r.main, worktreeDir: wt, boardRepo: 'me/app', cardNumber: 42,
      sessionId: sessId, statement: 'Overwrite duplicate IDs', reason: 'test', kind: 'departure',
    });
    const pendingRes = run(r, '--merge', 'tiles');
    assert.equal(pendingRes.ok, false, 'pending departure must block PR merge');
    assert.equal(mergeCalls(), 0);

    // 5. Adversarial (Finding 3): deleting branch.tiles.kitSessionId must NOT bypass pending session departure
    git(r.main, 'config', '--unset', 'branch.tiles.kitSessionId');
    const unsetRes = run(r, '--merge', 'tiles');
    assert.equal(unsetRes.ok, false, 'deleting kitSessionId on a tracked PR must block merge');
    assert.equal(mergeCalls(), 0, 'deleting kitSessionId must never reach gh pr merge');

    // 6. Adversarial (Finding 3): swapping branch.tiles.kitSessionId to a different session (with no pending departures) must block merge
    assert.ok(run(r, 'other-topic').ok);
    const otherSessId = sessionIdOf(r.main, 'other-topic')!;
    git(r.main, 'config', 'branch.tiles.kitSessionId', otherSessId);
    const swappedRes = run(r, '--merge', 'tiles');
    assert.equal(swappedRes.ok, false, 'swapping kitSessionId to another session must block merge');
    assert.equal(mergeCalls(), 0, 'swapped kitSessionId must never reach gh pr merge');

    // Restore original session ID and reject the departure -> now eligible, 1 merge call succeeds
    git(r.main, 'config', 'branch.tiles.kitSessionId', sessId);
    resolveDecision(r.main, {
      home, boardRepo: 'me/app', cardNumber: 42, decisionId: prop.decision.decisionId, status: 'rejected', reason: 'Keep rule',
    });
    const okMerge = run(r, '--merge', 'tiles');
    assert.ok(okMerge.ok, okMerge.out);
    assert.equal(mergeCalls(), 1, 'eligible PR should issue exactly one merge request');
    assert.ok(originHas(r, 'b.txt'));
  });
});
