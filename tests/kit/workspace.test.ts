// Multi-repo workspace helpers (workflow/tools/lib/workspace.mjs): linkedRepos, qualified card refs (route#12),
// local link detection, package version drift, and sibling status formatting.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatWorkspaceLines, linkedRepos, localLinkDeps, localLinkLock, packageDrift, parseCardRef, parseWorktrees, resolveChatTargets, siblingStatus } from '../../payload/workflow/tools/lib/workspace.mjs';
import { expandTemplate, hasLauncher, runCustomLauncher } from '../../payload/workflow/tools/lib/launcher.mjs';

describe('linkedRepos and qualified card refs', () => {
  it('resolves shorthand and object project.repos entries and parses local, alias, and full refs', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'kit-ws-'));
    try {
      const app = join(tmp, 'trailsmith');
      const route = join(tmp, 'route-engine');
      mkdirSync(join(route, 'workflow/config'), { recursive: true });
      mkdirSync(app, { recursive: true });
      writeFileSync(join(route, 'package.json'), JSON.stringify({ name: '@me/route-engine', version: '0.3.0' }));
      writeFileSync(join(route, 'workflow/config/board.json'), JSON.stringify({ board: { repo: 'me/route-engine' } }));

      const repos = linkedRepos({
        project: {
          repos: {
            route: '../route-engine',
            place: { path: '../place-engine', repo: 'me/place-engine', package: '@me/place-engine' },
          },
        },
      }, app);
      assert.equal(repos.length, 2);
      assert.equal(repos[0].repo, 'me/route-engine');
      assert.equal(repos[0].pkgName, '@me/route-engine');

      assert.deepEqual(parseCardRef('42', 'me/trailsmith', repos), { number: 42, repo: 'me/trailsmith', alias: null, label: '#42' });
      assert.deepEqual(parseCardRef('#42', 'me/trailsmith', repos), { number: 42, repo: 'me/trailsmith', alias: null, label: '#42' });
      assert.deepEqual(parseCardRef('route#12', 'me/trailsmith', repos), { number: 12, repo: 'me/route-engine', alias: 'route', label: 'route#12' });
      assert.deepEqual(parseCardRef('me/place-engine#7', 'me/trailsmith', repos), { number: 7, repo: 'me/place-engine', alias: 'place', label: 'place#7' });
      assert.equal(parseCardRef('unknown#5', 'me/trailsmith', repos), null);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('localLinkDeps and packageDrift', () => {
  it('detects file: and link: dependencies and version drift against sibling packages', () => {
    const appPinned = { dependencies: { '@me/route-engine': 'github:me/route-engine#v0.2.0', '@me/place-engine': '^1.0.0' } };
    assert.deepEqual(localLinkDeps(appPinned), []);

    const drift = packageDrift(appPinned, { name: '@me/route-engine', version: '0.3.0' }, { repo: 'me/route-engine' });
    assert.equal(drift?.behind, true);
    assert.equal(drift?.localLink, false);
    assert.equal(drift?.next, 'github:me/route-engine#v0.3.0');

    const appLinked = { dependencies: { '@me/route-engine': 'file:../route-engine' }, peerDependencies: { '@me/place-engine': 'link:../place-engine' } };
    assert.deepEqual(localLinkDeps(appLinked), [
      { field: 'dependencies', dep: '@me/route-engine', spec: 'file:../route-engine' },
      { field: 'peerDependencies', dep: '@me/place-engine', spec: 'link:../place-engine' },
    ]);
    assert.deepEqual(localLinkLock({ packages: { '': {}, 'node_modules/@me/route-engine': { link: true, resolved: '../route-engine' }, 'node_modules/ok': { version: '1.0.0' } } }), [
      { dep: 'node_modules/@me/route-engine', spec: '../route-engine' },
    ]);
    const linkedDrift = packageDrift(appLinked, { name: '@me/route-engine', version: '0.3.0' }, { repo: 'me/route-engine' });
    assert.equal(linkedDrift?.localLink, true);
    assert.equal(linkedDrift?.behind, false);
  });
});

describe('siblingStatus and formatWorkspaceLines', () => {
  it('summarizes open worktrees, unpushed commits, package drift, and kit drift locally', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'kit-ws-stat-'));
    try {
      const sibling = join(tmp, 'route-engine');
      mkdirSync(join(sibling, 'workflow'), { recursive: true });
      writeFileSync(join(sibling, 'package.json'), JSON.stringify({ name: '@me/route-engine', version: '0.4.0' }));
      writeFileSync(join(sibling, 'workflow/record'), 'version=4.105.0\n');
      const wt = join(tmp, 'route-engine-elevation');
      const porcelain = `worktree ${sibling}\nbranch refs/heads/main\n\nworktree ${wt}\nbranch refs/heads/elevation\n`;
      assert.equal(parseWorktrees(porcelain, sibling).length, 1);

      const status = siblingStatus(
        { alias: 'route', path: '../route-engine', absPath: sibling, repo: 'me/route-engine', pkgName: '@me/route-engine' },
        {
          appPkg: { dependencies: { '@me/route-engine': '^0.3.0' } },
          appKitVersion: '5.0.0',
          runGit: (_cwd, ...args) => {
            if (args[0] === 'worktree') return porcelain;
            if (args[0] === 'config') return '12';
            if (args[0] === 'rev-list') return '2';
            return '';
          },
        },
      );
      const lines = formatWorkspaceLines([status]);
      assert.equal(lines[0], 'Linked repos');
      assert.match(lines[1], /route:.*1 session \(elevation #12\).*2 unpushed.*version drift.*kit 4\.105\.0/);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('resolveChatTargets and custom launcher', () => {
  it('routes parent and child /work commands and expands custom launcher templates', () => {
    const repos = [{ alias: 'route', path: '../route-engine', absPath: '/ws/route-engine', repo: 'me/route-engine', pkgName: null }];
    assert.deepEqual(resolveChatTargets('/work 10 route#12', '/ws/app', repos), [
      { dir: '/ws/app', alias: null, prompt: '/work 10' },
      { dir: '/ws/route-engine', alias: 'route', prompt: '/work 12' },
    ]);
    assert.equal(hasLauncher({ orchestrator: 'none', launcher: { command: 'my-tool', args: ['{dir}'] } }), true);
    assert.equal(expandTemplate('{dir} {prompt}', { dir: '/ws/route-engine', prompt: '/work 12' }), '/ws/route-engine /work 12');
    const calls: { cmd: unknown; args: unknown; opts: unknown }[] = [];
    const res = runCustomLauncher(
      { command: 'my-tool', args: ['{dir}', '{prompt}'] },
      { dir: '/ws/route-engine', prompt: '/work 12' },
      (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { status: 0, stdout: '', stderr: '' }; },
    );
    assert.equal(res.started, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, 'my-tool');
    assert.deepEqual(calls[0].args, ['/ws/route-engine', '/work 12']);
    assert.equal((calls[0].opts as { cwd?: string })?.cwd, '/ws/route-engine');
  });
});
