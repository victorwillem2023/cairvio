// The throwaway repos the session-script tests run in: a bare "origin" and a clone in the shape of the project (the
// session scripts, a tiny map and check script, a fake `gh` that records its calls), so no test touches the real folders.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { DEFAULTS, readConfig } from '../../payload/workflow/tools/lib/config.mjs';

const WF = existsSync(resolve(import.meta.dirname, '..', 'tools'))
  ? resolve(import.meta.dirname, '..')
  : resolve(import.meta.dirname, '../../payload/workflow');
const SCRIPTS = ['session.mjs', 'session-pr.mjs', 'session-list.mjs', 'session-core.mjs', 'session-paths.mjs', 'session-discard.mjs', 'session-extras.mjs', 'session-live.mjs', 'session-stop.mjs', 'session-game.mjs', 'session-unity.mjs', 'session-data.mjs', 'session-replay.mjs', 'session-adopt.mjs', 'session-claims.mjs', 'schedule.mjs', 'notes.mjs', 'packages.mjs', 'first-save.mjs', 'shell-words.mjs', 'stop-shell.mjs', 'stop-files.mjs'].map((f) => resolve(WF, 'scripts', f));
export const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
export const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const roots: string[] = [];
/** Added to every port these tests use (WORKFLOW_TEST_PORTS): the kit's self-test runs projects side by side, each in its own range,
 *  because a session's --finish stops the server on its port. 10000 by default, so the throwaway sessions (18788 up) never meet
 *  the real ones (8788 to 8999) a project has running while its tests run; WORKFLOW_TEST_PORTS=0 is the real range again. */
export const PORTS = Number(process.env.WORKFLOW_TEST_PORTS ?? 10000);

export interface Repo { root: string; main: string; origin: string; wt: (t: string) => string; env: Record<string, string>; ghLog: string; checkLog: string }

// The project's own map script is replaced by a tiny one: docs/MAP.md lists the .txt files, so two sessions that each add one conflict.
const MAP_SCRIPT = `const {execFileSync}=require('child_process'),fs=require('fs');
const f=execFileSync('git',['ls-files','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\\n').filter(x=>x.endsWith('.txt')).sort();
fs.mkdirSync('docs',{recursive:true});fs.writeFileSync('docs/MAP.md','# map\\n'+f.map(x=>'- '+x+'\\n').join(''));`;
const CHECK_SCRIPT = `if(process.env.CHECK_LOG)require('fs').appendFileSync(process.env.CHECK_LOG,'t');`;
// A fake gh: records every call, answers like a board with the project's columns, and fails like a dead network when GH_FAIL is set.
const FAKE_GH = `const fs=require('fs');const a=process.argv.slice(2);let input='';try{input=fs.readFileSync(0,'utf8')}catch{}
fs.appendFileSync(process.env.GH_LOG,JSON.stringify({args:a,input})+'\\n');
if(process.env.GH_FAIL){console.error('error connecting to api.github.com');process.exit(1)}
const cols=['Backlog','Needs a board or decision','Ready','In progress','Waiting for your check','Done'];
const cmd=a.slice(0,2).join(' ');const out=(o)=>console.log(JSON.stringify(o));
if(cmd==='project field-list')out({fields:[{id:'F',name:'Status',options:cols.map((name,i)=>({id:'o'+i,name}))}]});
else if(cmd==='project view')out({id:'P'});
else if(cmd==='api graphql')out({data:{repository:{issue:{projectItems:{nodes:[{id:'I42',project:{number:1}}]}}}}});
else if(cmd==='issue view')out({number:42,body:process.env.CARD_BODY||'',projectItems:[{status:{name:process.env.CARD_COLUMN||'In progress'}}]});
else out({});`;
export const OPTION = { 'In progress': 'o3', 'Waiting for your check': 'o4', Done: 'o5' };
const LIBS = ['unity.mjs', 'unity-library.mjs', 'pulls.mjs', 'pulls-gitlab.mjs', 'wincmd.mjs', 'endstate.mjs', 'board.mjs', 'board-own.mjs', 'board-error.mjs', 'boardcache.mjs', 'boarduse.mjs', 'cardgraph.mjs', 'branch.mjs', 'gh.mjs', 'shippass.mjs', 'nowindow.mjs', 'hidden.mjs', 'frommain.mjs', 'signoff.mjs', 'folderenv.mjs', 'stopped.mjs', 'sessionfiles.mjs', 'sessioncost.mjs', 'orca.mjs', 'launcher.mjs', 'claims.mjs', 'sessionclaims.mjs', 'scope.mjs', 'glob.mjs', 'config.mjs', 'standalone.mjs', 'jsonlayout.mjs', 'config-defaults.json', 'workspace.mjs', 'release.mjs', 'agents.mjs', 'levels.mjs', 'reviewdue.mjs', 'shipped.mjs', 'secrets.mjs', 'history-id.mjs', 'history-plan.mjs', 'history-store.mjs', 'history-schema.mjs', 'history-mappers.mjs', 'history-sessions-store.mjs', 'history-plans-store.mjs', 'history-decisions-store.mjs', 'history-decisions.mjs', 'history-capture.mjs', 'history-session.mjs', 'session-id.mjs', 'history-diff.mjs', 'history-finish.mjs', 'proof.mjs', 'protect.mjs'];
let baseTemplate: string | null = null;

