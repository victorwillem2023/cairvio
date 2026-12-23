// Deterministic integration manifest (.cairvio/glue.json) and `cairvio sync [--check]`.
// Stores no timestamps or runtime versions in unchanged generated files so repeated sync is byte-identical.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyPlan, buildPlan, formatPlan } from './engine.mjs';
import { checkComputer } from './computer.mjs';
import { ADAPTERS, canonicalRulesFile, mergeMarkedBlock, withoutCairvioHooks } from './integrations/index.mjs';

const sha256 = text => createHash('sha256').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex');

export const GITIGNORE_START = '# cairvio:begin';
export const GITIGNORE_END = '# cairvio:end';
export const GITIGNORE_BODY = [
  '.cairvio/specs/',
  '.cairvio/cache/',
].join('\n');

export const CI_WORKFLOW_PATH = '.github/workflows/cairvio-gate.yml';
export const CI_WORKFLOW_CONTENT = [
  'name: Cairvio Gate',
  'on:',
  '  push:',
  '    branches: [main]',
  '  pull_request:',
  'permissions:',
  '  contents: read',
  'jobs:',
  '  gate:',
  '    runs-on: ubuntu-latest',
  '    steps:',
  '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
  '        with:',
  '          persist-credentials: false',
  '          fetch-depth: 0',
  '      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0',
  '        with:',
  '          node-version: 26',
  '      - name: Install Cairvio',
  '        shell: bash',
  '        run: |',
  '          set -euo pipefail',
  '          VERSION="$(node -p "JSON.parse(require(\'fs\').readFileSync(\'cairvio.json\', \'utf8\')).version")"',
  '          TMPDIR="$(mktemp -d)"',
  '          BASE_URL="https://github.com/victorwillem2023/cairvio/releases/download/v${VERSION}"',
  '          curl -fsSL -o "${TMPDIR}/cairvio-${VERSION}.tgz" "${BASE_URL}/cairvio-${VERSION}.tgz"',
  '          curl -fsSL -o "${TMPDIR}/cairvio-${VERSION}.tgz.sha256" "${BASE_URL}/cairvio-${VERSION}.tgz.sha256"',
  '          (cd "${TMPDIR}" && sha256sum -c "cairvio-${VERSION}.tgz.sha256")',
  '          npm install -g "${TMPDIR}/cairvio-${VERSION}.tgz"',
  '          rm -rf "${TMPDIR}"',
  '      - name: Install project packages',
  '        shell: bash',
  '        run: |',
  '          set -euo pipefail',
  '          if [ -f package-lock.json ]; then',
  '            npm ci',
  '          elif [ -f package.json ]; then',
  '            npm install',
  '          fi',
  '          if [ -f pyproject.toml ]; then',
  '            command -v uv >/dev/null 2>&1 || pipx install uv',
  '            uv sync',
  '          fi',
  '      - name: Verify Cairvio integrations',
  '        run: cairvio sync --check',
  '      - name: Run Cairvio gate',
  '        shell: bash',
  '        env:',
  '          EVENT_NAME: ${{ github.event_name }}',
  '          BEFORE_SHA: ${{ github.event.before }}',
  '        run: |',
  '          set -euo pipefail',
  '          if [ "${EVENT_NAME}" = "push" ] && [ -n "${BEFORE_SHA}" ] && [ "${BEFORE_SHA}" != "0000000000000000000000000000000000000000" ]; then',
  '            cairvio gate --all --base "${BEFORE_SHA}"',
  '          else',
  '            cairvio gate --all',
  '          fi',
  '',
].join('\n');

/** Merges `# cairvio:begin` .. `# cairvio:end` into .gitignore while preserving all surrounding user lines. */
export function mergeGitignore(existingText) {
  const block = `${GITIGNORE_START}\n${GITIGNORE_BODY}\n${GITIGNORE_END}`;
  const text = (existingText ?? '').replace(/\r\n/g, '\n');
  const start = text.indexOf(GITIGNORE_START);
  const end = text.indexOf(GITIGNORE_END);
  if (start >= 0 && end > start) {
    const next = text.slice(0, start) + block + text.slice(end + GITIGNORE_END.length);
    return { text: next.endsWith('\n') ? next : next + '\n', block };
  }
  const sep = text.trimEnd() ? '\n\n' : '';
  return { text: text.trimEnd() + sep + block + '\n', block };
}

