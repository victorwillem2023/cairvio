// workflow/scripts/session.mjs with an orchestrator: --adopt makes a worktree someone else made into a session where it is,
// --release lets one go before it is deleted, and with "orchestrator": "orca" a new session's folder is made by Orca (a stand-in
// here) and falls back to the kit's own when Orca cannot. Run in throwaway git repos (workflow/tests/session-repo.ts).
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { ENV, PORTS, commitIn, ghCalls, git, makeRepo, ran, roots, run, type Repo } from './session-repo';
import { asTyped, detectAgent } from '../../payload/workflow/scripts/session-adopt.mjs';
import { planOf } from '../../payload/workflow/scripts/schedule.mjs';

/** The session script run from inside a folder, as an orchestrator's setup script runs it. */
const runIn = (r: Repo, dir: string, args: string[], env: Record<string, string> = {}) => {
  try { return { ok: true, out: execFileSync('node', [join(r.main, 'workflow', 'scripts', 'session.mjs'), ...args], { cwd: dir, env: { ...ENV, ...r.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { const x = e as { stdout?: string; stderr?: string }; return { ok: false, out: `${x.stdout ?? ''}${x.stderr ?? ''}` }; }
};
/** A worktree made without the kit, in a folder of its own choosing (as an orchestrator keeps them). */
const foreign = (r: Repo, branch: string) => { const dir = join(r.root, 'elsewhere', branch); git(r.main, 'worktree', 'add', '-b', branch, dir, 'main'); return dir; };
const portOf = (dir: string) => /^PORT=(\d+)\s*$/m.exec(readFileSync(join(dir, '.env'), 'utf8'))?.[1];

// A stand-in for the orca command: records every call, and makes a worktree the way Orca does: in a folder of its own, on a
// branch it names itself. ORCA_FAIL: it answers like an Orca that is not running.
const FAKE_ORCA = `const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');const a=process.argv.slice(2);
fs.appendFileSync(process.env.ORCA_LOG,JSON.stringify(a)+'\\n');
if(process.env.ORCA_FAIL){console.error('Orca is not running');process.exit(1)}
const val=(f)=>a[a.indexOf(f)+1];const cmd=a.slice(0,2).join(' ');
if(cmd==='repo list')console.log(JSON.stringify({result:{repos:[{id:'r1',path:process.env.ORCA_MAIN}]}}));
else if(cmd==='worktree create'){const dir=path.join(process.env.ORCA_HOME,val('--name'));
execFileSync('git',['worktree','add','-b','orca/'+val('--name'),dir,'origin/main'],{cwd:process.env.ORCA_MAIN,stdio:'ignore'});console.log(JSON.stringify({result:{id:'r1::'+dir}}))}
else console.log('{}');`;
const NO_AGENT_ENV: Record<string, string> = {
  ORCA_ACP_DIRECT_MCP_AGENT: '', ORCA_AGENT_SESSION_ID: '', ANTIGRAVITY_AGENT: '', ANTIGRAVITY_CONVERSATION_ID: '',
  CLAUDECODE: '', CLAUDE_CODE_ENTRYPOINT: '', CODEX_THREAD_ID: '', CODEX_SANDBOX: '', CODEX_CI: '', OPENCODE: '', OPENCODE_CLIENT: '', GEMINI_CLI: '',
};
const withOrca = () => {
  const r = makeRepo();
  writeFileSync(join(r.root, 'fake-orca.cjs'), FAKE_ORCA);
  const at = join(r.main, 'workflow/config.json');
  const config = JSON.parse(readFileSync(at, 'utf8'));
  writeFileSync(at, JSON.stringify({ ...config, session: { ...config.session, orchestrator: 'orca' } }));
  git(r.main, 'add', '-A'); git(r.main, 'commit', '-m', 'orca'); git(r.main, 'push', 'origin', 'main');
  const log = join(r.root, 'orca.log');
  r.env = { ...r.env, ...NO_AGENT_ENV, WORKFLOW_ORCA: join(r.root, 'fake-orca.cjs'), ORCA_LOG: log, ORCA_MAIN: r.main, ORCA_HOME: join(r.root, 'orca-home') };
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as string[]) : []);
  return { r, calls };
};

describe('sessions in folders an orchestrator makes', () => {
  after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

  it('--adopt gives a worktree made elsewhere its own port, the packages and its card, and twice changes nothing', () => {
    const r = makeRepo();
    writeFileSync(join(r.main, '.env'), 'PORT=1\nKEY=kept\n');
    const dir = foreign(r, 'hill-repeats');
    const first = runIn(r, dir, ['--adopt', '--card', '42']);
    assert.ok(first.ok, first.out);
    assert.match(first.out, /Session "hill-repeats" is ready/);
    const port = portOf(dir);
    assert.ok(port && port !== '1', 'a port of its own, not the main folder\'s');
    assert.match(readFileSync(join(dir, '.env'), 'utf8'), /^KEY=kept$/m);
    assert.ok(lstatSync(join(dir, 'node_modules')).isSymbolicLink() || lstatSync(join(dir, 'node_modules')).isDirectory());
    assert.equal(git(r.main, 'config', '--get', 'branch.hill-repeats.card'), '42');
    assert.ok(ghCalls(r).length > 0, 'the board is asked to move the card');
    const moves = ghCalls(r).length;
    const again = runIn(r, dir, ['--adopt', '--card', '42']);
    assert.ok(again.ok, again.out);
    assert.match(again.out, /was ready already/);
    assert.equal(portOf(dir), port);
    assert.equal(ghCalls(r).length, moves, 'the card is not told twice');
  });

  it('an .env an orchestrator copied in from the main folder is written again with the session\'s own port', () => {
    const r = makeRepo();
    writeFileSync(join(r.main, '.env'), 'PORT=1\nKEY=kept\n');
    const dir = foreign(r, 'copied');
    writeFileSync(join(dir, '.env'), 'PORT=1\nKEY=kept\n');
    assert.ok(runIn(r, dir, ['--adopt']).ok);
    const env = readFileSync(join(dir, '.env'), 'utf8');
    assert.equal(env.match(/^PORT=/gm)?.length, 1);
    assert.notEqual(portOf(dir), '1');
  });

  it('an adopted session is listed, served from and finished like any other, wherever its folder is', () => {
    const r = makeRepo();
    const dir = foreign(r, 'far-away');
    assert.ok(runIn(r, dir, ['--adopt', '--card', '42']).ok);
    assert.match(ran(r, '--list').out, /far-away\b.*port \d+.*card #42/);
    commitIn(dir, 'far.txt', 'x\n', 'Far: a file');
    const done = run(r, '--finish', 'far-away', '--no-checks');
    assert.ok(done.ok, done.out);
    assert.equal(git(r.main, 'log', '-1', '--format=%s', 'main'), 'Far: a file');
  });

  it('--adopt does nothing in the main folder and refuses a folder on main or on no branch', () => {
    const r = makeRepo();
    const inMain = runIn(r, r.main, ['--adopt']);
    assert.ok(inMain.ok, inMain.out);
    assert.match(inMain.out, /main folder: nothing to adopt/);
    assert.ok(!existsSync(join(r.main, '.env')));
    const dir = join(r.root, 'elsewhere', 'loose');
    git(r.main, 'worktree', 'add', '--detach', dir, 'main');
    const refused = runIn(r, dir, ['--adopt']);
    assert.ok(!refused.ok);
    assert.match(refused.out, /no branch/);
  });

  it('--release unlinks the packages before the folder is deleted, and the main folder keeps its own', () => {
    const r = makeRepo();
    mkdirSync(join(r.main, 'node_modules', '.bin'), { recursive: true });
    writeFileSync(join(r.main, 'node_modules', '.bin', 'tsc'), 'x');
    const dir = foreign(r, 'going');
    assert.ok(runIn(r, dir, ['--adopt']).ok);
    const out = runIn(r, dir, ['--release']);
    assert.ok(out.ok, out.out);
    assert.ok(!existsSync(join(dir, 'node_modules')), 'the link is gone');
    assert.ok(existsSync(join(r.main, 'node_modules', '.bin', 'tsc')), 'the main folder\'s packages stay');
  });

  it('with "orchestrator": "orca" a new session\'s folder is Orca\'s, on the kit\'s branch name, from the local main', () => {
    const { r, calls } = withOrca();
    commitIn(r.main, 'unpushed.txt', 'x\n', 'a finished feature that is not pushed');
    const made = run(r, 'hill-repeats', '--card', '42', '--start', '/build hill-repeats');
    assert.ok(made.ok, made.out);
    const dir = join(r.root, 'orca-home', 'hill-repeats');
    assert.match(made.out, /orca-home/);
    assert.equal(git(dir, 'branch', '--show-current'), 'hill-repeats');
    assert.ok(existsSync(join(dir, 'unpushed.txt')), 'it starts from the local main, unpushed features included');
    assert.ok(portOf(dir));
    const create = calls().find((c) => c.slice(0, 2).join(' ') === 'worktree create') ?? [];
    assert.deepEqual([create[create.indexOf('--repo') + 1], create[create.indexOf('--setup') + 1]], ['id:r1', 'skip']);
    assert.ok(calls().some((c) => c.includes('--workspace-status') && c.includes('in-progress')), 'Orca is told it is in progress');
    assert.ok(calls().some((c) => c.slice(0, 2).join(' ') === 'reference add' && /\/issues\/42$/.test(c[2]) && c.includes(`path:${dir}`)), 'the card is a link on the session');
    const launch = calls().find((c) => c.slice(0, 2).join(' ') === 'agent launch') ?? [];
    assert.deepEqual([launch[launch.indexOf('--agent') + 1], launch[launch.indexOf('--prompt') + 1]], ['claude', '/build hill-repeats']);
    commitIn(dir, 'h.txt', 'x\n', 'Hills: repeats');
    assert.ok(run(r, '--finish', 'hill-repeats', '--no-checks').ok);
    assert.equal(git(r.main, 'log', '-1', '--format=%s', 'main'), 'Hills: repeats');
    assert.ok(ran(r, '--clean', '--yes').ok);
    assert.ok(!existsSync(dir), 'finished: the folder is taken away, wherever it was');
  });

  it('--chat opens a new chat in the main folder with the current agent in Orca, and says what to run when Orca cannot', () => {
    const { r, calls } = withOrca();
    const out = run(r, '--chat', '/work 131');
    assert.ok(out.ok, out.out);
    const launch = calls().find((c) => c.slice(0, 2).join(' ') === 'agent launch') ?? [];
    assert.deepEqual([launch[launch.indexOf('--agent') + 1], launch[launch.indexOf('--prompt') + 1]], ['claude', '/work 131']);
    assert.match(launch[launch.indexOf('--worktree') + 1], /^path:/);
    assert.ok(!calls().some((c) => c.slice(0, 2).join(' ') === 'worktree create'), 'no session folder: /work makes its own');
    const down = run({ ...r, env: { ...r.env, ORCA_FAIL: '1' } }, '--chat', '/work 131');
    assert.ok(down.ok, down.out);
    assert.match(down.out, /run: claude "\/work 131"/);
  });

  it('--start, --chat and schedule use the currently running agent instead of hardcoded claude, while explicit session.agent with flags still uses a terminal', () => {
    assert.equal(detectAgent({ ORCA_ACP_DIRECT_MCP_AGENT: 'antigravity' }), 'antigravity');
    assert.equal(detectAgent({ ANTIGRAVITY_AGENT: '1' }), 'antigravity');
    assert.equal(detectAgent({ CLAUDECODE: '1' }), 'claude');
    assert.equal(detectAgent({ CODEX_THREAD_ID: 't1' }), 'codex');
    assert.equal(detectAgent({ OPENCODE: '1' }), 'opencode');
    assert.equal(detectAgent({ GEMINI_CLI: '1' }), 'gemini');
    assert.equal(detectAgent({}), null);

    const { r, calls } = withOrca();
    const agyEnv = { ...r.env, ANTIGRAVITY_AGENT: '1', ORCA_ACP_DIRECT_MCP_AGENT: 'antigravity' };
    const started = run({ ...r, env: agyEnv }, 'agy-work', '--start', '/build agy-work');
    assert.ok(started.ok, started.out);
    const startLaunch = calls().find((c) => c.slice(0, 2).join(' ') === 'agent launch' && c.includes('/build agy-work')) ?? [];
    assert.deepEqual([startLaunch[startLaunch.indexOf('--agent') + 1], startLaunch[startLaunch.indexOf('--prompt') + 1]], ['antigravity', '/build agy-work']);

    const chat = run({ ...r, env: agyEnv }, '--chat', '/work 131');
    assert.ok(chat.ok, chat.out);
    const launch = calls().find((c) => c.slice(0, 2).join(' ') === 'agent launch' && c.includes('/work 131')) ?? [];
    assert.deepEqual([launch[launch.indexOf('--agent') + 1], launch[launch.indexOf('--prompt') + 1]], ['antigravity', '/work 131']);

    writeFileSync(join(r.main, 'workflow', 'levels.json'), '{ "phase": "pilot" }');
    const sched = schedule({ ...r, env: agyEnv }, '--on');
    assert.ok(sched.ok, sched.out);
    const auto = calls().find((c) => c.slice(0, 2).join(' ') === 'automations create') ?? [];
    assert.equal(auto[auto.indexOf('--provider') + 1], 'antigravity');

    const ocDown = run({ ...r, env: { ...r.env, OPENCODE: '1', ORCA_FAIL: '1' } }, '--chat', '/work 131');
    assert.ok(ocDown.ok, ocDown.out);
    assert.match(ocDown.out, /run: opencode --prompt "\/work 131"/);

    const at = join(r.main, 'workflow/config.json');
    const cfg = JSON.parse(readFileSync(at, 'utf8'));
    writeFileSync(at, JSON.stringify({ ...cfg, session: { ...cfg.session, agent: '   ' } }));
    const blank = run({ ...r, env: agyEnv }, '--chat', '/work 133');
    assert.ok(blank.ok, blank.out);
    const blankLaunch = calls().find((c) => c.slice(0, 2).join(' ') === 'agent launch' && c.includes('/work 133')) ?? [];
    assert.equal(blankLaunch[blankLaunch.indexOf('--agent') + 1], 'antigravity');

    writeFileSync(at, JSON.stringify({ ...cfg, session: { ...cfg.session, agent: 'claude --model opus' } }));
    const custom = run({ ...r, env: agyEnv }, '--chat', '/work 132');
    assert.ok(custom.ok, custom.out);
    const terminal = calls().find((c) => c.slice(0, 2).join(' ') === 'terminal create') ?? [];
    assert.equal(terminal[terminal.indexOf('--command') + 1], 'claude --model opus "/work 132"');
    const customSched = schedule({ ...r, env: agyEnv }, '--on');
    assert.ok(customSched.ok, customSched.out);
    const customAuto = calls().filter((c) => c.slice(0, 2).join(' ') === 'automations create').at(-1) ?? [];
    assert.equal(customAuto[customAuto.indexOf('--provider') + 1], 'claude');
    assert.ok(customAuto.includes('--extra-agent-args=--model opus'));
  });

  it('--serve opens the link in the session\'s own browser tab in Orca, and --phone as a phone', async () => {
    const { r, calls } = withOrca();
    ran(r, 'screen');
    const dir = join(r.root, 'orca-home', 'screen');
    let port = 8990 + PORTS;
    while (!(await new Promise<boolean>((ok) => { const s = createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true))); s.listen(port, '127.0.0.1'); }))) port++;
    writeFileSync(join(dir, '.env'), readFileSync(join(dir, '.env'), 'utf8').replace(/^PORT=\d+\s*$/m, `PORT=${port}`));
    const pid = join(r.root, 'server.pid');
    writeFileSync(join(dir, 'server.cjs'), `require('fs').writeFileSync(process.argv[2],String(process.pid));require('http').createServer((q,s)=>s.end('ok')).listen(${port},'127.0.0.1');`);
    commitIn(dir, 'package.json', JSON.stringify({ scripts: { dev: `node server.cjs "${pid.replace(/\\/g, '/')}"` } }), 'dev script');
    try {
      const out = run(r, '--serve', 'screen', '--phone');
      assert.ok(out.ok, out.out);
      assert.match(out.out, /Orca: {3}open in the session's own browser tab, as iPhone 12/);
      const tab = calls().find((c) => c.slice(0, 2).join(' ') === 'tab create') ?? [];
      assert.deepEqual([tab[tab.indexOf('--url') + 1], tab[tab.indexOf('--worktree') + 1]], [`http://127.0.0.1:${port}`, `path:${dir}`]);
      assert.ok(calls().some((c) => c.slice(0, 2).join(' ') === 'set device' && c.includes('iPhone 12')));
    } finally { try { process.kill(Number(readFileSync(pid, 'utf8'))); } catch { /* not started */ } }
  });

  it('an Orca that does not answer is one warning line: the folder is made next to the main one', () => {
    const { r } = withOrca();
    r.env = { ...r.env, ORCA_FAIL: '1' };
    const made = run(r, 'no-orca');
    assert.ok(made.ok, made.out);
    assert.equal(made.out.match(/Orca warning:/g)?.length, 1);
    assert.ok(existsSync(r.wt('no-orca')));
    assert.equal(git(r.wt('no-orca'), 'branch', '--show-current'), 'no-orca');
  });

  it('--connect orca writes the setting, shows the project\'s other worktrees in Orca and tells it each session\'s card', () => {
    const { r, calls } = withOrca();
    const at = join(r.main, 'workflow/config.json');
    writeFileSync(at, readFileSync(at, 'utf8').replace('"orchestrator":"orca"', '"orchestrator":"none"'));
    assert.ok(runIn(r, r.main, ['old-one', '--card', '42']).ok);
    const out = run(r, '--connect', 'orca');
    assert.ok(out.ok, out.out);
    assert.match(readFileSync(at, 'utf8'), /"orchestrator":\s*"orca"/);
    assert.ok(calls().some((c) => c.includes('--external-worktree-visibility') && c.includes('show')));
    assert.ok(calls().some((c) => c.includes(`path:${r.wt('old-one')}`) && c.some((x) => /card #42/.test(x))));
    assert.match(out.out, /shows its 1 open session: old-one/);
  });

  /** `npm run schedule` in the main folder, as the owner runs it. */
  const schedule = (r: Repo, ...args: string[]) => {
    try { return { ok: true, out: execFileSync('node', [join(r.main, 'workflow', 'scripts', 'schedule.mjs'), ...args], { cwd: r.main, env: { ...ENV, ...r.env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
    catch (e) { const x = e as { stdout?: string; stderr?: string }; return { ok: false, out: `${x.stdout ?? ''}${x.stderr ?? ''}` }; }
  };

  it('the weekly runs are off in a prototype: nothing is asked of Orca', () => {
    const { r, calls } = withOrca();
    writeFileSync(join(r.main, 'workflow', 'levels.json'), '{ "phase": "prototype" }');
    const out = schedule(r, '--on');
    assert.ok(out.ok, out.out);
    assert.match(out.out, /^Scheduled runs: off, the project is a prototype/);
    assert.equal(calls().length, 0);
  });

  it('from pilot on --on makes them in Orca: a chat in the main folder each, and only for a command the project has', () => {
    const { r, calls } = withOrca();
    writeFileSync(join(r.main, 'workflow', 'levels.json'), '{ "phase": "pilot" }');
    mkdirSync(join(r.main, '.claude', 'skills', 'retro'), { recursive: true });
    const shown = schedule(r);
    assert.ok(shown.ok, shown.out);
    assert.match(shown.out, /app: retro .*not in Orca yet/);
    assert.ok(!calls().some((c) => c[1] === 'create'), 'without --on nothing is made');
    const out = schedule(r, '--on');
    assert.ok(out.ok, out.out);
    const made = calls().filter((c) => c.slice(0, 2).join(' ') === 'automations create');
    assert.deepEqual(made.map((c) => c[c.indexOf('--name') + 1]), ['app: retro', 'app: updates'], 'no /secops here, so no security run');
    assert.deepEqual([made[0][made[0].indexOf('--prompt') + 1], made[0][made[0].indexOf('--provider') + 1], made[0][made[0].indexOf('--workspace') + 1]], ['/retro', 'claude', `path:${r.main}`]);
  });

  it('what is scheduled: the project\'s own list, none with "schedule": false, none without the orchestrator', () => {
    const has = () => true;
    const orcaOn = (schedule?: unknown) => ({ session: { orchestrator: 'orca', ...(schedule === undefined ? {} : { schedule }) } });
    assert.equal(planOf({ config: orcaOn(), levels: '{ "phase": "production" }', hasSkill: has, project: 'app' }).runs.length, 3);
    assert.deepEqual(planOf({ config: orcaOn([{ name: 'tidy', trigger: 'weekly', time: '09:00', prompt: '/tidy' }]), levels: '{ "phase": "pilot" }', hasSkill: has, project: 'app' }),
      { off: '', runs: [{ name: 'app: tidy', trigger: 'weekly', time: '09:00', prompt: '/tidy' }] });
    assert.match(planOf({ config: orcaOn(false), levels: '{ "phase": "pilot" }', hasSkill: has, project: 'app' }).off, /"schedule": false/);
    assert.match(planOf({ config: { session: {} }, levels: '{ "phase": "pilot" }', hasSkill: has, project: 'app' }).off, /"orchestrator": "orca"/);
    assert.match(planOf({ config: orcaOn(), levels: null, hasSkill: has, project: 'app' }).off, /prototype/);
  });

  it('a prompt Git Bash made into a path in its own folder is given back as typed', () => {
    const root = 'C:/Program Files/Git/';
    assert.equal(asTyped('C:/Program Files/Git/work 864 862', root), '/work 864 862');
    assert.equal(asTyped('c:/program files/git/build hill-repeats', 'C:\\Program Files\\Git'), '/build hill-repeats');
    assert.equal(asTyped('/work 864', root), '/work 864');
    assert.equal(asTyped('C:/Users/me/notes.md', root), 'C:/Users/me/notes.md');
    // without a root given: Git Bash's own, wherever Git is installed; outside Git Bash nothing changes
    const own = process.platform === 'win32' && process.env.MSYSTEM ? execFileSync('cygpath', ['-m', '/'], { encoding: 'utf8' }).trim().replace(/\/?$/, '/') : '';
    if (own) assert.equal(asTyped(`${own}work 864`), '/work 864');
    else assert.equal(asTyped('C:/Program Files/Git/work'), 'C:/Program Files/Git/work');
  });
});