function sessionConfig(prefix: string) {
  const config = { ...DEFAULTS, ...readConfig() };
  const board = { repo: 'example/app', owner: 'example', ...(config.board ?? {}) };
  return JSON.stringify({ ...config, board, session: { prefix, firstPort: 8788 + PORTS, mainPort: 8787 + PORTS, env: {} } });
}

function buildTemplate(): string {
  const tpl = (realpathSync.native ?? realpathSync)(mkdtempSync(join(tmpdir(), 'session-tpl-')));
  const origin = join(tpl, 'origin.git');
  git(tpl, 'init', '--bare', '-b', 'main', origin);
  const main = join(tpl, 'app');
  git(tpl, 'clone', origin, main);
  git(main, 'checkout', '-b', 'main');
  mkdirSync(join(main, 'workflow', 'scripts'), { recursive: true }); mkdirSync(join(main, 'node_modules'));
  for (const s of SCRIPTS) copyFileSync(s, join(main, 'workflow', 'scripts', basename(s)));
  mkdirSync(join(main, 'workflow', 'tools', 'lib'), { recursive: true });
  copyFileSync(resolve(WF, 'tools', 'models.mjs'), join(main, 'workflow', 'tools', 'models.mjs'));
  for (const lib of ['modelconfig.mjs', 'modelroute.mjs']) {
    copyFileSync(resolve(WF, 'tools', 'lib', lib), join(main, 'workflow', 'tools', 'lib', lib));
  }
  // This fixture isolates Git and board transitions, like its fake gate. The kit tests the real
  // review guard and landing hook together in tests/review-flow.test.mjs on an installed project.
  writeFileSync(join(main, 'workflow/tools/lib/reviewstate.mjs'), 'export function requireReview() {}\n');
  writeFileSync(join(main, 'workflow/tools/pilot.mjs'), 'export function landed() {}\n');
  // the board library and what it imports (a missing one fails every card move in these repos, silently: the board is only a warning)
  for (const lib of LIBS) copyFileSync(resolve(WF, 'tools', 'lib', lib), join(main, 'workflow', 'tools', 'lib', lib));
  // the project's own settings (as one workflow/config.json), with the session folders named app-<topic> whatever the project calls its own
  writeFileSync(join(main, 'workflow/config.json'), sessionConfig('app'));
  writeFileSync(join(main, 'package.json'), JSON.stringify({ scripts: { map: 'node map.cjs', test: 'node check.cjs' } }));
  writeFileSync(join(main, 'map.cjs'), MAP_SCRIPT); writeFileSync(join(main, 'check.cjs'), CHECK_SCRIPT);
  writeFileSync(join(tpl, 'fake-gh.cjs'), FAKE_GH);
  writeFileSync(join(main, '.gitignore'), 'node_modules\n.env\n# waiting specs are local\nworkflow/specs/\n');
  writeFileSync(join(main, 'a.txt'), 'one\n');
  execFileSync('node', ['map.cjs'], { cwd: main });
  git(main, 'add', '-A'); git(main, 'commit', '-m', 'start'); git(main, 'push', '-u', 'origin', 'main');
  process.once('exit', () => { try { rmSync(tpl, { recursive: true, force: true }); } catch { /* best-effort cleanup */ } });
  return tpl;
}