/** Extracts the `# cairvio:begin` .. `# cairvio:end` block from text, or null. */
export function extractGitignoreBlock(text) {
  const norm = (text ?? '').replace(/\r\n/g, '\n');
  const start = norm.indexOf(GITIGNORE_START);
  const end = norm.indexOf(GITIGNORE_END);
  if (start < 0 || end <= start) return null;
  return norm.slice(start, end + GITIGNORE_END.length);
}

/** Strips the `# cairvio:begin` .. `# cairvio:end` block from text, preserving all user lines. */
export function stripGitignoreBlock(text) {
  const norm = (text ?? '').replace(/\r\n/g, '\n');
  const start = norm.indexOf(GITIGNORE_START);
  const end = norm.indexOf(GITIGNORE_END);
  if (start < 0 || end <= start) return norm;
  const before = norm.slice(0, start).replace(/\n+$/, '');
  const after = norm.slice(end + GITIGNORE_END.length).replace(/^\n+|\n+$/g, '');
  if (!before && !after) return '';
  if (!before) return after + '\n';
  if (!after) return before + '\n';
  return before + '\n\n' + after + '\n';
}

export const CAIRVIO_RULES_BODY = [
  '## Cairvio workflow',
  '',
  'This repository uses **Cairvio** (`cairvio.json` pins the exact runtime version).',
  '- **Start here**: run `cairvio status` and `cairvio levels` to see the branch, phase, and active checks.',
  '- **Skills & guides (loaded from the pinned runtime, never copied into the repo)**: run `cairvio skill list`, `cairvio skill show <name>` (for example `next`, `work`, `spec`, `build`, `review`, `ship`), and `cairvio skill guides` / `cairvio skill guide <name>`.',
  '- **Checks & gate**: run `cairvio gate --list` to preview affected tests and `cairvio gate --all` once at the end; run affected tests once per edit and skip redundant re-runs or benchmarks unless asked (check deeper only for hard-to-reproduce bugs or risky changes).',
  '- **Independent verification**: verify other agents\' claims against code and tests before acting; approved plans, stop points, and evidenced review blockers remain binding.',
  '- **Config & modules**: inspect with `cairvio config show`, `cairvio module list`, and `cairvio doctor`.',
  '- **Owner replies**: match `cairvio levels --replies` (`plain` default, `technical`, or `detailed`; `cairvio skill guide WORDS`). In `plain` mode, write everyday product English only — never put file paths, code/symbol/flag names, CLI/test commands, or `Files that change`/`Checks` lists in chat (keep those in the saved GitHub plan; show only on `"details"`).',
  '- **Owner controls (stop points)**: never commit, push, merge, or edit `.cairvio/levels.json` without explicit owner approval.',
].join('\n');

/** Extracts a marked Markdown block (`<!-- cairvio:<id> --> ... <!-- /cairvio:<id> -->`), or null. */
export function extractMarkdownBlock(text, blockId) {
  const startTag = `<!-- cairvio:${blockId} -->`;
  const endTag = `<!-- /cairvio:${blockId} -->`;
  const norm = (text ?? '').replace(/\r\n/g, '\n');
  const start = norm.indexOf(startTag);
  const end = norm.indexOf(endTag);
  if (start < 0 || end <= start) return null;
  return norm.slice(start, end + endTag.length);
}

/** Strips a marked Markdown block while preserving all surrounding user text. */
export function stripMarkdownBlock(text, blockId) {
  const startTag = `<!-- cairvio:${blockId} -->`;
  const endTag = `<!-- /cairvio:${blockId} -->`;
  const norm = (text ?? '').replace(/\r\n/g, '\n');
  const start = norm.indexOf(startTag);
  const end = norm.indexOf(endTag);
  if (start < 0 || end <= start) return norm;
  const before = norm.slice(0, start).replace(/\n+$/, '');
  const after = norm.slice(end + endTag.length).replace(/^\n+|\n+$/g, '');
  if (!before && !after) return '';
  if (!before) return after + '\n';
  if (!after) return before + '\n';
  return before + '\n\n' + after + '\n';
}

