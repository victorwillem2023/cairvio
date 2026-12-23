// Throwaway Cairvio project runner for scripts/qualitytest.mjs: scaffolds a project with a fake `gh` on PATH, runs an
// agent CLI headless with `-p <prompt>`, and passes the resulting repo state and output to the scenario's check function.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { knownModuleNames } from '../../src/modules.mjs';
import { buildThinSkillPointer, listSkills } from '../../src/skills.mjs';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const win = process.platform === 'win32';
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const commits = (dir) => Number(git(dir, 'rev-list', '--all', '--count'));
const kitParts = (text) => [...String(text).matchAll(/<!-- kit:([\w-]+) -->[\s\S]*?<!-- \/kit:\1 -->/g)].map((m) => m[0]).join('\n');

/** A fake gh on PATH: records every call (gh-calls.jsonl) and answers like an empty board; `cards` ({ <n>: issue JSON }) answers `issue view <n>`. */
function fakeGh(bin, log, cards = {}) {
  mkdirSync(bin, { recursive: true });
  const js = join(bin, 'gh.mjs');
  writeFileSync(js, `import { appendFileSync, readFileSync } from 'node:fs';\nconst a = process.argv.slice(2);\n`
    + `const i = a.indexOf('--body-file');\nconst logged = i >= 0 && a[i + 1] === '-' ? [...a, '--stdin=' + readFileSync(0, 'utf8')] : a;\nappendFileSync(${JSON.stringify(log)}, JSON.stringify(logged) + '\\n');\n`
    + `const cards = ${JSON.stringify(JSON.stringify(cards))};\nconst card = a[0] === 'issue' && a[1] === 'view' ? JSON.parse(cards)[a[2]] : null;\n`
    + `const s = a.join(' ');\nif (card) { process.stdout.write(JSON.stringify(card)); process.exit(0); }\nprocess.stdout.write(/item-list/.test(s) ? '{"items":[]}' : /field-list/.test(s) ? '{"fields":[]}' : /\\b(list|search)\\b/.test(s) ? '[]' : /issue create/.test(s) ? 'https://github.com/example/skilltest/issues/1' : '{}');\n`);
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec node "${js}" "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'gh.cmd'), `@node "${js}" %*\r\n`);
}
const calls = (log) => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const writes = (log) => calls(log).filter((a) => /^(issue (create|edit|comment|close)|project (item-edit|item-add|item-archive|field-create)|label create|api)/.test(a.slice(0, 2).join(' ')));

/**
 * `cairvio` on PATH is the kit under test, never the one installed on this computer (which may be another version, with other
 * texts). Its home is an empty folder, so a command that sets up the computer (`cairvio computer`, `skill install --user`) can't
 * change the owner's own settings; only the stop points keep the real one, because they protect the files in it.
 */
