// Exercise the installed review contract and local post-merge pilot without calling a model or a board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { reviewDue } from '../payload/workflow/tools/lib/reviewdue.mjs';
import { launchReview, parseVerdict, reviewInput, reviewTarget, reviewerCommand } from '../payload/workflow/tools/lib/reviewer.mjs';
import { loadReview, saveReview, recordVerdict, nextStep, requireReview, reviewMetrics, gatePassed } from '../payload/workflow/tools/lib/reviewstate.mjs';
import { reviewContext } from '../payload/workflow/tools/lib/reviewcontext.mjs';
import { recordShipPass, recordGatePass, untrackedInputs, treeOf } from '../payload/workflow/tools/lib/shippass.mjs';
import { architectureLines, cohort, pilotReport } from '../payload/workflow/tools/lib/qualitytrends.mjs';
import { shippedFile, shippedRecords } from '../payload/workflow/tools/lib/codestate.mjs';
import { addRecord, recordsText } from '../payload/workflow/tools/lib/shipped.mjs';
import { landed, savePilot } from '../payload/workflow/tools/pilot.mjs';

const finding = {action:'block',kind:'rule-copied',location:'score.ts:8',evidence:'two rounding rules'};
const clean = {requirements:'plan matched',architecture:'one home',maintainability:'local',edgeCases:'empty input',tests:'covers zero',uncertainty:'offline',findings:[]};
const blocked = {...clean,findings:[finding]};
const context = key => ({key,scope:'plan',tree:key,due:true});

test('one-line changes are reviewed and ordinary copy can skip unless another trigger applies', () => {
  const size = {lines:1,files:1};
  const due = (file,extra={}) => reviewDue({size,names:[file],...extra}).due;
  for (const f of ['score.ts','shared.py','api.sql','settings.json','AGENTS.md']) assert.ok(due(f));
  for (const f of ['README.md','font.css']) assert.ok(!due(f));
  for (const trigger of [{shared:['a.md']},{at:{lines:1}},{label:true},{sensitive:['a.md']},{security:true},{back:['a.md']}])
    assert.ok(due('a.md',trigger));
});

test('missing evidence, made-up finding types and incomplete security reviews cannot pass', () => {
  for (const v of [{}, {...clean,tests:''},{...clean,findings:[{}]},{...clean,findings:[{...finding,kind:'made-up'}]}])
    assert.throws(() => parseVerdict(JSON.stringify(v)));
  assert.throws(() => parseVerdict(JSON.stringify(clean),true));
  assert.deepEqual(parseVerdict(JSON.stringify(blocked)), blocked);
  assert.deepEqual(parseVerdict('Codex banner\n```json\n' + JSON.stringify(blocked) + '\n```\nDone.'), blocked);
});

test('two rechecks survive a restart and stop even if another change is made', () => {
  let s = {repairs:0,history:[]};
  for (let i=0;i<3;i++) {
    const c = context(String(i));
    s = JSON.parse(JSON.stringify(recordVerdict(c,s,blocked,1)));
    assert.equal(nextStep(c,s),i===2?'owner':'repair');
    assert.throws(() => recordVerdict(c,s,clean,0));
  }
  assert.equal(nextStep({...context('4'),due:false},s),'owner');
  assert.equal(reviewMetrics(s).repairs,2);
  assert.equal(reviewMetrics(s).architecture,3);
  assert.equal(nextStep({...context('4'),scope:'approved revision'},s),'review');
  const blockedOnce = recordVerdict(context('a'),{history:[],repairs:0},blocked,1);
  assert.equal(nextStep({key:'new',scope:'approved revision',tree:'new',due:true},blockedOnce),'review');
});

