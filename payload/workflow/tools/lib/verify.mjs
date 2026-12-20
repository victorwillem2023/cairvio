// Pure verification planner: deterministic, offline, read-only.
// Separates required checks, reusable tests, optional methods, unavailable tools and
// unresolved questions for the agent. Never infers mathematical properties from filenames,
// never installs packages, and never treats a recommendation as a pass.

import { posix } from 'node:path';
import { standalone } from './standalone.mjs';

const DOC_EXT = /\.(md|mdx|txt|rst)$/i;
const UI_EXT = /\.(css|scss|sass|less|html|htm|tsx|jsx|vue|svelte)$/i;
const UI_PATH = /(^|\/)(web|ui|views|components|pages|styles|public|design)\//i;
const ROUTE_PATH = /(^|\/)(routes?|server|api|handlers?|controllers?|endpoints?|middleware|auth|permissions?)\b/i;
const DATA_PATH = /(^|\/)(migrations?|schema|db|database|queries|models?|storage|store)\b/i;
const CORE_PATH = /(^|\/)(core|domain|logic|lib|calc|rules?|services?|engine)\//i;

const GENERATORS = {
  ts: { tool: 'fast-check', label: 'fast-check (TypeScript property testing)' },
  python: { tool: 'hypothesis', label: 'Hypothesis (Python property testing)' },
  rust: { tool: 'proptest', label: 'proptest (Rust property testing)' },
  go: { tool: 'go-fuzz', label: 'go test -fuzz (native Go fuzzing)' },
};

/**
 * Safely extract file paths mentioned in a card or spec plan text.
 * Never executes any command or code from the text.
 * @param {string | null | undefined} text
 * @returns {string[]}
 */