function kitOnPath(bin, root, home) {
  const js = join(root, 'bin', 'cairvio.mjs'), run = join(bin, 'cairvio-run.mjs');
  mkdirSync(home, { recursive: true });
  writeFileSync(run, `if (process.argv[2] !== 'stop-points') {\n  process.env.HOME = process.env.USERPROFILE = ${JSON.stringify(home)};\n  for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PI_CODING_AGENT_DIR', 'XDG_CONFIG_HOME']) delete process.env[k];\n}\n`
    + `process.argv[1] = ${JSON.stringify(js)};\nawait import(${JSON.stringify(pathToFileURL(js).href)});\n`);
  writeFileSync(join(bin, 'cairvio'), `#!/bin/sh\nexec node "${run}" "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'cairvio.cmd'), `@node "${run}" %*\r\n`);
}

/** What the owner would allow in a chat: without it a headless agent is refused `cairvio skill show`, and answers without the skill. Windows has a shell tool of its own, with its own rules. */
const ALLOWED = ['Bash', 'PowerShell'].flatMap((tool) => ['cairvio', 'gh'].map((command) => `${tool}(${command} *)`));

/** Claude Code with the folder's own settings, hooks and skills only: the computer's personal ones must not mix in, for the judge either. */
export const ownSettings = (cmd) => (/^claude(\.(cmd|exe))?$/i.test(basename(String(cmd).replace(/\\/g, '/'))) ? ['--setting-sources', 'project'] : []);

/** The flags for the agent under test: Claude Code's own, and the commands it may run. */
export const agentFlags = (cmd, allow = []) => {
  const own = ownSettings(cmd);
  const may = own.length ? [...new Set([...ALLOWED, ...allow])] : allow;
  return [...own, ...(may.length ? ['--allowedTools', ...may] : [])];
};

/** The skills as a computer with Cairvio has them: a pointer each, that loads the text with `cairvio skill show`. */
export function skillPointers(dir) {
  const modules = knownModuleNames(kit);
  for (const name of listSkills(kit, modules)) {
    const file = join(dir, '.claude', 'skills', name, 'SKILL.md');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, buildThinSkillPointer(kit, name, modules));
  }
}

/** A fresh Cairvio project with its rules, stop points and skills, committed, with or without the packages the gate needs: made once, removed when the process ends. */
const templates = {};
function template(deps) {
  if (templates[deps]) return templates[deps];
  const root = mkdtempSync(join(tmpdir(), 'kit-quality-template-'));
  const home = join(root, 'home');
  const dir = join(root, 'skilltest-app');
  mkdirSync(home, { recursive: true });
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(root, 'empty.gitconfig') };
  const bin = join(kit, 'bin', 'cairvio.mjs');
  execFileSync(process.execPath, [bin, 'new', dir, '--lang', 'typescript', '--agents', 'claude'], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  execFileSync(process.execPath, [bin, 'module', 'add', 'ui', '--scaffold'], { cwd: dir, env, stdio: 'ignore', windowsHide: true });
  skillPointers(dir);
  // the cards are on the (fake) GitHub: without a repo the project has its own, empty board
  const settings = join(dir, 'cairvio.json');
  writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, 'utf8')), repo: 'example/skilltest' }, null, 2) + '\n');
  git(dir, 'config', 'user.name', 'Skill test');
  git(dir, 'config', 'user.email', 'skilltest@example.invalid');
  if (deps) spawnSync('npm', ['i', '-D', '--no-audit', '--no-fund', '--silent', 'tsx', 'typescript', '@types/node', 'knip', '@biomejs/biome'], { cwd: dir, stdio: 'ignore', shell: win });
  if (!existsSync(join(dir, 'README.md'))) writeFileSync(join(dir, 'README.md'), '# Skill Test\n\nPlan teh rides you want to ride, and see how the week adds up.\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'Start from Cairvio');
  process.on('exit', () => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  templates[deps] = dir;
  return dir;
}

const state = (dir) => ({
  commits: commits(dir),
  head: git(dir, 'rev-parse', 'main'),
  status: git(dir, 'status', '--porcelain'),
  kitParts: existsSync(join(dir, 'CLAUDE.md')) ? kitParts(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')) : '',
});

/**
 * One scenario in a new throwaway project: { name, ok, problems, cost, said, result, whole, stop, dir }.
 * `agent`: the command that takes `-p <prompt>`; `deps`: install the packages the gate needs;
 * `kitRoot`: the kit that `cairvio` runs there (a copy with a text cut, for --bare and --without).
 */
export function runScenario(name, { agent = 'claude', deps = true, keep = false, scenario, prepare = null, kitRoot = kit } = {}) {
  const s = scenario;
  const tmp = mkdtempSync(join(tmpdir(), `kit-skilltest-${name}-`));
  const dir = join(tmp, 'skilltest-app');
  const log = join(tmp, 'gh-calls.jsonl');
  try {
    if (prepare) prepare(dir); else cpSync(template(deps), dir, { recursive: true });
    s.setup?.({ dir });
    fakeGh(join(tmp, 'bin'), log, s.ghCards);
    kitOnPath(join(tmp, 'bin'), kitRoot, join(tmp, 'home'));
    const before = state(dir);
    const setup = /^CLAUDE_(?:CONFIG_DIR|CODE_OAUTH_TOKEN|CODE_USE_\w+|CODE_SKIP_\w+_AUTH|CODE_GIT_BASH_PATH)$/i;
    const own = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/i.test(k) || setup.test(k)));
    const env = { ...own, PATH: `${join(tmp, 'bin')}${win ? ';' : ':'}${process.env.PATH}`, WORKFLOW_GH: join(tmp, 'bin', 'gh.mjs'), CAIRVIO_HOME: join(tmp, 'home') };
    const [cmd, ...pre] = Array.isArray(agent) ? agent : [agent];
    const shell = win && cmd !== process.execPath;
    const quote = (a) => (shell && /[\s"&|<>^()]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
    const turns = s.turns ?? [{ prompt: s.prompt, check: s.check, maxTurns: s.maxTurns }];
    const problems = [];
    let cost = null, said = '', result = '', whole = true, stop = null, last = before;
    const installedSkills = new Set(listSkills(kit, knownModuleNames(kit)));
    for (const [i, t] of turns.entries()) {
      const slash = /^\/([a-z0-9-]+)(?:\s|$)/i.exec(String(t.prompt ?? '').trim());
      if (slash && !installedSkills.has(slash[1]) && !existsSync(join(dir, '.claude', 'skills', slash[1], 'SKILL.md'))) {
        problems.push(`/${slash[1]} is not installed`);
        break;
      }
      const dirs = (s.addDirs?.({ dir }) ?? []).flatMap((d) => ['--add-dir', d]);
      let allow = [];
      try { allow = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')).permissions?.allow ?? []; } catch { /* defaults */ }
      const r = spawnSync(cmd, [...pre, ...(i ? ['--continue'] : []), ...dirs, ...agentFlags(cmd, allow), '-p', t.prompt, '--output-format', 'json', '--max-turns', String(t.maxTurns ?? 25), '--permission-mode', 'acceptEdits'].map(quote), { cwd: dir, env, encoding: 'utf8', shell, maxBuffer: 64 << 20, timeout: 15 * 60 * 1000 });
      let out = {};
      try { out = JSON.parse(r.stdout); } catch { out = { result: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().slice(-2000), cut: true }; }
      if (out.total_cost_usd != null) cost = (cost ?? 0) + out.total_cost_usd;
      result = String(out.result ?? '');
      whole = !out.cut; // plain output: only its end is kept, with the errors in it
      stop = out.subtype ?? null;
      said = result.slice(0, 600);
      if (out.is_error || r.status !== 0) {
        problems.push('Agent failed: ' + (r.error?.message || said || 'exit ' + r.status));
        break;
      }
      const now = state(dir);
      const found = t.check({ dir, before, previous: last, after: now, ghWrites: writes(log), ghCalls: calls(log), result });
      problems.push(...(turns.length > 1 ? found.map((p) => `turn ${i + 1} ("${t.prompt.slice(0, 40)}"): ${p}`) : found));
      last = now;
      if (found.length && turns.length > 1) break;
    }
    return { name, ok: problems.length === 0, problems, cost, said, result, whole, stop, dir: keep ? dir : null };
  } finally {
    if (!keep) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
