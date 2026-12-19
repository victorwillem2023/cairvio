// The settings part of install.mjs: Claude Code's allow and deny rules, workflow/config.json (a UI framework's boards, another
// language's commands, on --update the settings the kit has and the project lacks, each module's own settings, and the CLAUDE.md
// budget the kit's doc move grew), and the project files written once (Dependabot, .gitignore lines, .gitattributes). Each
// function gets what it works on as arguments; install.mjs runs them in order.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { moduleNeeds } from './install-choices.mjs';

// the commands the kit's own checks had before, by name: a project still on one of them gets the new one on --update
export const OLD_COMMANDS = { unused: ['npx --no-install knip --no-progress'], audit: ['npm audit --audit-level=high'] };
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
export { formatJson, rewriteJson } from './payload/workflow/tools/lib/jsonlayout.mjs';
import { formatJson, rewriteJson } from './payload/workflow/tools/lib/jsonlayout.mjs';
import { FILES } from './payload/workflow/tools/lib/config.mjs';
import { rulesFileOf } from './payload/workflow/tools/lib/agents.mjs';
import { CODE_KEYS, OK_FILE, acceptText, looserRules } from './payload/workflow/tools/lib/loosened.mjs';
const writeJson = (p, v) => writeFileSync(p, existsSync(p) ? rewriteJson(readFileSync(p, 'utf8'), v) : `${formatJson(v)}\n`);

/** The kit's Claude Code settings: its allow and deny rules and its hooks (starter/settings.local.json in the kit). */
export const kitClaudeSettings = (kit) => readJson(join(kit, 'starter', 'settings.local.json'));

/**
 * Claude Code's settings: the kit's allow and deny rules and its hooks (the stop points) live in the tracked .claude/settings.json,
 * so a commit carries them to every clone and session (settings.local.json is often not in git, and is each person's own). An
 * update adds the ones the project lacks there, and takes the kit's own out of settings.local.json (a project before 3.3 had them
 * there; the person's own rules and hooks there stay). Returns the lines to report.
 */
export function addClaudeRules({ target, kit }) {
  const shared = join(target, '.claude', 'settings.json');
  const local = join(target, '.claude', 'settings.local.json');
  if (!existsSync(shared) && !existsSync(local)) return [];
  const kits = kitClaudeSettings(kit);
  const mine = existsSync(shared) ? readJson(shared) : {};
  mine.permissions ??= {};
  const added = [];
  for (const kind of ['allow', 'deny']) {
    const list = (mine.permissions[kind] ??= []);
    for (const r of kits.permissions?.[kind] ?? []) if (!list.includes(r)) { list.push(r); added.push(`${kind} ${r}`); }
  }
  // the kit's hooks the project lacks, by their command; the project's own stay
  const kitCommands = Object.values(kits.hooks ?? {}).flat().flatMap((g) => (g.hooks ?? []).map((h) => h.command));
  for (const [event, groups] of Object.entries(kits.hooks ?? {})) for (const g of groups) {
    const have = (mine.hooks ??= {})[event] ??= [];
    const known = have.flatMap((x) => (x.hooks ?? []).map((h) => h.command));
    const missing = (g.hooks ?? []).filter((h) => !known.includes(h.command));
    if (missing.length) { have.push({ ...g, hooks: missing }); added.push(`hook ${event}: ${missing.map((h) => h.command).join(', ')}`); }
  }
  if (added.length || !existsSync(shared)) { mkdirSync(dirname(shared), { recursive: true }); writeJson(shared, mine); }
  const moved = existsSync(local) ? takeKitsOut(local, kits, kitCommands) : 0;
  return [...(added.length ? [`.claude/settings.json (tracked): ${added.join(', ')}`] : []),
    ...(moved ? [`the kit's ${moved} rules and hooks moved from .claude/settings.local.json to .claude/settings.json; yours stay there`] : [])];
}

