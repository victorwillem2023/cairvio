import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { COMMANDS, resolveCommand } from '../src/commands.mjs';
import { runtimeRoot, version } from '../src/project.mjs';
import { readSkill, renderSkillText } from '../src/skills.mjs';
import { sayWith } from '../payload/workflow/tools/lib/standalone.mjs';
import { claimOf, settledFiles } from '../payload/workflow/tools/lib/claims.mjs';
import { blockMakers, phaseBlock } from '../payload/workflow/tools/lib/docblocks.mjs';
import { extendsProblems } from '../payload/workflow/tools/lib/extends.mjs';
import { archLine, proposalText } from '../payload/workflow/tools/lib/proposals.mjs';
import { shortLine } from '../payload/workflow/tools/lib/updates.mjs';
import { linkedRepos, siblingStatus } from '../payload/workflow/tools/lib/workspace.mjs';
import { editVerdict } from '../payload/workflow/scripts/stop-points.mjs';
import { firstWhy } from '../payload/workflow/tools/lib/hookcheck.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

const baseDoc = {
  schemaVersion: 1,
  version,
  profile: 'solo',
  language: 'typescript',
  modules: [],
  repo: 'example/fixture',
  board: { project: 1, owner: 'example', repo: 'example/fixture' },
  commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
};

function makeRepo(t, docOverrides = {}) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-wiring-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig'), CAIRVIO_HOME: join(temp, 'home') };
  delete env.CI;
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const cli = (cwd, ...args) => spawnSync(process.execPath, [bin, ...args], { cwd, env, windowsHide: true, encoding: 'utf8' });
  const ok = (cwd, ...args) => {
    const r = cli(cwd, ...args);
    assert.equal(r.status, 0, `cairvio ${args.join(' ')} failed (${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
    return r.stdout;
  };
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, 'tests'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'config', 'user.name', 'Fixture');
  git(repo, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ ...baseDoc, ...docOverrides }, null, 2) + '\n');
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', type: 'module' }, null, 2) + '\n');
  writeFileSync(join(repo, 'src/value.ts'), 'export const value = 1;\n');
  writeFileSync(join(repo, 'tests/value.test.ts'), "import { value } from '../src/value';\nconsole.log(value);\n");
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, repo, env, git, cli, ok };
}

test('standalone gate warns about missing local push guard and detects stale app map via runtime worksheet.mjs', t => {
  const { repo, git, ok } = makeRepo(t, { modules: ['map'] });
  mkdirSync(join(repo, 'docs/flow'), { recursive: true });
  writeFileSync(
    join(repo, 'docs/flow/map.js'),
    'window.FLOW = { groups: [{ name: "Core", stages: [{ id: "val", name: "Value", src: "src/value.ts", tree: [{ t: "Read value", f: "src/value.ts", s: "built" }] }] }] };\n',
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'add map');

  // Missing push guard in standalone mode must emit advice (not exit early because workflow/tools/protect.mjs is absent)
  const beforeProtect = ok(repo, 'gate');
  assert.match(beforeProtect, /the push guard is not on this computer.*cairvio protect --local/);

  // Installing the local guard clears the advice
  ok(repo, 'protect', '--local');
  const afterProtect = ok(repo, 'gate', '--fresh');
  assert.doesNotMatch(afterProtect, /the push guard is not on this computer/);

  // Changing code named by docs/flow/map.js without updating map.js triggers stale app-map advice in standalone
  writeFileSync(join(repo, 'src/value.ts'), 'export const value = 2;\n');
  const gateOut = ok(repo, 'gate');
  assert.match(gateOut, /advice: src\/value\.ts changed and docs\/flow\/map\.js did not/);
});

test('standalone health checks real stop-point wiring and counts unrecorded baseline items via cairvio gate --unrecorded', t => {
  const { repo, ok } = makeRepo(t, { agents: ['claude'] });

  // Without synced .claude/settings.json, health must warn loudly instead of claiming "stop points: start"
  const missingHooks = ok(repo, 'health', '--offline');
  assert.match(missingHooks, /THE STOP POINTS ARE NOT WIRED/);

  // After syncing hooks, health reports "stop points ... start" and counts unrecorded items via standalone gate
  ok(repo, 'harness', '--sync');
  const wired = ok(repo, 'health', '--offline');
  assert.match(wired, /stop points\s+start/);
  assert.doesNotMatch(wired, /THE STOP POINTS/);
  assert.doesNotMatch(wired, /not counted \(/);
});

test('standalone pilot.landed captures health snapshot via standalone CLI', t => {
  const { repo, env, git } = makeRepo(t);
  const gitCommon = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  writeFileSync(
    join(gitCommon, 'workflow-shipped.jsonl'),
    JSON.stringify({ at: new Date().toISOString(), topic: 'demo', cards: [1], files: ['src/value.ts'], quality: { files: 1 } }) + '\n',
  );
  const probe = `
    import { createContext, readProject } from ${JSON.stringify(new URL('../src/project.mjs', import.meta.url).href)};
    import { bind } from ${JSON.stringify(new URL('../src/runtime.mjs', import.meta.url).href)};
    import { landed } from ${JSON.stringify(new URL('../payload/workflow/tools/pilot.mjs', import.meta.url).href)};
    const repo = process.argv[1];
    process.chdir(repo);
    bind(createContext(repo), readProject(repo));
    landed(repo, 'demo', false);
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', probe, repo], { cwd: repo, env, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /Structural snapshot unavailable/);
  const saved = JSON.parse(readFileSync(join(gitCommon, 'workflow-shipped.jsonl'), 'utf8').trim());
  assert.ok(saved.quality.snapshot && typeof saved.quality.snapshot.long === 'number', JSON.stringify(saved));
});