export function extractPathsFromPlan(text) {
  if (!text || typeof text !== 'string') return [];
  const normalized = text.replace(/\\/g, '/');
  const found = new Set();
  // Backticked paths (including spaces inside file paths with an extension, while skipping URLs, globs, and shell commands)
  for (const m of normalized.matchAll(/`([^`\r\n]+)`/g)) {
    const raw = m[1].trim();
    if (!raw || /^https?:\/\//i.test(raw) || raw.includes('*') || /[|;&$<>]/.test(raw) || /\s--?\w/.test(raw)) continue;
    if (/^(?:npm|npx|node|git|uv|cargo|go|python|pytest|sh|bash|pwsh)\s/i.test(raw)) continue;
    const looksLikePath = /^(?:[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_. -]+)+|[A-Za-z0-9_.-]+\.[A-Za-z0-9]{1,8})$/.test(raw);
    if (!looksLikePath) continue;
    const p = normalizePath(raw);
    if (p) found.add(p);
  }
  // Bare relative paths with an extension (skip URLs)
  for (const m of normalized.matchAll(/(?:^|[\s(,])([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+\.[A-Za-z0-9]{1,8})\.?(?=$|[\s),:;])/gm)) {
    const p = normalizePath(m[1]);
    if (p && !/^https?:\/\//i.test(p)) found.add(p);
  }
  // Bare well-known root manifest/config/doc filenames
  for (const m of normalized.matchAll(/(?:^|[\s(,])(package\.json|package-lock\.json|Cargo\.toml|Cargo\.lock|pyproject\.toml|go\.mod|go\.sum|README\.md|CLAUDE\.md|AGENTS\.md|Dockerfile|tsconfig\.json|biome\.json|knip\.json)\.?(?=$|[\s),:;])/gm)) {
    found.add(m[1]);
  }
  return [...found].sort();
}

/** @param {string} p */
export function normalizePath(p) {
  const raw = String(p ?? '').trim().replace(/\\/g, '/');
  if (!raw) return '';
  const clean = posix.normalize(raw).replace(/^\.\//, '').replace(/\/+$/, '');
  return clean === '.' ? '' : clean;
}

/**
 * Classify a list of file paths into broad, non-speculative categories.
 * Does NOT infer mathematical properties from filenames.
 * @param {string[]} files
 * @param {{ isCode: (f: string) => boolean, isTest: (f: string) => boolean, config?: any }} opts
 */
export function classifyFiles(files, { isCode, isTest, config = {} }) {
  const code = [];
  const tests = [];
  const docs = [];
  const ui = [];
  const boundary = [];
  const data = [];
  const core = [];
  const configOnly = [];
  const other = [];

  const serverPrefix = config?.security?.server ? normalizePath(config.security.server) : '';
  const docGlobs = config?.docs?.include ?? [];

  for (const raw of files) {
    const f = normalizePath(raw);
    if (!f) continue;
    if (isTest(f)) { tests.push(f); continue; }
    if (f.startsWith('workflow/config/') || f === 'workflow/levels.json' || f === 'workflow/loosened-ok.json') {
      configOnly.push(f);
      continue;
    }
    const codeFile = isCode(f);
    if (!codeFile && !UI_EXT.test(f) && (DOC_EXT.test(f) || f.startsWith('docs/') || docGlobs.some((g) => g.startsWith('docs/') && f.startsWith('docs/')))) {
      docs.push(f);
      continue;
    }
    if (codeFile) code.push(f);
    else other.push(f);

    if (UI_EXT.test(f) || UI_PATH.test(f)) ui.push(f);
    if ((serverPrefix && (f === serverPrefix || f.startsWith(`${serverPrefix}/`))) || ROUTE_PATH.test(f)) boundary.push(f);
    if (DATA_PATH.test(f)) data.push(f);
    if (codeFile && (CORE_PATH.test(f) || (!UI_EXT.test(f) && !UI_PATH.test(f) && !DATA_PATH.test(f)))) {
      core.push(f);
    }
  }

  return { code, tests, docs, ui, boundary, data, core, configOnly, other };
}

/**
 * Build a deterministic verification plan from discovered repository facts.
 * Identical inputs always produce identical output offline without a model.
 * @param {{
 *   scope: { source: 'diff' | 'proposed' | 'card' | 'unknown', provisional: boolean, files: string[] },
 *   phase: 'prototype' | 'pilot' | 'production',
 *   lang: 'ts' | 'python' | 'rust' | 'go',
 *   ship?: boolean,
 *   config?: any,
 *   modules?: string[],
 *   isCode: (f: string) => boolean,
 *   isTest: (f: string) => boolean,
 *   testSelection: { mode: 'suite' | 'files' | 'none', files: string[], whole: boolean, kit?: boolean, note: string },
 *   graphUnknown?: boolean,
 *   sensitiveMatched?: string[],
 *   dueProjectChecks?: { name: string, command: string }[],
 *   tools?: {
 *     generator?: { tool: string, declared: boolean, available: boolean, reason?: string },
 *     browser?: { declared: boolean, available: boolean, reason?: string },
 *     measure?: { available: boolean },
 *     smokeWalks?: { name: string, file: string, critical: boolean }[],
 *   },
 * }} input
 */
export function planVerification(input) {
  const {
    scope,
    phase = 'prototype',
    lang = 'ts',
    ship = false,
    scripts = null,
    config = {},
    isCode,
    isTest,
    testSelection,
    graphUnknown = false,
    sensitiveMatched = [],
    dueProjectChecks = [],
    tools = {},
  } = input;

  const files = [...new Set((scope.files ?? []).map(normalizePath).filter(Boolean))].sort();
  const normScope = {
    source: scope.source,
    provisional: Boolean(scope.provisional),
    files,
  };

  const kinds = classifyFiles(files, { isCode, isTest, config });
  const required = [];
  const optional = [];
  const unavailable = [];
  const questions = [];

  const addRequired = (id, label, command, reason) => {
    if (!required.some((r) => r.id === id)) required.push({ id, label, command, reason });
  };
  const addOptional = (entry) => {
    if (!optional.some((o) => o.method === entry.method && o.tool === entry.tool)) optional.push(entry);
  };
  const addUnavailable = (entry) => {
    if (!unavailable.some((u) => u.tool === entry.tool)) unavailable.push(entry);
  };

  const hasScript = (name) => (scripts ? Boolean(scripts[name]) : true);
  const scriptCmd = (name, fallback) => {
    if (standalone) {
      if (name === 'gate:ship') return 'cairvio gate --ship';
      if (name === 'gate') return 'cairvio gate';
      return `cairvio ${name}`;
    }
    return hasScript(name) ? `npm run ${name}` : fallback;
  };
  const normalGate = standalone ? 'cairvio gate' : 'npm run gate';

  // 1. Preserve mandatory checks first
  const gateCmd = ship ? scriptCmd('gate:ship', 'node workflow/tools/gate.mjs --ship') : normalGate;
  addRequired(
    'gate',
    ship ? 'Ship gate' : 'Normal gate',
    gateCmd,
    normScope.source === 'unknown'
      ? 'Scope is unknown; fall back to the normal gate.'
      : ship
        ? `Required before shipping (${phase} phase).`
        : `Required project checks (${phase} phase).`,
  );

  if (config?.commands?.typecheck && (kinds.code.length > 0 || kinds.tests.length > 0 || normScope.source === 'unknown')) {
    const tcCmd = standalone ? config.commands.typecheck : 'npm run typecheck';
    addRequired('typecheck', 'Typecheck and lint', tcCmd, 'Code or test files are in scope.');
  }

  for (const chk of [...dueProjectChecks].sort((a, b) => a.name.localeCompare(b.name))) {
    let cmd = chk.command;
    if (standalone && typeof cmd === 'string') {
      cmd = cmd.replace(/^node\s+workflow\/tools\/([a-z0-9-]+)\.mjs\b/, 'cairvio $1');
    }
    addRequired(`check:${chk.name}`, `Project check: ${chk.name}`, cmd, 'Configured project check matches changed files.');
  }

  if (sensitiveMatched.length > 0) {
    addRequired(
      'sensitive',
      'Sensitive change guards',
      scriptCmd('signoff', 'owner sign-off required'),
      `Touches sensitive paths (${sensitiveMatched.join(', ')}): authoritative sources, fresh-eyes /review, and owner sign-off required.`,
    );
  }

  if (kinds.boundary.length > 0 && config?.security?.signIn) {
    addRequired(
      'permissions',
      'Authorization refusal coverage',
      normalGate,
      `Touches route/permission files (${kinds.boundary.join(', ')}): keep lasting refusal checks (signed-out, other user/tenant, forbidden role).`,
    );
  }

  if (kinds.data.length > 0) {
    addRequired(
      'data',
      'Database / migration boundary check',
      normalGate,
      `Touches data/migration files (${kinds.data.join(', ')}): verify against real database / round-trip old data.`,
    );
  }

  const smokeWalks = [...(tools.smokeWalks ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const criticalWalks = smokeWalks.filter((w) => w.critical);
  if ((kinds.ui.length > 0 || kinds.boundary.length > 0) && criticalWalks.length > 0) {
    if (standalone && !tools.browser?.declared) {
      addUnavailable({
        tool: 'cairvio starts',
        declared: false,
        reason: 'Critical browser walks exist, but the ui module is not enabled in cairvio.json.',
      });
    } else {
      addRequired(
        'critical-walks',
        'Critical browser walks',
        scriptCmd('starts', 'node workflow/tools/starts.mjs'),
        `Preserve critical walks: ${criticalWalks.map((w) => w.name).join(', ')}.`,
      );
    }
  }

  if (kinds.docs.length > 0) {
    addRequired(
      'docs',
      'Documentation and reference check',
      normalGate,
      'Gate checks documentation links, stale file/script references, and diagrams.',
    );
  }

  // 2. Reuse existing protection next
  const reusableTests = [...(testSelection.files ?? [])].sort();
  const reusableWalks = (kinds.ui.length > 0 || kinds.boundary.length > 0)
    ? smokeWalks.map((w) => w.file)
    : [];

  const reusable = {
    mode: testSelection.mode,
    whole: Boolean(testSelection.whole || graphUnknown),
    tests: reusableTests,
    walks: reusableWalks,
    note: testSelection.note,
    coverageNote: reusableTests.length > 0
      ? 'Import reach shows which tests load a file, not whether an assertion covers the changed behaviour.'
      : testSelection.mode === 'suite'
        ? 'Dependency graph does not pick individual tests here; the whole suite runs conservatively.'
        : 'No existing test file reaches the changed files.',
  };

  // 3. Suggest the cheapest relevant optional method for gaps
  const docsOnly = files.length > 0 && kinds.docs.length === files.length;
  const configOnly = files.length > 0 && kinds.configOnly.length === files.length;

  if (kinds.core.length > 0) {
    addOptional({
      method: 'example-or-table',
      tool: 'existing-runner',
      reason: 'Pin a specific wrong outcome with a named example, or several boundaries with one parameterized table.',
      fallback: 'Extend an existing reached test file rather than creating a new file.',
    });

    const genInfo = tools.generator ?? { tool: GENERATORS[lang]?.tool ?? 'fast-check', declared: false, available: false };
    if (genInfo.available) {
      addOptional({
        method: 'property',
        tool: genInfo.tool,
        reason: `${genInfo.tool} is available for generated-input properties or metamorphic checks when an independent rule holds.`,
        fallback: 'Use named boundary rows if no independent invariant applies.',
      });
    } else {
      addUnavailable({
        tool: genInfo.tool,
        declared: Boolean(genInfo.declared),
        available: false,
        reason: genInfo.reason ?? (genInfo.declared
          ? `${genInfo.tool} is declared in the manifest but its runner is not installed/available.`
          : `${genInfo.tool} is not declared in this project.`),
        fallback: 'Use representative boundary rows in a parameterized table test and state what remains untested.',
      });
    }

    if (reusableTests.length > 0 || testSelection.mode === 'suite') {
      addOptional({
        method: 'before-after',
        tool: tools.measure?.available ? (standalone ? 'cairvio measure' : 'npm run measure') : 'existing-runner',
        reason: 'For an internal rewrite, run existing checks before and after and compare representative outputs if needed.',
        fallback: 'Keep the comparison temporary unless the reference remains useful.',
      });
    }
  }

  if (kinds.boundary.length > 0 || kinds.data.length > 0) {
    addOptional({
      method: 'contract',
      tool: 'existing-runner',
      reason: 'Check boundary contracts, refusals, or real database constraints at the changed seam.',
      fallback: 'Group related boundary cases in one feature test file.',
    });
  }

  if (kinds.ui.length > 0) {
    const browserInfo = tools.browser ?? { declared: false, available: false };
    if (browserInfo.available) {
      addOptional({
        method: 'browser-inspect',
        tool: 'workflow/scripts/browser.mjs',
        reason: 'Inspect rendered states and affected viewports for visual/copy changes, or reuse an existing browser walk for changed interactions.',
        fallback: 'Record viewport, action, and observed result in the handover.',
      });
    } else {
      addUnavailable({
        tool: 'browser',
        declared: Boolean(browserInfo.declared),
        available: false,
        reason: browserInfo.reason ?? (browserInfo.declared
          ? 'Browser helper is installed, but no headless Chrome/Edge executable is available here.'
          : 'Browser helper is not installed in this project.'),
        fallback: 'Specify viewport, action, and expected result for the owner to inspect manually.',
      });
    }
  }

  if (docsOnly && dueProjectChecks.length === 0) {
    addOptional({
      method: 'inspect-docs',
      tool: 'gate:docs',
      reason: 'Docs-only change: gate checks links and stale references; inspect rendered formatting only if layout changed.',
      fallback: 'Report the gate docs check result directly.',
    });
  }

  // 4. Questions for the agent (only what scripts cannot settle)
  if (normScope.source === 'unknown') {
    questions.push('Scope is unknown: pass --files <paths> before editing or re-run after edits.');
  } else if (normScope.provisional) {
    questions.push(`Plan is provisional (pre-edit): re-run ${standalone ? 'cairvio verify --plan' : 'npm run verify -- --plan'} after edits to refresh against the actual diff.`);
  }

  if (kinds.core.length > 0 || kinds.boundary.length > 0 || kinds.data.length > 0) {
    if (reusableTests.length > 0) {
      questions.push('Do the reached tests assert the specific failure this change could introduce, or only load the file?');
    } else if (testSelection.mode === 'none') {
      questions.push('No existing test reaches these code files: name the user-visible failure and choose the smallest lasting check if the risk persists.');
    }
  }

  if (kinds.core.length > 0 && tools.generator?.available) {
    questions.push('Does an independently justified invariant or transformation rule hold across inputs (never assume symmetry from a filename)?');
  }

  if (kinds.ui.length > 0) {
    questions.push('Does this change alter a user journey/interaction or only visual layout/copy?');
  }

  const settled = normScope.source !== 'unknown'
    && !normScope.provisional
    && (docsOnly || configOnly)
    && questions.length === 0;

  return {
    scope: normScope,
    phase,
    lang,
    required,
    reusable,
    optional,
    unavailable,
    questions,
    settled,
    note: 'Planning is read-only. A planned or recommended check never counts as a pass.',
  };
}

/**
 * Render a verification plan as compact, readable plain text.
 * Contains the exact same facts as the JSON output.
 * @param {ReturnType<typeof planVerification>} plan
 * @returns {string}
 */
export function formatPlanText(plan) {
  const out = [];
  const tag = plan.scope.provisional ? ' [provisional]' : '';
  out.push(`Verification plan${tag} (${plan.scope.source}, ${plan.phase}, ${plan.lang})`);
  if (plan.scope.files.length) {
    const shown = plan.scope.files.slice(0, 8);
    const more = plan.scope.files.length > shown.length ? ` (+${plan.scope.files.length - shown.length} more)` : '';
    out.push(`Scope: ${shown.join(', ')}${more}`);
  } else {
    out.push('Scope: unknown (no changed or proposed files)');
  }

  out.push('');
  out.push('Required checks:');
  for (const r of plan.required) {
    out.push(`  - ${r.label} (${r.command}): ${r.reason}`);
  }

  out.push('');
  out.push('Reusable protection:');
  out.push(`  - Tests (${plan.reusable.mode}): ${plan.reusable.note}`);
  if (plan.reusable.tests.length) {
    const shown = plan.reusable.tests.slice(0, 8);
    const more = plan.reusable.tests.length > shown.length ? ` (+${plan.reusable.tests.length - shown.length} more)` : '';
    out.push(`    Files: ${shown.join(', ')}${more}`);
  }
  if (plan.reusable.walks.length) {
    out.push(`  - Browser walks: ${plan.reusable.walks.join(', ')}`);
  }
  out.push(`  - Note: ${plan.reusable.coverageNote}`);

  if (plan.optional.length) {
    out.push('');
    out.push('Optional methods:');
    for (const o of plan.optional) {
      out.push(`  - ${o.method} [${o.tool}]: ${o.reason}`);
      if (o.fallback) out.push(`    Fallback: ${o.fallback}`);
    }
  }

  if (plan.unavailable.length) {
    out.push('');
    out.push('Unavailable tools:');
    for (const u of plan.unavailable) {
      const state = u.declared ? 'declared, not available' : 'not declared';
      out.push(`  - ${u.tool} (${state}): ${u.reason}`);
      if (u.fallback) out.push(`    Fallback: ${u.fallback}`);
    }
  }

  out.push('');
  if (plan.questions.length) {
    out.push('Questions for the agent:');
    for (const q of plan.questions) out.push(`  - ${q}`);
  } else {
    out.push(plan.settled ? 'Questions for the agent: none (settled by scripts).' : 'Questions for the agent: none.');
  }

  out.push('');
  out.push(plan.note);
  return out.join('\n');
}