/** Takes the kit's rules and hooks out of a settings file, keeping the person's own: how many were taken out. */
function takeKitsOut(file, kits, kitCommands) {
  const s = readJson(file);
  let n = 0;
  for (const kind of ['allow', 'deny']) {
    const before = s.permissions?.[kind]?.length ?? 0;
    if (s.permissions?.[kind]) s.permissions[kind] = s.permissions[kind].filter((r) => !(kits.permissions?.[kind] ?? []).includes(r));
    n += before - (s.permissions?.[kind]?.length ?? 0);
  }
  for (const [event, groups] of Object.entries(s.hooks ?? {})) {
    s.hooks[event] = groups.map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => { const kits = kitCommands.includes(h.command); if (kits) n++; return !kits; }) }))
      .filter((g) => g.hooks.length);
    if (!s.hooks[event].length) delete s.hooks[event];
  }
  if (n) writeJson(file, s);
  return n;
}

/**
 * workflow/config.json, after the files are copied. A config just written: a UI framework draws /ui variants as components, another
 * language gets its commands. On --update: the settings the kit has and the project lacks (a whole key, or a check or import rule
 * by its name; nothing is changed), and the CLAUDE.md budget grows by the bytes the kit's doc move alone added. Always: each
 * module's own settings (modules/<name>/config.json). Returns the settings added, one line each.
 */
export function settleConfig({ target, kit, fill, langConfig, framework, modules, update, justWritten, claudeGrowth }) {
  const cfgPath = join(target, 'workflow/config.json');
  const added = [];
  // (written again only when something changes, so a fresh config keeps the starter's own layout)
  if (justWritten) {
    const cfg = readJson(cfgPath);
    const ui = framework && cfg.ui;
    if (ui) cfg.ui.boards = 'components';
    if (ui || langConfig) writeJson(cfgPath, { ...cfg, ...(langConfig ?? {}) });
  }
  if (update && !justWritten) {
    const mine = readJson(cfgPath);
    const was = structuredClone(mine);
    const kits = { ...JSON.parse(fill(readFileSync(join(kit, 'starter', 'workflow/config.json'), 'utf8'))), ...(langConfig ?? {}) };
    for (const [k, v] of Object.entries(kits)) {
      if (!(k in mine)) {
        mine[k] = k === 'checks' ? v.filter((c) => c.name !== 'lint') : v;
        // a project that has a UI framework draws its /ui variants as components, as a new install would set it
        if (k === 'ui' && framework) mine.ui = { ...v, boards: 'components' };
        added.push(k === 'ui' && framework ? 'ui (boards: components, because the project has a UI framework)' : k);
        continue;
      }
      // an import rule the kit has and the project lacks, by its name (a folder the project does not have matches nothing)
      if (k === 'boundaries') for (const r of v) {
        const same = mine.boundaries.find((x) => x.name === r.name);
        if (!same) { mine.boundaries.push(r); added.push(`import rule: ${r.name}`); }
        // the kit's own rule, by its name, that the kit has since given a stated exception: the exception is added, nothing else
        else if (r.except && !same.except) { same.except = r.except; added.push(`import rule "${r.name}": except ${r.except.join(', ')}`); }
      }
      if (k === 'checks') for (const c of v) if (c.name !== 'lint' && !mine.checks.some((x) => x.name === c.name)) { mine.checks.push(c); added.push(`checks: ${c.name}`); }
      // a card type the skills offer (spike, say) that the project's board does not know yet: added, never one taken away
      if (k === 'board' && Array.isArray(v.types) && Array.isArray(mine.board?.types)) for (const t of v.types) {
        if (!mine.board.types.includes(t)) { mine.board.types.push(t); added.push(`board.types: ${t} (its label goes on GitHub with npm run board -- --init)`); }
      }
      // kit 2.9: the docs' subject folders are checked like the top of docs/ (the doc-layout folders the kit's include names)
      if (k === 'docs' && Array.isArray(mine.docs?.include)) for (const g of v.include.filter((x) => /^docs\/[a-z]+\/\*\.md$/.test(x))) {
        if (!mine.docs.include.includes(g)) { mine.docs.include.push(g); added.push(`docs.include: ${g}`); }
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof mine[k] === 'object') for (const [kk, vv] of Object.entries(v)) if (!(kk in mine[k]) && ['functions', 'copies', 'session', 'size', 'harness'].includes(k)) { mine[k][kk] = vv; added.push(`${k}.${kk}`); }
    }
    // the kit's own doc move made CLAUDE.md longer (its paths): when that takes it over its budget, the budget grows by exactly that
    // much, so the gate fails a project for what it wrote, never for the kit's move
    const rulesFile = rulesFileOf(target);
    const budget = mine.budget?.[rulesFile];
    const claudeSize = existsSync(join(target, rulesFile)) ? Buffer.byteLength(readFileSync(join(target, rulesFile), 'utf8')) : 0;
    if (claudeGrowth > 0 && typeof budget === 'number' && claudeSize > budget && claudeSize - claudeGrowth <= budget) {
      mine.budget[rulesFile] = budget + claudeGrowth;
      added.push(`budget.${rulesFile} ${budget} -> ${budget + claudeGrowth} (the ${claudeGrowth} bytes the kit's own text added)`);
    }
    if (added.length) writeJson(cfgPath, mine);
    // what the kit itself loosened (an exception on its own rule, the budget for its own text) is accepted with it, so the
    // gate's loosened stop never fails a project for the update (lib/loosened.mjs)
    const loose = looserRules(was, mine, [...FILES.rules.keys, ...CODE_KEYS]);
    if (loose.length) {
      const okPath = join(target, OK_FILE);
      writeFileSync(okPath, acceptText(loose, existsSync(okPath) ? readFileSync(okPath, 'utf8') : null, new Date().toISOString().slice(0, 10)));
    }
  }
  // a module's own settings, on a new install and an update alike: a key the project lacks is added whole; "egress" adds its hosts
  // to security.egress when the project keeps an outbound allowlist
  const mine = readJson(cfgPath);
  let changed = false;
  for (const m of modules) {
    const file = join(kit, 'modules', m, 'config.json');
    if (!existsSync(file)) continue;
    const { egress = [], ...rest } = readJson(file);
    for (const [k, v] of Object.entries(rest)) if (!(k in mine)) { mine[k] = v; added.push(`${k} (the ${m} module)`); changed = true; }
    if (Array.isArray(mine.security?.egress)) for (const h of egress) if (!mine.security.egress.includes(h)) { mine.security.egress.push(h); added.push(`security.egress: ${h} (the ${m} module)`); changed = true; }
  }
  if (changed) writeJson(cfgPath, mine);
  return added;
}