test('standalone flows.mapKinds, board cardPlaces and troubleMap resolve runtime worksheet.mjs and picture.mjs', t => {
  const { temp, repo, env, git, ok } = makeRepo(t, { modules: ['map'] });
  mkdirSync(join(repo, 'docs/flow'), { recursive: true });
  writeFileSync(
    join(repo, 'docs/flow/map.js'),
    'window.FLOW = { kinds: { core: ["val"] }, groups: [{ name: "Core", stages: [{ id: "val", name: "Value", src: "src/value.ts", tree: [{ t: "Check #12", f: "src/value.ts", s: "gap" }] }] }] };\n',
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'add map');

  // 1. flows.mapKinds resolves runtime worksheet.mjs when bound in standalone mode
  const probe = `
    import { createContext, readProject } from ${JSON.stringify(new URL('../src/project.mjs', import.meta.url).href)};
    import { bind } from ${JSON.stringify(new URL('../src/runtime.mjs', import.meta.url).href)};
    import { mapKinds } from ${JSON.stringify(new URL('../payload/workflow/tools/lib/flows.mjs', import.meta.url).href)};
    const repo = process.argv[1];
    process.chdir(repo);
    bind(createContext(repo), readProject(repo));
    console.log(JSON.stringify(await mapKinds(repo)));
  `;
  const pr = spawnSync(process.execPath, ['--input-type=module', '-e', probe, repo], { cwd: repo, env, encoding: 'utf8', windowsHide: true });
  assert.equal(pr.status, 0, pr.stderr);
  const kinds = JSON.parse(pr.stdout.trim());
  assert.deepEqual(kinds.kinds, { core: ['val'] });
  assert.deepEqual(kinds.partFiles.val, ['src/value.ts', 'src/value.ts']);

  // 2. board --show --spots invokes standalone picture --trouble when a file is flagged (import circle in baseline)
  mkdirSync(join(repo, '.cairvio'), { recursive: true });
  writeFileSync(join(repo, '.cairvio/baseline.json'), JSON.stringify({ cycles: [['src/value.ts', 'src/other.ts']] }, null, 2) + '\n');
  const gitCommon = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const recent = new Date().toISOString();
  writeFileSync(
    join(gitCommon, 'workflow-shipped.jsonl'),
    [1, 2, 3, 4].map((n) => JSON.stringify({ at: recent, topic: `fix-${n}`, type: 'bug', cards: [n], files: ['src/value.ts'], areas: ['area: Core'] })).join('\n') + '\n',
  );
  env.WORKFLOW_GH = join(temp, 'mock-gh.mjs');
  writeFileSync(env.WORKFLOW_GH, `
    const args = process.argv.slice(2);
    if (args[0] === 'issue' && args[1] === 'view') {
      console.log(JSON.stringify({
        number: 12,
        title: 'Adjust value',
        state: 'OPEN',
        body: 'Touches: src/value.ts',
        url: 'https://github.com/example/fixture/issues/12',
        labels: [{ name: 'feature' }, { name: 'area: Core' }],
        comments: [],
        projectItems: [{ status: { name: 'Ready' } }],
      }));
      process.exit(0);
    }
    if (args[0] === 'project' && args[1] === 'item-list') {
      console.log(JSON.stringify({ items: [{ id: '1', status: 'Ready', content: { type: 'Issue', number: 12, title: 'Adjust value', body: 'Touches: src/value.ts', url: 'https://github.com/example/fixture/issues/12' }, labels: ['feature', 'area: Core'] }] }));
      process.exit(0);
    }
    console.log('[]');
  `);
  const showOut = ok(repo, 'board', '--show', '12', '--spots');
  assert.match(showOut, /figure:/);
  assert.doesNotMatch(showOut, /could not be drawn/);
});

