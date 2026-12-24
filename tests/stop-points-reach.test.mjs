// What reaches a guarded file or another session's folder in another way than by its plain name, and what only looks like it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { deniedShell, needsWord, ownersOnly, siblingShell } from '../payload/workflow/scripts/stop-shell.mjs';

const top = join(tmpdir(), 'made-up'), folder = (name) => join(top, name);
const worktrees = ['app', 'app-one', 'app-two'].map(folder);
const other = (c) => siblingShell(c, { main: folder('app'), worktree: folder('app-one'), worktrees });
const guard = (c) => ownersOnly(c, { cwd: folder('app-one'), roots: worktrees });
const all = (check, refused, fine) => {
  for (const c of refused) assert.ok(check(c), `should be refused: ${c}`);
  for (const c of fine) assert.equal(check(c), null, `should pass: ${c}`);
};

test("another session's folder isn't cleaned up with your own", () => all(other, [
  'rm -rf ../app-*', 'rm -rf ../*', 'rm -rf ..', 'rmdir ../app-two', 'ri ../app-two/a', 'bash -c "rm -rf ../app-two"', 'rm -rf ../{app-two,x}',
  'env A=1 rm -rf ../app-two', 'cd .. && rm -rf app-t*', 'echo x >| ../app-two/a',
], [
  'rm -rf dist/* dist/.*', 'rm -rf *', 'rm -rf ../app-one/*', 'ls ../app-*', 'cat ../app-two/a > b', 'bash -c "ls ../app-two"',
  "cat > notes.md <<'EOF'\ncd ../app-two\nEOF\nrm -f old.txt", 'mv out.zip ..', 'cd .. && mv a.zip .', 'mv -t .. a',
]));

test('the hook files are held through another shell and against a copy over them', () => all(guard, [
  'bash -c "rm -rf .claude"', 'sh -c "cd .claude && rm settings.json"', 'eval "rm -rf .claude"', 'powershell -Command "Remove-Item .claude -Recurse"',
  'cmd /c del .claude\\settings.json', 'cp -r /tmp/x/.claude .', 'cp /tmp/x/* .claude/', 'cp -r /tmp/x/. .claude', 'rm -rf {.claude,x}',
  'echo {} >|.claude/settings.json', 'curl -o .claude/settings.json http://localhost/x', 'timeout 5 rm -rf .claude', 'Remove-Item -LiteralPath:.claude',
], [
  'cp -r starter/. .', 'cp -r .claude /tmp/backup/', 'cp skills/*.md .claude/', 'bash -c "ls .claude"', 'curl -o out.json http://localhost/x',
  'timeout 60 npm test', "cat > setup.md <<'EOF'\ncd .claude\nrm settings.json\nEOF",
]));

test('a push is seen between backticks, and not in a message', () => {
  for (const c of ['x=`git push`', '`git push`', "git commit -m 'a'; git push", "cat > x.sh <<'EOF'\ngit push\nEOF\nbash x.sh", "cat <<'EOF' | bash\ngit push\nEOF"]) assert.equal(needsWord(c), 'push', c);
  for (const run of ['/tmp/x.sh', '"./x.sh"', "'bash' x.sh", 'bash<x.sh', 'tsx p.ts', '$PWD/x.sh']) assert.equal(needsWord(`cat > x.sh <<'EOF'\ngit push\nEOF\n${run}`), 'push', run);
  assert.equal(needsWord("cat > .git/hooks/post-commit <<'EOF'\ngit push\nEOF\ngit commit -m x"), 'push');
  assert.equal(needsWord('git commit -m "$(cat <<\'EOF\'\nIt doesn\'t say `git push` now\nEOF\n)"'), 'commit');
  for (const c of ["echo 'Use `git push`' >> README.md", 'gh pr comment --body "After \\`git push\\` it runs"', "grep -n '`git commit`' README.md"]) assert.equal(needsWord(c), null, c);
  for (const c of ['git commit -m "`git push`"', 'echo "it\'s `git push`"']) assert.equal(needsWord(c), 'push', c);
  for (const c of ['git commit -m "remove git push from docs"', "git commit -m 'why `git push` waits'"]) assert.equal(needsWord(c), 'commit', c);
  for (const c of ['git log --grep="git push"', "cat > notes.md <<'EOF'\nthen git push it\nEOF"]) assert.equal(needsWord(c), null, c);
});

test('forcing a push is refused however it is written', () => all(deniedShell, [
  'git push -fu origin x', 'git push origin +main', 'git push --mirror', 'git push --delete origin main', 'git push origin :main', '(git push -f)', 'sudo git push -f',
], ['git push -u origin x', 'git push origin --delete old-one', 'git push origin HEAD:main', 'git push --follow-tags', 'git commit -m "git push -f"']));

test('one long line with many brackets is read fast', () => {
  const c = `echo ${'{"a":{"b":1}},'.repeat(4000)}`, from = Date.now();
  for (const check of [other, guard, needsWord, deniedShell]) check(c);
  assert.ok(Date.now() - from < 10_000, `took ${Date.now() - from} ms`);
});

test('a branch that got a new name is the main branch, also when git still names the old one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'main-branch-')), git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const lib = pathToFileURL(join(import.meta.dirname, '../payload/workflow/tools/lib/branch.mjs')).href;
  const main = () => execFileSync(process.execPath, ['--input-type=module', '-e', `import { MAIN } from ${JSON.stringify(lib)}; console.log(MAIN)`], { cwd: dir, encoding: 'utf8' }).trim();
  try {
    git('init', '-b', 'master');
    git('-c', 'user.name=Made Up', '-c', 'user.email=made@up.example', 'commit', '--allow-empty', '-m', 'one');
    git('update-ref', 'refs/remotes/origin/master', 'HEAD');
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master');
    assert.equal(main(), 'master');
    git('branch', '-m', 'main');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    assert.equal(main(), 'main');
    git('checkout', '-q', '-b', 'a-feature');
    assert.equal(main(), 'main');
    // the one online is another one, and only main is here
    git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop');
    assert.equal(main(), 'develop');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