function readGlueSafe(root) {
  const file = join(root, '.cairvio/glue.json');
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch { return null; }
}

/** Finds managed blocks (.gitignore or markdown) whose content differs from the last synced hash in .cairvio/glue.json. */
export function findHandEditedManagedBlocks(root) {
  const glue = readGlueSafe(root);
  if (!glue?.managed) return [];
  const edited = [];
  for (const item of glue.managed) {
    if (item.kind !== 'block' && item.kind !== 'md-block') continue;
    const abs = join(root, item.path);
    if (!existsSync(abs)) continue;
    const raw = readFileSync(abs, 'utf8');
    const blk = item.kind === 'block' ? extractGitignoreBlock(raw) : extractMarkdownBlock(raw, item.blockId);
    if (blk && sha256(blk) !== item.hash) {
      edited.push({ path: item.path, blockId: item.blockId, content: blk });
    }
  }
  return edited;
}

export const CLAUDE_POINTER_CONTENT = '@AGENTS.md\n';

function shouldManageClaudePointer(root, rulesFile, agents) {
  if (rulesFile !== 'AGENTS.md' || !agents.includes('claude') || !agents.some(a => a !== 'claude')) return false;
  const claudeAbs = join(root, 'CLAUDE.md');
  if (!existsSync(claudeAbs)) return true;
  return readFileSync(claudeAbs, 'utf8').replace(/\r\n/g, '\n') === CLAUDE_POINTER_CONTENT;
}

/** Takes Cairvio's stop points out of a project that keeps them on the computer. What else is in those files stays. */
function withoutProjectHooks(root, adapter) {
  return (adapter.HOOK_FILES ?? []).flatMap(path => {
    const file = join(root, path);
    if (!existsSync(file)) return [];
    const text = readFileSync(file, 'utf8');
    if (!path.endsWith('.json')) return text.replace(/\r\n/g, '\n') === adapter.PLUGIN_SOURCE ? [{ kind: 'delete', path, owner: 'integration' }] : [];
    const next = withoutCairvioHooks(text);
    if (next === null) return [{ kind: 'delete', path, owner: 'integration' }];
    return JSON.stringify(JSON.parse(next)) === JSON.stringify(JSON.parse(text)) ? [] : [{ kind: 'write', path, owner: 'integration', content: next }];
  });
}

/** Computes canonical expected `.cairvio/glue.json` entries without reading user hook files. */
export function expectedGlueEntries(context, project, { includeCi = null } = {}) {
  const root = context.worktreeRoot;
  const managed = [];
  const giBlock = `${GITIGNORE_START}\n${GITIGNORE_BODY}\n${GITIGNORE_END}`;
  managed.push({ path: '.gitignore', kind: 'block', blockId: 'cairvio', hash: sha256(giBlock) });

  const existingGlue = readGlueSafe(root);
  const hadCi = Boolean(existingGlue?.managed?.some(m => m.path === CI_WORKFLOW_PATH));
  const wantCi = includeCi ?? hadCi;
  if (wantCi) {
    managed.push({ path: CI_WORKFLOW_PATH, kind: 'file', hash: sha256(CI_WORKFLOW_CONTENT) });
  }

  const agents = [...new Set(project.agents ?? [])].sort();
  if (agents.length) {
    const rulesFile = canonicalRulesFile(root, agents);
    const rulesBlock = `<!-- cairvio:rules -->\n${CAIRVIO_RULES_BODY}\n<!-- /cairvio:rules -->`;
    managed.push({ path: rulesFile, kind: 'md-block', blockId: 'rules', hash: sha256(rulesBlock) });
    if (shouldManageClaudePointer(root, rulesFile, agents, existingGlue)) {
      managed.push({ path: 'CLAUDE.md', kind: 'file', hash: sha256(CLAUDE_POINTER_CONTENT) });
    }
  }
  for (const agent of project.agentFiles === 'computer' ? [] : agents) {
    const adapter = ADAPTERS.get(agent);
    if (!adapter) continue;
    for (const relPath of adapter.HOOK_FILES ?? []) {
      if (relPath.endsWith('.json')) {
        const expected = adapter.expectedHooks(context.runtimeRoot);
        const field = agent === 'antigravity' ? 'stop-points' : 'hooks';
        const val = agent === 'claude' ? expected : expected[field];
        managed.push({ path: relPath, kind: 'json-field', agent, fields: [field], hash: sha256(JSON.stringify(val ?? null)) });
      } else {
        managed.push({ path: relPath, kind: 'file', agent, hash: sha256(adapter.PLUGIN_SOURCE) });
      }
    }
  }

  managed.sort((a, b) => a.path.localeCompare(b.path));
  const glue = { schemaVersion: 1, managed };
  return { glue, glueContent: JSON.stringify(glue, null, 2) + '\n', wantCi, hadCi };
}