test('standalone session-live cleans .cairvio/specs review file and draws handover figure via standalone picture', t => {
  const { temp, repo, git, ok } = makeRepo(t);
  mkdirSync(join(repo, '.cairvio'), { recursive: true });
  writeFileSync(join(repo, '.cairvio/levels.json'), JSON.stringify({ phase: 'prototype' }) + '\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'add prototype levels');
  const wt = join(temp, 'app-demo');
  git(repo, 'worktree', 'add', '-q', '-b', 'demo', wt, 'main');
  mkdirSync(join(wt, '.cairvio/specs'), { recursive: true });
  writeFileSync(join(wt, '.cairvio/specs/demo.review.txt'), 'old findings\n');
  writeFileSync(join(wt, 'README.md'), 'docs change\n');
  git(wt, 'add', 'README.md');
  git(wt, 'commit', '-qm', 'Docs: demo');
  ok(wt, 'gate');
  ok(wt, 'review');

  const out = ok(repo, 'session', '--handover', 'demo');
  assert.equal(existsSync(join(wt, '.cairvio/specs/demo.review.txt')), false, '.cairvio/specs/demo.review.txt should be cleaned on handover');
  assert.match(out, /figure:/);
  assert.doesNotMatch(out, /could not be drawn/);
});

test('standalone walk reads .cairvio/levels.json and ui-loop-launch creates a standalone session worktree', t => {
  const { repo, env, git } = makeRepo(t, { modules: ['ui'] });
  mkdirSync(join(repo, '.cairvio'), { recursive: true });
  const loaderUrl = pathToFileURL(join(runtimeRoot, 'src/module-loader.mjs')).href;
  const walkScript = join(runtimeRoot, 'modules/ui/payload/workflow/scripts/walk.mjs');
  const runWalkOn = () => {
    const r = spawnSync(process.execPath, ['--import', loaderUrl, walkScript, '--on'], {
      cwd: repo,
      env: { ...env, CAIRVIO_RUNTIME_ROOT: runtimeRoot, CAIRVIO_PROJECT_ROOT: repo },
      encoding: 'utf8',
      windowsHide: true,
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };

  writeFileSync(join(repo, '.cairvio/levels.json'), JSON.stringify({ phase: 'prototype' }) + '\n');
  assert.match(runWalkOn(), /only the critical ones in a prototype \(\.cairvio\/levels\.json\)/);

  writeFileSync(join(repo, '.cairvio/levels.json'), JSON.stringify({ phase: 'pilot' }) + '\n');
  assert.match(runWalkOn(), /^walks: on\r?\n?$/);

  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'commit levels');

  // ensureUiWorktree must create and then reuse a worktree via standalone cairvio session (no workflow/scripts/session.mjs in repo)
  assert.equal(existsSync(join(repo, 'workflow/scripts/session.mjs')), false);
  const launchUrl = pathToFileURL(join(runtimeRoot, 'modules/ui/payload/workflow/scripts/ui-loop-launch.mjs')).href;
  const probe = `
    import { ensureUiWorktree } from ${JSON.stringify(launchUrl)};
    const repo = process.argv[1];
    const created = ensureUiWorktree(repo, { worker: true });
    const reused = ensureUiWorktree(repo, { worker: true });
    console.log(JSON.stringify({ created, reused }));
  `;
  const r = spawnSync(process.execPath, ['--import', loaderUrl, '--input-type=module', '-e', probe, repo], {
    cwd: repo,
    env: { ...env, CAIRVIO_RUNTIME_ROOT: runtimeRoot, CAIRVIO_PROJECT_ROOT: repo },
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr);
  const { created, reused } = JSON.parse(r.stdout.trim());
  assert.equal(created.created, true, created.error ?? 'expected standalone ui-loop worktree creation');
  assert.equal(created.branch, 'ui-loop');
  assert.equal(existsSync(created.cwd), true);
  t.after(() => {
    try { git(repo, 'worktree', 'remove', '--force', created.cwd); } catch { /* cleanup */ }
  });
  assert.equal(reused.reused, true);
  assert.equal(reused.branch, 'ui-loop');
});

test('claims settledFiles, workspace sibling cairvio.json detection, and sessioncost --by-kit work in standalone', t => {
  const { temp, repo, git, ok } = makeRepo(t);

  // claims.settledFiles includes .cairvio/specs/** alongside workflow/specs/**
  const settled = settledFiles({});
  assert.ok(settled.includes('.cairvio/specs/**'));
  assert.ok(settled.includes('workflow/specs/**'));
  assert.deepEqual(claimOf({ changed: ['.cairvio/specs/foo.md', 'workflow/specs/bar.md', 'src/value.ts'] }, settled), ['src/value.ts']);

  // workspace detects sibling cairvio.json board repo and version
  const sibling = join(temp, 'sibling-pkg');
  mkdirSync(sibling, { recursive: true });
  writeFileSync(join(sibling, 'package.json'), JSON.stringify({ name: '@me/sibling', version: '0.2.0' }));
  writeFileSync(join(sibling, 'cairvio.json'), JSON.stringify({ version: '6.9.0', board: { repo: 'me/sibling' } }));
  const repos = linkedRepos({ project: { repos: { sib: '../sibling-pkg' } } }, repo);
  assert.equal(repos.length, 1);
  assert.equal(repos[0].repo, 'me/sibling');
  const st = siblingStatus(repos[0], { appPkg: {}, appKitVersion: version, runGit: () => '' });
  assert.equal(st.kitVersion, '6.9.0');
  assert.equal(st.kitBehind, st.kitVersion !== version);

  // sessioncost --by-kit runs cleanly on standalone cairvio.json version history
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ ...baseDoc, version }, null, 2) + '\n');
  git(repo, 'add', 'cairvio.json');
  const costOut = ok(repo, 'cost', '--by-kit');
  assert.match(costOut, /By kit version:/);
});