/**
 * The project files written once, then the project's: Dependabot (only without Renovate, which would double every pull request),
 * the kit's .gitignore lines it lacks, and .gitattributes (LF everywhere, Windows scripts CRLF). Returns a hint when an existing
 * .gitattributes lacks LF, else ''.
 */
const KNIP_CONFIGS = ['knip.json', 'knip.jsonc', '.knip.json', '.knip.jsonc', 'knip.ts', 'knip.js', 'knip.config.ts', 'knip.config.js'];
/**
 * knip's start files, read from the build (a TypeScript project with no knip config of its own): the files a script that
 * package.json runs or vite.config names as entry points, and index.html's module script. Without them knip calls the whole app
 * unused. Written once as knip.json (with knip's usual start files beside them); never over a config the project has.
 */
export function knipEntries(target, kitKnip = null) {
  const read = (f) => { try { return readFileSync(join(target, f), 'utf8'); } catch { return ''; } };
  const pkg = (() => { try { return JSON.parse(read('package.json')); } catch { return {}; } })();
  // the project's own knip config is left alone; the kit's (as it wrote it, `kitKnip`, with no start files yet) is filled in
  const kits = (f) => f === 'knip.json' && kitKnip != null && read(f).replace(/\r\n/g, '\n').trim() === kitKnip.replace(/\r\n/g, '\n').trim();
  if (pkg.knip || KNIP_CONFIGS.some((f) => existsSync(join(target, f)) && !kits(f))) return null;
  const scripts = Object.values(pkg.scripts ?? {}).join('\n');
  const ran = [...scripts.matchAll(/\bnode\s+([\w./-]+\.m?[jt]s)\b/g)].map((m) => m[1]).filter((f) => !f.startsWith('workflow/tools/'));
  const texts = [scripts, ...ran.map(read), ...['vite.config.ts', 'vite.config.js', 'vite.config.mjs'].map(read)];
  // the files the scripts run are start files themselves; the paths named in them and in vite.config too
  const found = new Set(ran.map((f) => f.replace(/^\.\//, '')));
  for (const t of texts) for (const m of t.matchAll(/['"`](?:\.\/)?((?:src|app|web|client|server)\/[\w./-]+\.(?:m?[jt]sx?))['"`]/g)) found.add(m[1]);
  for (const m of read('index.html').matchAll(/<script[^>]*type=["']module["'][^>]*src=["']\/?([\w./-]+)["']/g)) found.add(m[1]);
  const entries = [...found].filter((f) => existsSync(join(target, f))).sort();
  return entries.length ? entries : null;
}

/** The path an ignore line is about, with its "!", the leading "/" and a trailing "/", "/*" or "/**" taken off: "dist" for "/dist/**". */
const ignoredPath = (l) => l.trim().replace(/^!/, '').replace(/^\//, '').replace(/\/(?:\*\*?)?$/, '');
/**
 * The kit's .gitignore lines a project's .gitignore lacks (`add`), and the kit's lines left out because the project already has a
 * rule of its own for that path (`kept`): "!dist/engine.js" or "/dist" means the project decided what of dist/ is committed (a
 * package commits its built file), so the kit's "dist/" would undo that. A comment goes in only with a line of its group that is added.
 */
export function gitignoreAdditions(existing, lines) {
  const mine = existing.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const have = new Set(mine);
  // the same path, or a "!" line inside it (what of the folder is committed); "dist/*.map" ignores less, so dist/ still goes in
  const ruled = (l) => { const p = ignoredPath(l); return !/[*?[]/.test(p) && mine.some((m) => { const q = ignoredPath(m); return q === p || (m.startsWith('!') && q.startsWith(`${p}/`)); }); };
  const kept = lines.filter((l) => !l.startsWith('#') && !have.has(l.trim()) && ruled(l));
  const wanted = (l) => !have.has(l.trim()) && !kept.includes(l);
  const add = lines.filter((l, i) => {
    if (!l.startsWith('#')) return wanted(l);
    for (let j = i + 1; j < lines.length && !lines[j].startsWith('#'); j++) if (wanted(lines[j])) return !existing.split(/\r?\n/).some((x) => x.trim() === l.trim());
    return false;
  });
  return { add, kept };
}

export function writeProjectFiles({ target, kit, lang, langs, modules, update, done, projectNode }) {
  let knipNote = '';
  const kitKnip = existsSync(join(kit, 'starter-ts', 'knip.json')) ? readFileSync(join(kit, 'starter-ts', 'knip.json'), 'utf8') : null;
  const entries = lang === 'ts' ? knipEntries(target, kitKnip) : null;
  if (entries) {
    const usual = ['{index,cli,main}.{js,mjs,cjs,jsx,ts,tsx,mts,cts}', 'src/{index,cli,main}.{js,mjs,cjs,jsx,ts,tsx,mts,cts}'];
    // the kit's knip.json keeps its ignore lists and gains the start files; a project with none gets them on their own
    const own = existsSync(join(target, 'knip.json')) ? JSON.parse(readFileSync(join(target, 'knip.json'), 'utf8')) : {};
    writeFileSync(join(target, 'knip.json'), `${formatJson({ entry: [...entries, ...usual], ...own })}\n`);
    if (!done.added.includes('knip.json')) done.added.push('knip.json');
    knipNote = `  knip.json: the unused check starts from the files the build starts from (${entries.join(', ')}); add any it missed`;
  }
  const hint = writeProjectFilesRest({ target, kit, lang, langs, modules, update, done, projectNode });
  return [knipNote, hint].filter(Boolean).join('\n');
}

function writeProjectFilesRest({ target, kit, lang, langs, modules, update, done, projectNode }) {
  // the kit's .tool-versions, just written, never contradicts the Node the project already names (engines, Dockerfile, .nvmrc)
  const tv = join(target, '.tool-versions');
  if (projectNode && done.added.includes('.tool-versions') && existsSync(tv)) {
    const kitMajor = Number(/nodejs\s+(\d+)/.exec(readFileSync(tv, 'utf8'))?.[1]);
    // engines ">=24" is a floor the kit's Node keeps: only a version the project names, or a floor above the kit's, changes it
    let floor = false;
    try { floor = projectNode.from === 'package.json engines' && /^\s*>=?\s*\d/.test(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).engines.node); } catch { /* none */ }
    if (kitMajor && kitMajor !== projectNode.major && !(floor && kitMajor > projectNode.major)) writeFileSync(tv, readFileSync(tv, 'utf8').replace(/^nodejs\s+\S+/m, `nodejs ${projectNode.major}`));
  }
  const botPath = join(target, '.github', 'dependabot.yml');
  if (!existsSync(botPath) && !existsSync(join(target, 'renovate.json'))) {
    const kinds = [langs[lang].dependabot ?? 'npm', 'github-actions', ...moduleNeeds(modules).dependabot];
    mkdirSync(dirname(botPath), { recursive: true });
    writeFileSync(botPath, '# Dependency updates: one small pull request a week per kind; the gate runs on each. Merge it on GitHub when it is green.\nversion: 2\nupdates:\n'
      + kinds.map((k) => `  - package-ecosystem: ${k}\n    directory: /\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 7\n    groups:\n      all:\n        patterns: ["*"]\n`).join(''));
    done.added.push('.github/dependabot.yml');
  }
  const giPath = join(target, '.gitignore');
  const lines = [...readFileSync(join(kit, 'starter', 'gitignore.txt'), 'utf8').split(/\r?\n/), ...(langs[lang].gitignore ?? [])].filter((l) => l.trim());
  const { add, kept } = gitignoreAdditions(existsSync(giPath) ? readFileSync(giPath, 'utf8') : '', lines);
  done.gitignoreKept = kept;
  if (add.length) writeFileSync(giPath, `${existsSync(giPath) ? readFileSync(giPath, 'utf8').replace(/\n?$/, '\n') : ''}${add.join('\n')}\n`);
  // line endings: LF everywhere, in the repository and on disk, whatever git's own setting says (Git for Windows sets
  // core.autocrlf=true, which made every `git add` warn "LF will be replaced by CRLF"); Windows scripts are the one exception
  const gaPath = join(target, '.gitattributes');
  if (!existsSync(gaPath)) {
    writeFileSync(gaPath, '# Line endings: LF in the repository and on disk on every computer, whatever git\'s own core.autocrlf says.\n'
      + '# Windows scripts are the exception: cmd.exe wants CRLF.\n* text=auto eol=lf\n*.cmd text eol=crlf\n*.bat text eol=crlf\n'
      + '*.png binary\n*.jpg binary\n*.gif binary\n*.ico binary\n*.webp binary\n*.woff2 binary\n*.pdf binary\n');
    done.added.push('.gitattributes');
    return '';
  }
  return update && !/eol=lf/.test(readFileSync(gaPath, 'utf8')) ? '  .gitattributes has no `* text=auto eol=lf`: without it git on Windows warns "LF will be replaced by CRLF" on every add' : '';
}

/** 5.x compatibility staging: rewrites kit-repo test imports back to installed ../../workflow/ paths. */
export const stageLegacyKitTest = (text) => text
  .replace(/(from\s+|import\(\s*|new URL\(\s*)(['"])(?:\.\.\/)+payload\/workflow\//g, '$1$2../../workflow/')
  .replace(/(from\s+|import\(\s*|new URL\(\s*)(['"])(?:\.\.\/)+modules\/[^/]+\/payload\/workflow\//g, '$1$2../../workflow/');

/**
 * --check: the machinery files of the kit (its payload and the modules') that are missing in the project or differ, line endings
 * aside; `chosenOut` leaves out what the project chose not to have.
 */
export function machineryDiffs({ kit, target, modules, fill, text, walk, chosenOut = () => false }) {
  const same = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');
  const roots = [
    [join(kit, 'payload'), '', false],
    [join(kit, 'tests', 'kit'), 'workflow/tests/', true],
    ...modules.map((m) => [join(kit, 'modules', m, 'payload'), '', false]),
    ...modules.map((m) => [join(kit, 'tests', 'modules', m), 'workflow/tests/', true]),
  ].filter(([d]) => existsSync(d));
  const lines = [];
  for (const [from, prefix, isTest] of roots) for (const src of walk(from)) {
    const rel = prefix + relative(from, src).replace(/\\/g, '/');
    // what the project chose not to have (a part left out, a stage not reached, a file it skips) is not missing
    if (chosenOut(rel)) continue;
    const dest = join(target, rel);
    if (!existsSync(dest)) lines.push(`missing  ${rel}`);
    else if (text.test(src)) {
      const want = fill(readFileSync(src, 'utf8'), src);
      if (!same(isTest ? stageLegacyKitTest(want) : want, readFileSync(dest, 'utf8'))) lines.push(`differs  ${rel}`);
    }
  }
  return lines;
}