/**
 * Computes all desired managed integration operations and the `.cairvio/glue.json` manifest
 * without writing anything to disk.
 */
export function computeManagedState(context, project, { includeCi = null } = {}) {
  const root = context.worktreeRoot;
  const { glue, glueContent, wantCi, hadCi } = expectedGlueEntries(context, project, { includeCi });
  const operations = [];

  // 1) .gitignore managed block
  const giFile = join(root, '.gitignore');
  const giExisting = existsSync(giFile) ? readFileSync(giFile, 'utf8') : '';
  const gi = mergeGitignore(giExisting);
  operations.push({ kind: 'write', path: '.gitignore', owner: 'integration', content: gi.text });

  // 2) Optional CI workflow (or delete unchanged workflow when --no-ci disables it)
  if (wantCi) {
    operations.push({ kind: 'write', path: CI_WORKFLOW_PATH, owner: 'integration', content: CI_WORKFLOW_CONTENT });
  } else if (hadCi && includeCi === false) {
    const ciAbs = join(root, CI_WORKFLOW_PATH);
    if (existsSync(ciAbs) && sha256(readFileSync(ciAbs, 'utf8')) === sha256(CI_WORKFLOW_CONTENT)) {
      operations.push({ kind: 'delete', path: CI_WORKFLOW_PATH, owner: 'integration' });
    }
  }

  // 3) Configured agent adapters + canonical rules file block
  const agents = [...new Set(project.agents ?? [])].sort();
  if (agents.length) {
    const existingGlue = readGlueSafe(root);
    const rulesFile = canonicalRulesFile(root, agents);
    const rulesAbs = join(root, rulesFile);
    const rulesExisting = existsSync(rulesAbs) ? readFileSync(rulesAbs, 'utf8') : '';
    const mergedRules = mergeMarkedBlock(rulesExisting, 'rules', CAIRVIO_RULES_BODY);
    operations.push({ kind: 'write', path: rulesFile, owner: 'integration', content: mergedRules.text });
    if (shouldManageClaudePointer(root, rulesFile, agents, existingGlue)) {
      operations.push({ kind: 'write', path: 'CLAUDE.md', owner: 'integration', content: CLAUDE_POINTER_CONTENT });
    }
  }
  for (const agent of agents) {
    const adapter = ADAPTERS.get(agent);
    if (!adapter) continue;
    if (project.agentFiles === 'computer') operations.push(...withoutProjectHooks(root, adapter));
    else operations.push(...adapter.planFiles(context));
  }

  operations.push({ kind: 'write', path: '.cairvio/glue.json', owner: 'integration', content: glueContent });
  return { operations, glue, glueContent };
}