test('mode-aware strings render standalone commands/paths without leaks and stop-points names cairvio stop-points', t => {
  sayWith(renderSkillText);
  t.after(() => sayWith((text) => text));

  const phase = phaseBlock(null, {});
  assert.match(phase, /\.cairvio\/levels\.json/);
  assert.match(phase, /cairvio levels/);
  assert.doesNotMatch(phase, /workflow\/|npm run/);

  const makers = blockMakers({ config: {} });
  for (const key of ['layers', 'sensitive', 'egress', 'iprules', 'naming']) {
    const out = makers[key]();
    assert.match(out, /cairvio\.json/, key);
    assert.doesNotMatch(out, /workflow\//, key);
  }

  const arch = archLine({ map: { list: [] }, proposals: [{ number: 1, state: 'waiting' }], today: '2026-12-26' });
  assert.match(arch, /cairvio arch --proposals/);
  assert.doesNotMatch(arch, /npm run arch/);
  assert.match(proposalText({ number: 1, title: 'x', day: '2026-12-26', map: { list: [] } }), /cairvio\.json/);

  const upd = shortLine([{ verdict: 'take', updates: [] }], []);
  assert.match(upd, /\(cairvio updates\)/);
  assert.doesNotMatch(upd, /npm run updates/);

  const ext = extendsProblems([['demo.md', '# Spec\nExtends: nope\nOwner approval: approved on 2026-12-01\n']], { seams: [{ name: 'sport' }] });
  assert.equal(ext.fails.length, 1);
  assert.match(ext.fails[0], /\.cairvio\/specs\/demo\.md/);
  assert.match(ext.fails[0], /cairvio skill show spec/);
  assert.doesNotMatch(ext.fails[0], /workflow\/|\.claude\/skills\//);

  // stop-points keeps identical refusals while naming cairvio stop-points in standalone mode
  const noteRefusal = editVerdict('/repo', '/repo/.git/workflow-said.json', { standalone: true });
  assert.match(noteRefusal, /^Refused:/);
  assert.match(noteRefusal, /\(cairvio stop-points\)$/);
  const sibRefusal = editVerdict('/repo', '/repo-other/src/a.ts', {
    standalone: true,
    worktree: '/repo-mine',
    worktrees: ['/repo', '/repo-mine', '/repo-other'],
  });
  assert.match(sibRefusal, /^Refused:/);
  assert.match(sibRefusal, /\(cairvio stop-points\)$/);
});

test('bogus cairvio notes command is removed and spec/SKILL.md re-links spec/when.md', t => {
  assert.equal(COMMANDS.has('notes'), false);
  assert.equal(resolveCommand(['notes']).spec, null);
  const { repo, cli } = makeRepo(t);
  const notesRes = cli(repo, 'notes');
  assert.notEqual(notesRes.status, 0);
  assert.match(notesRes.stderr, /Unsupported command "notes"/i);

  const rawSpec = readFileSync(join(runtimeRoot, 'payload/.claude/skills/spec/SKILL.md'), 'utf8');
  assert.match(rawSpec, /\.claude\/skills\/spec\/when\.md/);
  const renderedSpec = readSkill(runtimeRoot, 'spec');
  assert.match(renderedSpec, /cairvio skill show spec --file when\.md/);
  const renderedWhen = readSkill(runtimeRoot, 'spec', 'when.md');
  assert.match(renderedWhen, /Stored data/);
  assert.match(renderedWhen, /Who may do it/);
  assert.match(renderedWhen, /four states/);
  assert.match(renderedWhen, /Work packages/);
});

test('ui-loop-launch sessionCommand falls through stale CAIRVIO_RUNTIME_ROOT and uses cmd.exe on Windows PATH fallback; hookcheck firstWhy handles empty stderr', t => {
  const { repo, env } = makeRepo(t, { modules: ['ui'] });
  const loaderUrl = pathToFileURL(join(runtimeRoot, 'src/module-loader.mjs')).href;
  const launchUrl = pathToFileURL(join(runtimeRoot, 'modules/ui/payload/workflow/scripts/ui-loop-launch.mjs')).href;
  const probe = `
    import { sessionCommand } from ${JSON.stringify(launchUrl)};
    const repo = process.argv[1];
    const stale = sessionCommand(repo, { cliBin: '/no/such/cli.mjs', runtimeRoot: '/no/such/runtime' });
    const winFallback = sessionCommand(repo, { cliBin: '/no/such/cli.mjs', runtimeRoot: '/no/such/runtime', fallbackBin: '/no/such/fallback.mjs', win: true });
    const posixFallback = sessionCommand(repo, { cliBin: '/no/such/cli.mjs', runtimeRoot: '/no/such/runtime', fallbackBin: '/no/such/fallback.mjs', win: false });
    console.log(JSON.stringify({ stale, winFallback, posixFallback }));
  `;
  const r = spawnSync(process.execPath, ['--import', loaderUrl, '--input-type=module', '-e', probe, repo], {
    cwd: repo,
    env,
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr);
  const { stale, winFallback, posixFallback } = JSON.parse(r.stdout.trim());
  assert.equal(stale.bin, process.execPath);
  assert.equal(stale.args[0], bin);
  assert.equal(stale.args[1], 'session');
  assert.deepEqual(winFallback, { bin: 'cmd.exe', args: ['/d', '/s', '/c', 'cairvio', 'session'] });
  assert.deepEqual(posixFallback, { bin: 'cairvio', args: ['session'] });

  assert.equal(firstWhy({ stderr: '', stdout: '', error: { message: 'ETIMEDOUT' } }), 'ETIMEDOUT');
  assert.equal(firstWhy({ stderr: '   \n', stdout: 'hook timed out\nsecond line' }), 'hook timed out');
  assert.equal(firstWhy({ stderr: '', stdout: '' }), 'no output');
  assert.equal(firstWhy({ stderr: 'note\nError: cannot load' }), 'Error: cannot load');
});