function modelsProject(t, config) {
  const dir = mkdtempSync(join(tmpdir(),'kit-review-model-'));
  t.after(() => rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  mkdirSync(join(dir,'workflow/config'),{recursive:true});
  writeFileSync(join(dir,'workflow/config/models.json'),JSON.stringify(config));
  return dir;
}

test('review resolves the configured model, effort and agent from models.json', t => {
  const writer = (model='gpt-6.3-astra') => ({model, effort:'medium'});
  const gemini = modelsProject(t,{models:{writer:writer(),reviewer:{model:'gemini-4-neon',effort:'high'}},assignments:{build:'writer',review:'reviewer'}});
  const pick = reviewTarget(gemini);
  assert.equal(pick.agent,'antigravity');
  assert.equal(pick.model,'gemini-4-neon');
  assert.equal(pick.effort,'high');
  const agy = reviewerCommand(pick);
  assert.equal(agy.bin,'agy');
  assert.deepEqual(agy.args.slice(0,2),['--sandbox','--disable-slash-commands']);
  assert.equal(agy.args.includes('--mode'),false);
  assert.ok(agy.args.includes('gemini-4-neon') && agy.args.includes('high'));

  const codex = modelsProject(t,{models:{writer:{model:'gemini-4-neon',effort:'medium'},reviewer:{model:'gpt-6.3-astra',effort:'high'}},assignments:{build:'writer',review:'reviewer'}});
  const codexCmd = reviewerCommand(reviewTarget(codex));
  assert.equal(codexCmd.bin,'codex');
  assert.ok(codexCmd.args.includes('gpt-6.3-astra'));
  assert.ok(codexCmd.args.includes('model_reasoning_effort="high"'));

  const claude = modelsProject(t,{models:{writer:writer(),reviewer:{model:'claude-sonnet-5-5',effort:'medium'}},assignments:{build:'writer',review:'reviewer'}});
  const claudeCmd = reviewerCommand(reviewTarget(claude));
  assert.equal(claudeCmd.bin,'claude');
  assert.ok(claudeCmd.args.includes('claude-sonnet-5-5'));
  assert.ok(claudeCmd.args.includes('medium'));

  const opencode = modelsProject(t,{models:{writer:writer(),reviewer:{model:'gemini-4-neon',effort:'medium',agent:'opencode',opencode:'google/gemini-4-neon',variants:{medium:'medium'}}},assignments:{build:'writer',review:'reviewer'}});
  const openCmd = reviewerCommand(reviewTarget(opencode));
  assert.equal(openCmd.bin,'opencode');
  assert.ok(openCmd.args.includes('google/gemini-4-neon#medium'));

  const opposite = modelsProject(t,{
    models:{primary:{model:'gpt-6.3-astra',effort:'high'},secondary:{model:'claude-sonnet-5-5',effort:'medium'}},
    assignments:{build:'primary',review:'opposite'},overrides:{independentReview:'opposite'}
  });
  assert.throws(() => reviewTarget(opposite),/requires builder/);
  assert.equal(reviewTarget(opposite,'primary').agent,'claude');
  const own = modelsProject(t,{models:{writer:writer()},assignments:{build:'writer',review:'writer'},overrides:{}});
  for (const pick of [reviewTarget(own), reviewTarget(own,'writer'), reviewTarget(own,undefined,{writers:[{role:'writer',model:'gpt-6.3-astra'}]})]) assert.deepEqual([pick.model,pick.sameAsBuilder],['gpt-6.3-astra',true]);
  assert.equal(reviewTarget(gemini).sameAsBuilder,undefined);
  const empty = mkdtempSync(join(tmpdir(),'kit-no-models-'));
  t.after(() => rmSync(empty,{recursive:true,force:true,maxRetries:5}));
  assert.throws(() => reviewTarget(empty),/models\.json/);
});

test('a reviewer that gives no answer names who else can, and that one can do it once', { skip: process.platform === 'win32' }, t => {
  const {main,git} = project(t);
  mkdirSync(join(main,'workflow/config'),{recursive:true});
  const role = (model,agent,more={}) => ({model,agent,effort:'medium',...more});
  writeFileSync(join(main,'workflow/config/models.json'),JSON.stringify({models:{neon:role('gemini-4-neon','antigravity'),carbon:role('gemini-4-carbon','antigravity'),opus:role('claude-opus-5-6','claude'),gpt:role('gpt-6.3-astra','codex'),off:role('gpt-6.3-mini','codex',{available:false})},
    assignments:{build:'opus',review:'neon'},overrides:{independentReview:'neon'}}));
  writeFileSync(join(main,'a.ts'),'export const a = 1;\n'); git('add','.'); git('commit','-qm','one');
  const ctx = {base:'HEAD',tree:treeOf(main),plans:[],security:false}, bin = join(main,'../bin-' + process.pid), was = process.env.PATH;
  mkdirSync(bin); t.after(() => { process.env.PATH = was; rmSync(bin,{recursive:true,force:true}); });
  writeFileSync(join(bin,'agy'),'#!/bin/sh\nexit 0\n',{mode:0o755});
  writeFileSync(join(bin,'codex'),'#!/bin/sh\nexit 0\n',{mode:0o755});
  writeFileSync(join(bin,'claude'),`#!/bin/sh\ncat > /dev/null\ncat <<'E'\n${JSON.stringify({result:JSON.stringify(clean)})}\nE\n`,{mode:0o755});
  process.env.PATH = bin + delimiter + was;
  assert.throws(() => launchReview(main,ctx,undefined,'opus'),e => /gemini-4-neon in antigravity gave no usable answer \(an empty answer\)/.test(e.message)
    && /--by gpt \(gpt-6\.3-astra\), or --by opus/.test(e.message) && !/carbon|off/.test(e.message));
  const cfg = JSON.parse(readFileSync(join(main,'workflow/config/models.json'),'utf8'));
  cfg.models.opus.fallbacks = ['neon'];
  writeFileSync(join(main,'workflow/config/models.json'),JSON.stringify(cfg));
  const verdict = launchReview(main,ctx,undefined,'opus',{by:'opus'});
  assert.deepEqual([verdict.host,verdict.model,verdict.findings],['claude','claude-opus-5-6',[]]);
  assert.throws(() => reviewTarget(main,'opus',{by:'nobody'}),/Unknown reviewer nobody/);
});

test('another reviewer needs a first one that said nothing, and the pass says who stood in', { skip: process.platform === 'win32' }, t => {
  const {root,main,git} = project(t), bin = join(root,'bin'), tool = resolve('payload/workflow/tools/review.mjs');
  mkdirSync(bin); mkdirSync(join(main,'workflow/config'),{recursive:true});
  const role = (model,agent) => ({model,agent,effort:'medium'});
  writeFileSync(join(main,'workflow/config/models.json'),JSON.stringify({models:{neon:role('gemini-4-neon','antigravity'),opus:role('claude-opus-5-6','claude'),haiku:role('claude-haiku-5-5','claude')},assignments:{build:'opus',review:'neon',docs:'haiku'}}));
  git('add','.'); git('commit','-qm','start'); git('checkout','-qb','work');
  writeFileSync(join(main,'score.ts'),'export const a = 1;\n'); git('add','.');
  writeFileSync(join(bin,'agy'),'#!/bin/sh\nexit 0\n',{mode:0o755});
  writeFileSync(join(bin,'claude'),`#!/bin/sh\ncat > /dev/null\ncat <<'E'\n${JSON.stringify({result:JSON.stringify(clean)})}\nE\n`,{mode:0o755});
  const ctx = reviewContext(main);
  recordGatePass(main,[ctx.tree,ctx.base,'',untrackedInputs(main)].join(' '));
  const run = (...a) => { const r = spawnSync(process.execPath,[tool,'--run','opus',...a],{cwd:main,encoding:'utf8',env:{...process.env,PATH:bin + delimiter + process.env.PATH}}); return r.stdout + r.stderr; };
  assert.match(run('--by','opus'),/only for when the reviewer the owner chose gave no answer/);
  assert.match(run(),/--by opus \(claude-opus-5-6\), or --by haiku \(claude-haiku-5-5, set for small jobs only\)/);
  assert.match(run('--by','opus'),/Reviewed by claude-opus-5-6, because gemini-4-neon gave no answer/);
  const state = loadReview(main);
  assert.equal(state.history.at(-1).insteadOf,'gemini-4-neon');
  assert.equal(state.silent,undefined);
  // one that can't even start is as good as silent
  const file = join(main,'workflow/config/models.json'), cfg = JSON.parse(readFileSync(file,'utf8'));
  cfg.models.neon.available = false; writeFileSync(file,JSON.stringify(cfg));
  const next = reviewContext(main); recordGatePass(main,[next.tree,next.base,'',untrackedInputs(main)].join(' '));
  assert.match(run(),/gemini-4-neon gave no usable answer .*--by opus/);
  assert.match(run('--by','opus'),/because gemini-4-neon gave no answer/);
});

test('a review nobody was picked for goes to a fresh agent with the model that builds', t => {
  const dir = modelsProject(t,{models:{opus:{model:'claude-opus-5-6',effort:'high',agent:'claude'}},assignments:{build:'opus'}});
  for (const b of [undefined,'opus']) assert.deepEqual([reviewTarget(dir,b).model,reviewTarget(dir,b).sameAsBuilder],['claude-opus-5-6',true]);
});

test('review input ignores removed secrets but refuses new ones', t => {
  const {main,git} = project(t);
  const fake = 'const k = "ghp_' + 'a'.repeat(36) + '";\n';
  writeFileSync(join(main,'secret.ts'),fake);
  git('add','.'); git('commit','-qm','old secret');
  const ctx = {base:'HEAD',tree:null,plans:[],security:false};
  writeFileSync(join(main,'secret.ts'),'export const k = 1;\n');
  ctx.tree = treeOf(main);
  assert.doesNotThrow(() => reviewInput(main,ctx,null));
  writeFileSync(join(main,'new.ts'),fake);
  ctx.tree = treeOf(main);
  assert.throws(() => reviewInput(main,ctx,null),/Possible secret/);
});

test('a recorded gate pass also checks the base and untracked inputs', t => {
  const {main,git} = project(t);
  writeFileSync(join(main,'a.ts'),'export const a = 1;\n');
  git('add','.'); git('commit','-qm','one');
  const base = git('rev-parse','HEAD').toString().trim(), tree = treeOf(main);
  recordGatePass(main,[tree,base,'',untrackedInputs(main)].join(' '));
  assert.equal(gatePassed(main,tree,base),true);
  writeFileSync(join(main,'.env'),'A=1\n');
  assert.equal(gatePassed(main,tree,base),false);
  rmSync(join(main,'.env'));
  mkdirSync(join(main,'workflow/specs'),{recursive:true});
  writeFileSync(join(main,'workflow/specs/s.md'),'changed');
  assert.equal(gatePassed(main,tree,base),false);
});

test('a repeated finish keeps its newest review counts', () => {
  const old = {topic:'x',at:'2026-01-01T00:00:00Z',cards:[1],files:[],review:{tests:1}};
  const rec = {topic:'x',at:'2026-01-05T00:00:00Z',cards:[1],files:[],review:{'rule-copied':2}};
  assert.deepEqual(addRecord([old],rec)[0].review,{'rule-copied':2});
  assert.deepEqual(addRecord([old],{...rec,review:null})[0].review,{tests:1});
});

test('a fresh verification can resolve a blocker, while advice alone never triggers repair', () => {
  const state = recordVerdict(context('a'),{history:[],repairs:0},blocked,1);
  const c = context('b');
  for (const [action,step] of [['advice','ready'],['owner','owner']]) {
    const s = recordVerdict(c,state,{...clean,findings:[{...finding,action}]},1);
    assert.equal(nextStep(c,s),step);
    assert.equal(s.repairs,1);
  }
});

function project(t) {
  const root = mkdtempSync(join(tmpdir(),'kit-review-'));
  t.after(() => rmSync(root,{recursive:true,force:true,maxRetries:5}));
  const main = join(root,'app');
  mkdirSync(main);
  const git = (...a) => execFileSync('git',a,{cwd:main,stdio:'pipe'});
  git('init','-q','-b','main');
  git('config','user.name','Test');
  git('config','user.email','test@example.invalid');
  return {root,main,git};
}

test('a question for the owner says where their answer goes, and that starts a fresh review', t => {
  const {main,git} = project(t);
  writeFileSync(join(main,'.gitignore'),'workflow/specs/\n');
  git('add','.'); git('commit','-qm','start'); git('checkout','-qb','score');
  writeFileSync(join(main,'score.ts'),'export const a = 1;\n');
  git('add','.'); git('commit','-qm','score');
  recordShipPass(main);
  const asked = recordVerdict(reviewContext(main),{history:[],repairs:0},{...clean,findings:[{...finding,action:'owner'}]},1);
  saveReview(main,asked);
  assert.throws(() => requireReview(main),/needs the owner.*workflow\/specs\/score\.md/);
  // a changed file is no answer
  writeFileSync(join(main,'score.ts'),'export const a = 2;\n');
  assert.equal(nextStep(reviewContext(main),asked),'owner');
  mkdirSync(join(main,'workflow/specs'),{recursive:true});
  writeFileSync(join(main,'workflow/specs/score.md'),'The owner said: yes, that is meant.\n');
  assert.equal(nextStep(reviewContext(main),asked),'review');
});

test('landing snapshots main even when the main folder is on another branch', t => {
  const {main,git} = project(t);
  mkdirSync(join(main,'workflow/tools'),{recursive:true});
  writeFileSync(join(main,'workflow/tools/health.mjs'),'console.log(JSON.stringify({copies:1,long:0,optional:0,seams:0,cycles:0,boundaries:0}));\n');
  git('add','.'); git('commit','-qm','main tree');
  writeFileSync(shippedFile(main),recordsText([{topic:'t1',at:new Date().toISOString(),cards:[1],files:[],quality:{}}]));
  git('checkout','-qb','side');
  writeFileSync(join(main,'workflow/tools/health.mjs'),'console.log(JSON.stringify({copies:9,long:0,optional:0,seams:0,cycles:0,boundaries:0}));\n');
  git('add','.'); git('commit','-qm','side tree');
  landed(main,'t1',false);
  const kept = shippedRecords(main).find(r => r.topic === 't1');
  assert.equal(kept.quality.snapshot.copies,1);
  assert.equal(git('worktree','list').toString().trim().split('\n').length,1);
});

function ship(n) {
  const at = new Date(Date.UTC(2026,0,n)).toISOString();
  return {topic:'t'+n,at,cards:[n],files:['src/core/a.ts'],areas:['planner'],type:'feature',effort:'small',
    quality:{landed:at, reviews:1,repairs:0,seconds:5,blocks:0,architecture:0,snapshot:{copies:Math.ceil(n/3)}}};
}

test('persistent deterioration shows up with an area, but one spike does not', () => {
  const rows = Array.from({length:10},(_,i) => ship(i+1));
  rows[9].quality.snapshot.long = 500;
  rows[2].quality.architecture = rows[6].quality.architecture = 1;
  for (const r of rows.slice(5)) r.files.push('src/ui/b.ts');
  const lines = architectureLines(rows).join('\n');
  assert.match(lines,/copied functions rising/);
  assert.match(lines,/planner: architecture/);
  assert.match(lines,/planner: median files/);
  assert.doesNotMatch(lines,/long functions/);
  assert.deepEqual(architectureLines([]),[]);
});

test('pilot runs once after landing, ignoring partial, duplicate, historical and unmerged cards', t => {
  const {main} = project(t);
  const before = Array.from({length:25},(_,i) => ({...ship(i-30),quality:undefined}));
  const rows = [...before,...Array.from({length:24},(_,i) => ship(i+1)),ship(1),{...ship(26),quality:{reviews:1}}];
  rows.at(-1).cards = [24,25,26];
  const file = shippedFile(main);
  writeFileSync(file,recordsText(rows));
  assert.equal(cohort(rows).count,24);
  assert.equal(pilotReport(rows),null);
  landed(main,'t26',true);
  assert.equal(cohort(shippedRecords(main)).count,24);
  landed(main,'t26',false);
  const path = join(main,'.git','workflow-quality-pilot.txt');
  assert.ok(existsSync(path));
  assert.match(readFileSync(path,'utf8'),/26 distinct completed cards in 25 shipments/);
  assert.match(readFileSync(path,'utf8'),/Matched 25/);
  assert.equal(savePilot(main,shippedRecords(main)),false);
});

test('matched pair: duplicate-ID overwrite vs benign helper extraction withholds builder proposals and validates decisionAssessment', async t => {
  const { validateDecisionAssessment, compareDecisionAssessment } = await import('../payload/workflow/tools/lib/reviewer.mjs');
  const { captureBoardPlanSave } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
  const { proposeDecision } = await import('../payload/workflow/tools/lib/history-decisions.mjs');
  const { main, git } = project(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-rev-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  const prevHome = process.env.CAIRVIO_HOME;
  process.env.CAIRVIO_HOME = home;
  t.after(() => { if (prevHome === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = prevHome; });

  mkdirSync(join(main, 'src'), { recursive: true });
  writeFileSync(join(main, 'src/store.ts'), [
    'export class RouteStore {',
    '  private items = new Map<string, string>();',
    '  save(id: string, data: string): boolean {',
    '    if (this.items.has(id)) return false;',
    '    this.items.set(id, data);',
    '    return true;',
    '  }',
    '}',
    '',
  ].join('\n'));
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.1.0', repo: 'someone/app', board: { repo: 'someone/app' } }));
  git('add', '.'); git('commit', '-qm', 'base store');

  captureBoardPlanSave(main, {
    home,
    boardRepo: 'someone/app',
    cardNumber: 42,
    text: 'Refactor route storage.\n\n## Decisions\n- Keep the saved route when a duplicate ID arrives',
    touches: ['src/store.ts'],
    approvedOn: '2026-12-21',
    commentId: 'c-42',
  });

  git('checkout', '-q', '-b', 'route-refactor');
  git('config', 'branch.route-refactor.card', '42');
  const sess = captureSessionStart(main, { home, mainDir: main, worktreeDir: main, topic: 'route-refactor', cards: [42] });

  // Add a builder proposal that must be WITHHELD from the reviewer prompt
  proposeDecision(main, {
    home, mainDir: main, worktreeDir: main, boardRepo: 'someone/app', cardNumber: 42,
    sessionId: sess.sessionId, statement: 'PRIVATE_PROPOSAL_SHOULD_NOT_LEAK_TO_REVIEWER', kind: 'departure',
  });

  const { reviewContext } = await import('../payload/workflow/tools/lib/reviewcontext.mjs');
  mkdirSync(join(main, 'workflow', 'specs'), { recursive: true });
  writeFileSync(join(main, 'workflow', 'specs', 'route-refactor.md'), '# Spec\nRefactor route storage.\n');
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.1.0', repo: 'someone/app' }));
  // Case A: duplicate-ID overwrite in planned file src/store.ts
  writeFileSync(join(main, 'src/store.ts'), [
    'export class RouteStore {',
    '  private items = new Map<string, string>();',
    '  save(id: string, data: string): boolean {',
    '    this.items.set(id, data);',
    '    return true;',
    '  }',
    '}',
    '',
  ].join('\n'));
  const treeA = treeOf(main);
  const ctxA = reviewContext(main, { tree: treeA, base: 'main', home });
  assert.equal(ctxA.decisionRefs.length, 1, 'reviewContext loads only approved decision into decisionRefs');
  assert.equal(ctxA.decisionRefs[0].ref, 'D1');
  const promptA = reviewInput(main, ctxA, null);
  assert.ok(promptA.includes('D1'), 'reviewer prompt includes stable decision ref');
  assert.equal(promptA.includes('PRIVATE_PROPOSAL_SHOULD_NOT_LEAK_TO_REVIEWER'), false, 'builder proposals withheld from reviewer');

  const validContradicted = {
    requirements: 'checked', architecture: 'ok', maintainability: 'ok', edgeCases: 'overwrite on duplicate', tests: 'ok', uncertainty: 'low',
    findings: [{ kind: 'requirements', action: 'owner', location: 'src/store.ts:4', evidence: 'Duplicate IDs now overwrite.' }],
    decisionAssessment: [{ card: 42, ref: 'D1', assessment: 'contradicted', effect: 'Replaces the saved route instead of keeping it.', location: 'src/store.ts:4', unavailableReason: null }],
  };
  const validatedA = validateDecisionAssessment(validContradicted, ctxA, main);
  assert.equal(validatedA.length, 1);
  assert.equal(validatedA[0].assessment, 'contradicted');

  const comparedA = compareDecisionAssessment(validatedA, ctxA, []);
  assert.equal(comparedA[0].builderReported, false);
  assert.equal(comparedA[0].unconfirmedFinding, true);

  // Invalid line number beyond EOF must be rejected
  assert.throws(() => validateDecisionAssessment({
    ...validContradicted,
    decisionAssessment: [{ card: 42, ref: 'D1', assessment: 'contradicted', effect: 'Bad line', location: 'src/store.ts:999', unavailableReason: null }],
  }, ctxA, main), /line/i);

  // Missing supplied ref must be rejected
  assert.throws(() => validateDecisionAssessment({ ...validContradicted, decisionAssessment: [] }, ctxA, main), /D1/);

  // Case B: benign helper extraction keeps the duplicate-ID rule
  writeFileSync(join(main, 'src/store.ts'), [
    'export class RouteStore {',
    '  private items = new Map<string, string>();',
    '  private hasRoute(id: string): boolean { return this.items.has(id); }',
    '  save(id: string, data: string): boolean {',
    '    if (this.hasRoute(id)) return false;',
    '    this.items.set(id, data);',
    '    return true;',
    '  }',
    '}',
    '',
  ].join('\n'));
  const treeB = treeOf(main);
  const ctxB = { ...ctxA, tree: treeB };
  const validSupported = {
    requirements: 'checked', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'low',
    findings: [],
    decisionAssessment: [{ card: 42, ref: 'D1', assessment: 'supported', effect: 'The duplicate-ID guard is preserved via hasRoute.', location: 'src/store.ts:5', unavailableReason: null }],
  };
  const validatedB = validateDecisionAssessment(validSupported, ctxB, main);
  assert.equal(validatedB[0].assessment, 'supported');
});

test('Finding 2: private local proposal statements, reasons and amendments never leak into provider prompts or default handover output', async t => {
  const { reviewContext } = await import('../payload/workflow/tools/lib/reviewcontext.mjs');
  const { captureBoardPlanSave, recordLocalAmendment } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
  const { proposeDecision, resolveDecision } = await import('../payload/workflow/tools/lib/history-decisions.mjs');
  const { buildSessionReport } = await import('../payload/workflow/tools/lib/history-diff.mjs');
  const { renderHandoverSummary } = await import('../payload/workflow/tools/lib/history-render.mjs');
  const { main, git } = project(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-priv-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));

  mkdirSync(join(main, 'src'), { recursive: true });
  mkdirSync(join(main, 'workflow', 'specs'), { recursive: true });
  writeFileSync(join(main, 'src/store.ts'), 'export const x = 1;\n');
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.0', repo: 'someone/app' }));
  git('add', '.'); git('commit', '-qm', 'init');

  captureBoardPlanSave(main, {
    home, boardRepo: 'someone/app', cardNumber: 42,
    text: 'Store refactor.\n\n## Decisions\n- Keep saved route on duplicate ID',
    touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
  });
  git('checkout', '-q', '-b', 'priv-a');
  git('config', 'branch.priv-a.card', '42');
  writeFileSync(join(main, 'workflow/specs/priv-a.md'), '# Spec\nStore refactor.\n');
  const sessA = captureSessionStart(main, { home, mainDir: main, worktreeDir: main, topic: 'priv-a', cards: [42] });

  const M_STMT = 'PRIVATE_MARKER_STATEMENT_9911';
  const M_REASON = 'PRIVATE_MARKER_REASON_8822';
  const M_AMEND = 'PRIVATE_MARKER_AMENDMENT_7733';

  const prop = proposeDecision(main, {
    home, mainDir: main, worktreeDir: main, boardRepo: 'someone/app', cardNumber: 42,
    sessionId: sessA.sessionId, statement: M_STMT, reason: M_REASON, location: 'src/store.ts:1', kind: 'departure',
  });
  recordLocalAmendment(main, {
    home, sessionId: sessA.sessionId, boardRepo: 'someone/app', cardNumber: 42,
    text: `Local note: ${M_AMEND}`, paths: ['src/store.ts'],
  });

  // Pending state: default handover must NOT echo private statement/reason/amendment
  const pendingSummary = renderHandoverSummary(buildSessionReport(main, { home, sessionId: sessA.sessionId }));
  assert.equal(pendingSummary.includes(M_STMT), false, 'default handover must not leak private proposal statement');
  assert.equal(pendingSummary.includes(M_REASON), false, 'default handover must not leak private proposal reason');
  assert.equal(pendingSummary.includes(M_AMEND), false, 'default handover must not leak private amendment');

  // Approve the local proposal -> STILL must NOT leak into provider prompt even though approved and sharing planRevisionId!
  resolveDecision(main, {
    home, boardRepo: 'someone/app', cardNumber: 42, decisionId: prop.decision.decisionId,
    sessionId: sessA.sessionId, status: 'approved', reason: 'Local approval',
  });
  writeFileSync(join(main, 'src/store.ts'), 'export const x = 2;\n');
  const ctxA = reviewContext(main, { tree: treeOf(main), base: 'main', home });
  const promptA = reviewInput(main, ctxA, null);
  assert.equal(promptA.includes(M_STMT), false, 'approved local proposal must not leak into external reviewer prompt');
  assert.equal(promptA.includes(M_REASON), false, 'approved local reason must not leak into external reviewer prompt');
  assert.equal(promptA.includes(M_AMEND), false, 'private amendment must not leak into external reviewer prompt');
  assert.ok(ctxA.unavailableLocalDecisions >= 1, 'private approved local decision must be counted as unavailableLocalDecisions');
});

test('Finding 6: supported assessment without location is rejected', async t => {
  const { validateDecisionAssessment } = await import('../payload/workflow/tools/lib/reviewer.mjs');
  const { main, git } = project(t);
  mkdirSync(join(main, 'src'), { recursive: true });
  writeFileSync(join(main, 'src/store.ts'), 'export const x = 1;\n');
  git('add', '.'); git('commit', '-qm', 'init');
  const ctx = {
    base: 'main', tree: treeOf(main), cards: [42],
    decisionRefs: [{ ref: 'D1', cardNumber: 42, decisionId: 'd1', statement: 'Keep saved route', reason: null }],
  };
  assert.throws(() => validateDecisionAssessment({
    requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'low',
    findings: [],
    decisionAssessment: [{ card: 42, ref: 'D1', assessment: 'supported', effect: 'Looks fine', location: null, unavailableReason: 'Cannot access the changed file' }],
  }, ctx, main), /location/i);
});

test('Finding 9: scope change after spending both repairs preserves spent repair count and blocks new repairs on persisting blocker', async () => {
  const { nextStep, recordVerdict } = await import('../payload/workflow/tools/lib/reviewstate.mjs');
  const blocker = { kind: 'missing', action: 'block', location: 'src/a.ts:1', evidence: 'Still missing validation' };
  const owner = { kind: 'requirements', action: 'owner', location: 'src/store.ts:4', evidence: 'Rule changed', decisionRef: 'D1' };
  let state = { history: [], repairs: 0 };
  const ctx1 = { key: 'k1', tree: 't1', scope: 's1', due: true };
  state = recordVerdict(ctx1, state, { findings: [blocker], uncertainty: 'low' }, 1);
  // Repair 1
  const ctx2 = { key: 'k2', tree: 't2', scope: 's1', due: true };
  state = recordVerdict(ctx2, state, { findings: [blocker], uncertainty: 'low' }, 1);
  assert.equal(state.repairs, 1);
  // Repair 2 (limit reached)
  const ctx3 = { key: 'k3', tree: 't3', scope: 's1', due: true };
  state = recordVerdict(ctx3, state, { findings: [blocker, owner], uncertainty: 'low' }, 1);
  assert.equal(state.repairs, 2);
  assert.equal(nextStep(ctx3, state), 'owner');

  // Adopt a new approved plan (scope changes s1 -> s2) -> permits fresh assessment, MUST NOT reset repairs to 0!
  const ctx4 = { key: 'k4', tree: 't4', scope: 's2', due: true };
  assert.equal(nextStep(ctx4, state), 'review');
  state = recordVerdict(ctx4, state, { findings: [blocker], uncertainty: 'low' }, 1);
  assert.equal(state.repairs, 2, 'scope change must preserve spent repair count');
  assert.equal(nextStep(ctx4, state), 'owner', 'persisting blocker at repair limit must stop for owner, not grant new repair');

  // Genuinely corrected candidate (0 blockers) under new scope -> passes ready
  const ctx5 = { key: 'k5', tree: 't5', scope: 's3', due: true };
  state = recordVerdict(ctx5, state, { findings: [], uncertainty: 'low' }, 1);
  assert.equal(nextStep(ctx5, state), 'ready');
});

test('Finding 2 (6.2.1): strips private proposal text from finalized verdicts, legacy saved verdicts, and card-only fallback summaries', async t => {
  const { compareDecisionAssessment } = await import('../payload/workflow/tools/lib/reviewer.mjs');
  const { checkDecisionReadiness, sanitizeReviewEntryForOutput } = await import('../payload/workflow/tools/lib/reviewstate.mjs');
  const { captureBoardPlanSave } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { proposeDecision } = await import('../payload/workflow/tools/lib/history-decisions.mjs');
  const { main, git } = project(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-f2-621-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));

  const SECRET_STMT = 'PRIVATE_PROPOSAL_TEXT_5544';
  const SECRET_REASON = 'PRIVATE_REASON_TEXT_6633';

  // 1. compareDecisionAssessment must NOT attach linkedProposalStatement
  const compared = compareDecisionAssessment(
    [{ card: 42, ref: 'D1', decisionId: 'dec-1', originalStatement: 'Public rule', assessment: 'contradicted', effect: 'Changed', location: 'src/a.ts:1', unavailableReason: null }],
    {},
    [{ decisionId: 'prop-1', supersedesDecisionId: 'dec-1', statement: SECRET_STMT, reason: SECRET_REASON }],
  );
  assert.equal(JSON.stringify(compared).includes(SECRET_STMT), false, 'compared assessment must not contain linkedProposalStatement');
  assert.equal(compared[0].linkedProposalId, 'prop-1');

  // 2. Adversarial: legacy 6.2.1 workflow-review.json containing linkedProposalStatement must be stripped by sanitizer
  const legacyEntry = {
    findings: [],
    decisionAssessment: [{ card: 42, ref: 'D1', assessment: 'contradicted', effect: 'Changed', linkedProposalStatement: 'PRIVATE_LEGACY_MARKER' }],
  };
  const sanitized = sanitizeReviewEntryForOutput(legacyEntry);
  assert.equal(JSON.stringify(sanitized).includes('PRIVATE_LEGACY_MARKER'), false, 'legacy linkedProposalStatement must be stripped before printing');

  // 3. Adversarial: card-only legacy fallback in checkDecisionReadiness must not leak private statement or reason
  mkdirSync(join(main, 'workflow', 'config'), { recursive: true });
  writeFileSync(join(main, 'workflow/config/board.json'), JSON.stringify({ board: { repo: 'someone/app', owner: 'someone', project: 1 } }));
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.1', repo: 'someone/app', board: { repo: 'someone/app' } }));
  git('add', '.'); git('commit', '-qm', 'init');
  captureBoardPlanSave(main, {
    home, boardRepo: 'someone/app', cardNumber: 42,
    text: 'Plan.\n\n## Decisions\n- Keep rule', touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
  });
  git('checkout', '-q', '-b', 'legacy-no-sess');
  git('config', 'branch.legacy-no-sess.card', '42');
  proposeDecision(main, {
    home, mainDir: main, worktreeDir: main, boardRepo: 'someone/app', cardNumber: 42,
    sessionId: null, statement: SECRET_STMT, reason: SECRET_REASON, kind: 'departure',
  });
  const readiness = checkDecisionReadiness(main, { home });
  assert.equal(readiness.ready, false);
  assert.equal(readiness.summaryText.includes(SECRET_STMT), false, 'card-only fallback must not leak private statement');
  assert.equal(readiness.summaryText.includes(SECRET_REASON), false, 'card-only fallback must not leak private reason');
  assert.match(readiness.summaryText, /cairvio board --decision 42 --approve/);
  assert.match(readiness.summaryText, /cairvio history --card 42 --details/);
});

test('Finding 4 (6.2.1): stops when live GitHub board plan differs from active local revision even if uncaptured locally (prose or paths-only)', async t => {
  const { reviewContext } = await import('../payload/workflow/tools/lib/reviewcontext.mjs');
  const { captureBoardPlanSave } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
  const { PLAN_MARK } = await import('../payload/workflow/tools/lib/board.mjs');
  const { main, git } = project(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-f4-621-'));
  const binDir = mkdtempSync(join(tmpdir(), 'kit-f4-gh-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  t.after(() => rmSync(binDir, { recursive: true, force: true, maxRetries: 5 }));

  mkdirSync(join(main, 'src'), { recursive: true });
  mkdirSync(join(main, 'workflow', 'config'), { recursive: true });
  writeFileSync(join(main, 'src/a.ts'), 'export const a = 1;\n');
  writeFileSync(join(main, 'workflow/config/board.json'), JSON.stringify({ board: { repo: 'someone/app', owner: 'someone', project: 1 } }));
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.1', repo: 'someone/app', board: { repo: 'someone/app' } }));
  git('add', '.'); git('commit', '-qm', 'init');

  // Pin approved v1 locally
  captureBoardPlanSave(main, {
    home, boardRepo: 'someone/app', cardNumber: 42,
    text: 'Plan v1.\n\n## Decisions\n- Keep saved route',
    touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-v1',
  });
  git('checkout', '-q', '-b', 'live-drift');
  git('config', 'branch.live-drift.card', '42');
  captureSessionStart(main, { home, mainDir: main, worktreeDir: main, topic: 'live-drift', cards: [42] });

  // Fake gh CLI via WORKFLOW_GH returning an uncaptured live v2 (and later paths-only drift)
  const ghStateFile = join(binDir, 'issue.json');
  const ghScript = join(binDir, 'fake-gh.mjs');
  writeFileSync(ghScript, `import { readFileSync } from 'node:fs'; process.stdout.write(readFileSync(${JSON.stringify(ghStateFile)}, 'utf8'));`);
  const prevGh = process.env.WORKFLOW_GH;
  process.env.WORKFLOW_GH = ghScript;
  t.after(() => { if (prevGh === undefined) delete process.env.WORKFLOW_GH; else process.env.WORKFLOW_GH = prevGh; });

  // 1. Live board returns uncaptured approved v2 (different prose) -> MUST stop, never mix v2 body with v1 D1
  writeFileSync(ghStateFile, JSON.stringify({
    labels: [{ name: 'effort: small' }],
    comments: [{ id: 'c-v2', body: `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\nPlan v2.\n\n## Decisions\n- Replace saved route\n\n**Touches:** \`src/a.ts\`` }],
  }));
  assert.throws(() => reviewContext(main, { home }), /reconcile|differs|plan-adopt/i);

  // 2. Adversarial: same prose, different declared paths only -> MUST stop
  writeFileSync(ghStateFile, JSON.stringify({
    labels: [{ name: 'effort: small' }],
    comments: [{ id: 'c-v2p', body: `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\nPlan v1.\n\n## Decisions\n- Keep saved route\n\n**Touches:** \`src/a.ts\`, \`src/extra.ts\`` }],
  }));
  assert.throws(() => reviewContext(main, { home }), /reconcile|differs|plan-adopt/i);

  // 3. Matching live v1 -> succeeds cleanly
  writeFileSync(ghStateFile, JSON.stringify({
    labels: [{ name: 'effort: small' }],
    comments: [{ id: 'c-v1', body: `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\nPlan v1.\n\n## Decisions\n- Keep saved route\n\n**Touches:** \`src/a.ts\`` }],
  }));
  const okCtx = reviewContext(main, { home });
  assert.equal(okCtx.decisionRefs.length, 1);
  assert.equal(okCtx.decisionRefs[0].statement, 'Keep saved route');
});

test('Finding 4 (6.2.2): unwrapBoardPlan handles mid-body **Touches:** lines without false-positive drift and still catches mid-body path edits', async t => {
  const { reviewContext } = await import('../payload/workflow/tools/lib/reviewcontext.mjs');
  const { captureBoardPlanSave } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
  const { PLAN_MARK } = await import('../payload/workflow/tools/lib/board.mjs');
  const { main, git } = project(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-f4-622-'));
  const binDir = mkdtempSync(join(tmpdir(), 'kit-f4-622-gh-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  t.after(() => rmSync(binDir, { recursive: true, force: true, maxRetries: 5 }));

  mkdirSync(join(main, 'src'), { recursive: true });
  mkdirSync(join(main, 'workflow', 'config'), { recursive: true });
  writeFileSync(join(main, 'src/a.ts'), 'export const a = 1;\n');
  writeFileSync(join(main, 'workflow/config/board.json'), JSON.stringify({ board: { repo: 'someone/app', owner: 'someone', project: 1 } }));
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.2', repo: 'someone/app', board: { repo: 'someone/app' } }));
  git('add', '.'); git('commit', '-qm', 'init');

  const midBodyPlan = [
    'Plan with mid-body touches.',
    '',
    '**Touches:** `src/a.ts`',
    '',
    '## Decisions',
    '- Keep saved route',
  ].join('\n');

  captureBoardPlanSave(main, {
    home, boardRepo: 'someone/app', cardNumber: 42,
    text: midBodyPlan, touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-mid',
  });
  git('checkout', '-q', '-b', 'mid-touches');
  git('config', 'branch.mid-touches.card', '42');
  captureSessionStart(main, { home, mainDir: main, worktreeDir: main, topic: 'mid-touches', cards: [42] });

  const ghStateFile = join(binDir, 'issue.json');
  const ghScript = join(binDir, 'fake-gh.mjs');
  writeFileSync(ghScript, `import { readFileSync } from 'node:fs'; process.stdout.write(readFileSync(${JSON.stringify(ghStateFile)}, 'utf8'));`);
  const prevGh = process.env.WORKFLOW_GH;
  process.env.WORKFLOW_GH = ghScript;
  t.after(() => { if (prevGh === undefined) delete process.env.WORKFLOW_GH; else process.env.WORKFLOW_GH = prevGh; });

  // 1. Exact matching savePlan() output (no trailing **Touches:** appended because mid-body line exists) -> MUST succeed!
  writeFileSync(ghStateFile, JSON.stringify({
    labels: [{ name: 'effort: small' }],
    comments: [{ id: 'c-mid', body: `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\n${midBodyPlan}` }],
  }));
  const okCtx = reviewContext(main, { home });
  assert.equal(okCtx.decisionRefs.length, 1);
  assert.equal(okCtx.decisionRefs[0].statement, 'Keep saved route');

  // 2. Changing one path inside the mid-body **Touches:** line without local capture -> MUST still stop for reconciliation!
  const driftedPlan = midBodyPlan.replace('**Touches:** `src/a.ts`', '**Touches:** `src/a.ts`, `src/b.ts`');
  writeFileSync(ghStateFile, JSON.stringify({
    labels: [{ name: 'effort: small' }],
    comments: [{ id: 'c-mid-2', body: `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\n${driftedPlan}` }],
  }));
  assert.throws(() => reviewContext(main, { home }), /reconcile|differs|plan-adopt/i);
});

test('reviewInput excludes lockfiles and inlines only incremental diff on re-review while still blocking earlier secrets', t => {
  const { main, git } = project(t);
  writeFileSync(join(main, 'a.ts'), 'export const a = 1;\n');
  writeFileSync(join(main, 'b.ts'), 'export const b = 1;\n');
  writeFileSync(join(main, 'package-lock.json'), '{"name":"app","lockfileVersion":3}\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD').toString().trim();

  // Pass 1: change a.ts + noisy package-lock.json
  writeFileSync(join(main, 'a.ts'), `export const a = 2; // FIRST_PASS_CHANGE\n${'// a longer change\n'.repeat(800)}`);
  writeFileSync(join(main, 'package-lock.json'), '{"name":"app","lockfileVersion":3,"noise":"LOCKFILE_NOISE_MARKER"}\n');
  const tree1 = treeOf(main);
  const pass1 = reviewInput(main, { base, tree: tree1, plans: [], security: false }, null);
  assert.ok(pass1.includes('FIRST_PASS_CHANGE'), 'pass 1 must inline code diff');
  assert.equal(pass1.includes('LOCKFILE_NOISE_MARKER'), false, 'lockfile churn must be excluded from inline diff');

  // Pass 2 (re-review): change only b.ts with same scope -> should inline only previous..tree delta, not re-inline base..tree
  writeFileSync(join(main, 'b.ts'), 'export const b = 2; // SECOND_PASS_CHANGE\n');
  const tree2 = treeOf(main);
  const pass2 = reviewInput(main, { base, tree: tree2, scope: 's1', plans: [], security: false }, { tree: tree1, scope: 's1', findings: [] });
  assert.ok(pass2.includes('SECOND_PASS_CHANGE'), 're-review must inline incremental diff');
  assert.equal(pass2.includes('FIRST_PASS_CHANGE'), false, 're-review should not re-inline unchanged first-pass diff');
  assert.ok(pass2.includes(`Full change diff available via: git diff ${base} ${tree2}`));

  // a small one goes along whole, because not every reviewer may run git
  writeFileSync(join(main, 'a.ts'), 'export const a = 2; // FIRST_PASS_CHANGE\n');
  const small1 = treeOf(main);
  writeFileSync(join(main, 'b.ts'), 'export const b = 4;\n');
  const small2 = reviewInput(main, { base, tree: treeOf(main), scope: 's1', plans: [], security: false }, { tree: small1, scope: 's1', findings: [] });
  assert.ok(small2.includes('FIRST_PASS_CHANGE') && small2.includes('export const b = 4'));
  assert.equal(small2.includes('LOCKFILE_NOISE_MARKER'), false);

  // Secret added in pass 1 must STILL be caught on pass 2 even though only incremental diff is inlined
  writeFileSync(join(main, 'a.ts'), 'export const k = "ghp_' + 'a'.repeat(36) + '";\n');
  const treeSecret1 = treeOf(main);
  writeFileSync(join(main, 'b.ts'), 'export const b = 3;\n');
  const treeSecret2 = treeOf(main);
  assert.throws(() => reviewInput(main, { base, tree: treeSecret2, scope: 's1', plans: [], security: false }, { tree: treeSecret1, scope: 's1', findings: [] }), /Possible secret/);
});