/** Verifies managed files, blocks, JSON fields and glue.json without writing anything. */
export function checkSync(context, project) {
  const root = context.worktreeRoot;
  const glueFile = join(root, '.cairvio/glue.json');
  if (!existsSync(glueFile)) {
    throw Error('Missing .cairvio/glue.json. Run cairvio sync to generate managed integration files.');
  }
  const actualGlueText = readFileSync(glueFile, 'utf8').replace(/\r\n/g, '\n');
  let actualGlue;
  try { actualGlue = JSON.parse(actualGlueText); }
  catch { throw Error('.cairvio/glue.json is not valid JSON. Run cairvio sync.'); }

  const { glue, glueContent } = expectedGlueEntries(context, project);
  const problems = [];
  if (actualGlueText !== glueContent) {
    problems.push('.cairvio/glue.json is out of date with cairvio.json');
  }
  for (const item of glue.managed) {
    const abs = join(root, item.path);
    if (!existsSync(abs)) { problems.push(`missing managed file: ${item.path}`); continue; }
    const raw = readFileSync(abs, 'utf8');
    if (item.kind === 'file') {
      if (sha256(raw) !== item.hash) problems.push(`tampered managed file: ${item.path}`);
    } else if (item.kind === 'block') {
      const blk = extractGitignoreBlock(raw);
      if (!blk) problems.push(`missing managed block (${item.blockId}) in ${item.path}`);
      else if (sha256(blk) !== item.hash) problems.push(`tampered managed block (${item.blockId}) in ${item.path}`);
    } else if (item.kind === 'md-block') {
      const blk = extractMarkdownBlock(raw, item.blockId);
      if (!blk) problems.push(`missing managed markdown block (${item.blockId}) in ${item.path}`);
      else if (sha256(blk) !== item.hash) problems.push(`tampered managed markdown block (${item.blockId}) in ${item.path}`);
    } else if (item.kind === 'json-field') {
      try {
        JSON.parse(raw);
      } catch {
        problems.push(`invalid JSON in managed file: ${item.path}`);
        continue;
      }
      if (item.agent && ADAPTERS.has(item.agent)) {
        try { ADAPTERS.get(item.agent).check(context); }
        catch (err) { problems.push(err.message); }
      }
    }
  }
  if (project.agentFiles === 'computer' && project.agents?.length) {
    try { checkComputer(project.agents, context.runtimeRoot); }
    catch (err) { problems.push(err.message); }
  }
  if (problems.length) {
    throw Error('sync --check failed:\n  - ' + problems.join('\n  - '));
  }
  return { ok: true, checked: glue.managed.length, glue: actualGlue };
}

export function runSyncCli(args, context, project) {
  let check = false;
  let dryRun = false;
  let json = false;
  let includeCi = null;
  for (const a of args) {
    if (a === '--check') check = true;
    else if (a === '--dry-run') dryRun = true;
    else if (a === '--json') json = true;
    else if (a === '--ci') includeCi = true;
    else if (a === '--no-ci') includeCi = false;
    else throw Error('Unsupported sync option: ' + a + '. Usage: cairvio sync [--check] [--dry-run] [--ci | --no-ci] [--json]');
  }
  if (check && (dryRun || includeCi !== null)) throw Error('Cannot combine --check with --dry-run or --ci/--no-ci.');
  if (check) {
    const res = checkSync(context, project);
    if (json) console.log(JSON.stringify(res, null, 2));
    else console.log(`sync --check passed (${res.checked} managed entries verified).`);
    return res;
  }
  // its own stop points go out below: only when the computer's are there
  if (project.agentFiles === 'computer' && project.agents?.length && !dryRun) checkComputer(project.agents, context.runtimeRoot);
  const { operations, glue } = computeManagedState(context, project, { includeCi });
  const plan = buildPlan({
    command: 'sync',
    projectRoot: context.worktreeRoot,
    worktreeRoot: context.worktreeRoot,
    home: context.home,
    operations,
  });
  if (dryRun) {
    if (json) console.log(JSON.stringify({ dryRun: true, changed: plan.entries.filter(e => e.action !== 'noop').length, managed: glue.managed.length }, null, 2));
    else console.log(formatPlan(plan));
    return;
  }
  const applied = applyPlan(plan);
  if (json) console.log(JSON.stringify({ dryRun: false, changed: applied.changed, managed: glue.managed.length }, null, 2));
  else console.log(`Synced Cairvio integrations (${applied.changed} file${applied.changed === 1 ? '' : 's'} updated).`);
}