/** A throwaway project with its origin; `prefix` names the session folders (<prefix>-<topic>), as `session.prefix` does in a project. */
export function makeRepo({ prefix = 'app' }: { prefix?: string } = {}): Repo {
  if (!baseTemplate || !existsSync(baseTemplate)) baseTemplate = buildTemplate();
  // a space and a "~" in the path, as in C:\Users\John Smith or a Windows short name (RUNNER~1): paths must survive both
  const root = (realpathSync.native ?? realpathSync)(mkdtempSync(join(tmpdir(), 'session ~')));
  roots.push(root);
  cpSync(baseTemplate, root, { recursive: true });
  const origin = join(root, 'origin.git');
  const main = join(root, 'app');
  const gitConfigPath = join(main, '.git', 'config');
  const gitConfig = readFileSync(gitConfigPath, 'utf8');
  const updatedConfig = gitConfig.replace(
    /(\[remote "origin"\][\s\S]*?\burl\s*=\s*)[^\r\n]+/,
    (_, head: string) => `${head}${origin.replace(/\\/g, '/')}`,
  );
  assert.notEqual(updatedConfig, gitConfig, 'failed to update origin url in .git/config');
  writeFileSync(gitConfigPath, updatedConfig);
  if (prefix !== 'app') {
    writeFileSync(join(main, 'workflow/config.json'), sessionConfig(prefix));
    git(main, 'add', 'workflow/config.json');
    git(main, 'commit', '--amend', '--no-edit');
    git(main, 'push', '--force', 'origin', 'main');
  }
  const ghLog = join(root, 'gh.log'); const checkLog = join(root, 'check.log');
  return { root, main, origin, wt: (t) => join(root, `${prefix}-${t}`), ghLog, checkLog,
    env: { WORKFLOW_GH: join(root, 'fake-gh.cjs'), GH_LOG: ghLog, CHECK_LOG: checkLog, CAIRVIO_HOME: join(root, 'cairvio-home') } };
}
export const run = (r: Repo, ...args: string[]) => {
  try { return { ok: true, out: execFileSync('node', [join(r.main, 'workflow', 'scripts', 'session.mjs'), ...args], { cwd: r.main, env: { ...ENV, ...r.env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { const x = e as { stdout?: string; stderr?: string }; return { ok: false, out: `${x.stdout ?? ''}${x.stderr ?? ''}` }; }
};
/** The same, for a step that must work: a failure fails the test with what the script said (a bare "not ok" told nothing). */
export const ran = (r: Repo, ...args: string[]) => { const x = run(r, ...args); assert.ok(x.ok, x.out || '(the script printed nothing)'); return x; };
export const commitIn = (dir: string, file: string, text: string, msg: string) => { writeFileSync(join(dir, file), text); git(dir, 'add', file); git(dir, 'commit', '-m', msg); };
/** A session's new file, with the file map brought up to date as the project's own gate would. */
export const addFile = (dir: string, file: string, msg: string) => { writeFileSync(join(dir, file), `${file}\n`); execFileSync('node', ['map.cjs'], { cwd: dir }); git(dir, 'add', '-A'); git(dir, 'commit', '-m', msg); };
export const ghCalls = (r: Repo) => (existsSync(r.ghLog) ? readFileSync(r.ghLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { args: string[]; input: string }) : []);
export const ghCmd = (c: { args: string[] }) => c.args.slice(0, 2).join(' ');
export const fileMap = (dir: string) => readFileSync(join(dir, 'docs', 'MAP.md'), 'utf8');
export const originMain = (r: Repo) => git(r.origin, 'rev-parse', 'main');
export const originHas = (r: Repo, file: string) => { try { git(r.origin, 'cat-file', '-e', `main:${file}`); return true; } catch { return false; } };
