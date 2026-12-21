// Exercise the installed review contract and local post-merge pilot without calling a model or a board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { reviewDue } from '../payload/workflow/tools/lib/reviewdue.mjs';
import { parseVerdict, reviewInput, reviewTarget, reviewerCommand } from '../payload/workflow/tools/lib/reviewer.mjs';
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
  const empty = mkdtempSync(join(tmpdir(),'kit-no-models-'));
  t.after(() => rmSync(empty,{recursive:true,force:true,maxRetries:5}));
  assert.throws(() => reviewTarget(empty),/models\.json/);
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
