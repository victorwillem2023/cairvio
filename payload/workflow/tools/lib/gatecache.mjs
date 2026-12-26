// Content-addressed per-file analysis cache for gate.mjs and scripts/shape.mjs.
// Stores pure per-file facts (line counts, function lengths/depths/body hashes, and JS/TS raw import lists)
// keyed by git blob SHA or content digest, so unchanged files are not re-parsed on every run or across worktrees.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { functionsIn } from './funclen.mjs';
import { importsOf, isNodeModule, lazyImportsOf, resolveGo, resolveImport, resolvePython, resolveRust, rustUses, typeImportsOf } from './graph.mjs';
import { allowanceUsed, byKind, limitOf, lineCount, measureOf, readsFile, workLineCount } from './size.mjs';

/** What reads the files: when one of these changes, by an update of the kit, what was kept no longer counts. */
const READERS = ['gatecache.mjs', 'funclen.mjs', 'graph.mjs', 'size.mjs'];
const MAX_ENTRIES = 20_000;
const CONTROL = /^\s*(?:\}\s*)?(?:else\s+)?(?:if|for|while|switch|match|loop|try|with)\b/;
const NON_JS = /\.(?:rs|py|go|gd|cs)$/;

const hash = (text) => createHash('sha1').update(text).digest('hex');
const VERSION = hash(READERS.map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\0'));

function indentStep(lines) {
  let step = 0;
  for (const l of lines) {
    const lead = /^[ \t]*/.exec(l)[0];
    if (!lead || !l.trim() || /^\s*(?:\*|\/\*|\/\/|#)/.test(l)) continue;
    const w = lead.includes('\t') ? lead.replace(/ /g, '').length : lead.length;
    if (!step || w < step) step = w;
  }
  return step || 2;
}

const indentWidth = (l) => {
  const lead = /^[ \t]*/.exec(l)[0];
  return lead.includes('\t') ? lead.replace(/ /g, '').length : lead.length;
};

/** Computes pure per-file metrics in a single pass over the file text. */
export function analyzeFile(file, text, { keepBraces = false } = {}) {
  const lines = text.split('\n');
  const step = indentStep(lines);
  const funcs = functionsIn(file, text).map((f) => {
    const len = f.to - f.from + 1;
    const base = indentWidth(lines[f.from]);
    let depth = 0;
    for (let i = f.from + 1; i <= f.to; i++) {
      if (CONTROL.test(lines[i])) depth = Math.max(depth, Math.round((indentWidth(lines[i]) - base) / step));
    }
    const body = len >= 2 ? lines.slice(f.from + 1, f.to + 1).join('\n').replace(/\s+/g, ' ').trim() : null;
    return { name: f.name, len, depth, ...(body !== null ? { bodyHash: createHash('sha256').update(body).digest('hex').slice(0, 16) } : {}) };
  });
  const js = !NON_JS.test(file);
  return {
    rawLines: lineCount(text),
    workLines: workLineCount(text),
    funcs,
    ...(js ? {
      imports: importsOf(text),
      lazy: lazyImportsOf(text, { keepBraces }),
      types: typeImportsOf(text, { keepBraces }),
    } : {}),
  };
}

/**
 * Returns tracked git blob SHAs for clean regular working-tree files under `roots` (in one fast git ls-files + diff pair).
 * Symlinks (120000), submodules (160000), dirty, and untracked files are omitted so callers read them from disk.
 */
export function cleanBlobShas(root, roots = [], env = process.env) {
  const args = roots.length ? ['--', ...roots] : [];
  const opts = { cwd: root, env, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] };
  const shas = new Map();
  try {
    const staged = execFileSync('git', ['ls-files', '-s', '-z', ...args], opts);
    for (const row of staged.split('\0')) {
      if (!row) continue;
      const tab = row.indexOf('\t');
      if (tab < 0) continue;
      const [mode, sha] = row.slice(0, tab).split(' ');
      const file = row.slice(tab + 1);
      if ((mode === '100644' || mode === '100755') && sha && file) shas.set(file, sha);
    }
    const dirty = execFileSync('git', ['diff', '--name-only', '-z', ...args], opts);
    for (const file of dirty.split('\0')) if (file) shas.delete(file);
  } catch { shas.clear(); /* never return unpruned SHAs if ls-files or diff failed */ }
  return shas;
}

/** Opens a persistent content-addressed analysis cache stored as JSON (merging primary + tmpdir fallback so a read-only primary never shadows fallback). */
export function openAnalysisCache(cacheFile, { keepBraces = false } = {}) {
  const fallback = cacheFile ? join(tmpdir(), 'cairvio-analysis-cache', `${hash(cacheFile).slice(0, 16)}.json`) : null;
  const targets = [cacheFile, fallback].filter(Boolean);
  let entries = {};
  let dirty = false;
  for (const file of targets) {
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (parsed?.version === VERSION && parsed.entries && typeof parsed.entries === 'object') Object.assign(entries, parsed.entries);
    } catch { /* corrupt cache is safely ignored and rebuilt */ }
  }
  const kb = keepBraces ? '1' : '0';
  const keyOf = (file, sha) => `${kb}:${NON_JS.test(file) ? file.slice(file.lastIndexOf('.')) : 'js'}:${sha}`;

  return {
    get(file, sha, readText) {
      const digest = sha ?? hash(readText());
      const key = keyOf(file, digest);
      const hit = entries[key];
      if (hit) return hit;
      const computed = analyzeFile(file, readText(), { keepBraces });
      entries[key] = computed;
      dirty = true;
      return computed;
    },
    save() {
      if (!dirty || !targets.length) return;
      const keys = Object.keys(entries);
      if (keys.length > MAX_ENTRIES) {
        const keep = keys.slice(keys.length - MAX_ENTRIES);
        entries = Object.fromEntries(keep.map((k) => [k, entries[k]]));
      }
      const payload = JSON.stringify({ version: VERSION, entries });
      for (const file of targets) {
        const tmp = `${file}.${process.pid}.tmp`;
        try {
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(tmp, payload);
          renameSync(tmp, file);
          dirty = false;
          return;
        } catch {
          try { rmSync(tmp, { force: true }); } catch { /* ignore cleanup error */ }
        }
      }
    },
  };
}

/** Map-compatible lazy view over `codePaths` so `keys()`/`has()` avoid disk I/O while `get()`/iteration always return strings. */
class LazyFilesMap extends Map {
  constructor(paths, readText) { super(); this._read = readText; for (const p of paths) super.set(p, undefined); }
  get(key) {
    if (!super.has(key)) return undefined;
    let val = super.get(key);
    if (val === undefined) { val = this._read(key); super.set(key, val); }
    return val;
  }
  *entries() { for (const k of super.keys()) yield [k, this.get(k)]; }
  *values() { for (const k of super.keys()) yield this.get(k); }
  [Symbol.iterator]() { return this.entries(); }
  forEach(cb, thisArg) { for (const [k, v] of this.entries()) cb.call(thisArg, v, k, this); }
}

/** Builds the exact same graph as buildGraph(), using cached raw import lists for JS/TS files. */
export function buildGraphFromCache(codePaths, others, { aliases = [], keepBraces = false, getAnalysis, readText, files = null }) {
  const known = new Set([...codePaths, ...others]);
  const graphFiles = files ?? new LazyFilesMap(codePaths, readText);
  const imports = new Map(), nodeImports = new Map(), importedBy = new Map(), uses = new Map();
  const lazy = new Map(), types = new Map(), typeUses = new Map(), lazyUses = new Map();
  const link = (file, to) => { if (!importedBy.has(to)) importedBy.set(to, new Set()); importedBy.get(to).add(file); };

  for (const file of codePaths) {
    const resolved = [], nodes = [];
    if (NON_JS.test(file)) {
      const text = readText(file);
      graphFiles.set(file, text);
      if (file.endsWith('.rs')) {
        for (const to of resolveRust(file, text, known)) { resolved.push(to); link(file, to); }
        uses.set(file, rustUses(text).filter((u) => !/^(?:crate|super|self)\b/.test(u)));
      } else if (/\.(?:gd|cs)$/.test(file)) uses.set(file, []); // which script loads which is not read
      else {
        const r = file.endsWith('.py') ? resolvePython(file, text, known) : resolveGo(file, text, known);
        for (const to of r.files) { resolved.push(to); link(file, to); }
        uses.set(file, r.uses);
      }
      imports.set(file, resolved);
      nodeImports.set(file, nodes);
      continue;
    }
    const info = getAnalysis(file);
    const outside = [];
    const later = new Set(info.lazy ?? []), forTypes = new Set(info.types ?? []);
    const lazyTo = new Set(), nowTo = new Set(), typeTo = new Set(), valueTo = new Set(), typeOut = new Set(), valueNode = new Set();
    const lazyOut = new Set(), nowNode = new Set();
    for (const spec of info.imports ?? []) {
      if (isNodeModule(spec)) {
        const node = spec.startsWith('node:') ? spec : 'node:' + spec;
        nodes.push(node); outside.push(spec);
        if (forTypes.has(spec)) typeOut.add(spec).add(node); else valueNode.add(node).add(node.slice(5));
        if (later.has(spec)) lazyOut.add(spec).add(node); else if (!forTypes.has(spec)) nowNode.add(node).add(node.slice(5));
        continue;
      }
      const to = resolveImport(file, spec, known, aliases);
      if (!to) { if (!spec.startsWith('.')) { outside.push(spec); if (forTypes.has(spec)) typeOut.add(spec); if (later.has(spec)) lazyOut.add(spec); } continue; }
      resolved.push(to);
      if (later.has(spec)) lazyTo.add(to); else nowTo.add(to);
      if (forTypes.has(spec)) typeTo.add(to); else valueTo.add(to);
      link(file, to);
    }
    for (const to of nowTo) lazyTo.delete(to);
    for (const to of valueTo) typeTo.delete(to);
    for (const node of valueNode) typeOut.delete(node);
    if (lazyTo.size) lazy.set(file, lazyTo);
    if (typeTo.size) types.set(file, typeTo);
    if (typeOut.size) typeUses.set(file, typeOut);
    for (const node of nowNode) lazyOut.delete(node);
    if (lazyOut.size) lazyUses.set(file, lazyOut);
    uses.set(file, outside);
    imports.set(file, resolved);
    nodeImports.set(file, nodes);
  }
  return { files: graphFiles, known, imports, nodeImports, importedBy, uses, lazy, types, typeUses, lazyUses };
}

/** Same output as longFunctions(), computed from cached per-file analysis. */
export function longFunctionsFromCache(paths, max, getAnalysis) {
  const out = {};
  for (const file of paths) {
    const seen = new Map();
    for (const f of getAnalysis(file).funcs) {
      if (f.len < max) continue;
      const n = (seen.get(f.name) ?? 0) + 1;
      seen.set(f.name, n);
      out[`${file}:${f.name}${n > 1 ? '#' + n : ''}`] = f.len;
    }
  }
  return out;
}

/** Same output as deepFunctions(), computed from cached per-file analysis. */
export function deepFunctionsFromCache(paths, max, getAnalysis) {
  const out = {};
  for (const file of paths) {
    const seen = new Map();
    for (const f of getAnalysis(file).funcs) {
      const n = (seen.get(f.name) ?? 0) + 1;
      seen.set(f.name, n);
      if (f.depth > max) out[`${file}:${f.name}${n > 1 ? '#' + n : ''}`] = f.depth;
    }
  }
  return out;
}

/** Same output as copiedFunctions(), computed from cached function body hashes. */
export function copiedFunctionsFromCache(paths, minLines, getAnalysis) {
  const byBody = new Map();
  for (const file of paths) {
    for (const f of getAnalysis(file).funcs) {
      if (f.len < minLines || !f.bodyHash) continue;
      if (!byBody.has(f.bodyHash)) byBody.set(f.bodyHash, []);
      byBody.get(f.bodyHash).push(`${file}:${f.name}`);
    }
  }
  return [...byBody.values()].filter((g) => g.length > 1);
}

/** Same output as oversize() for code files, computed from cached line counts. */
export function oversizeFromCache(paths, max, baseline, getAnalysis, readText, isCode = () => true) {
  const useWork = measureOf(baseline) === workLineCount;
  const countFallback = byKind(measureOf(baseline), isCode);
  const out = {};
  for (const file of paths) {
    const n = isCode(file) ? (useWork ? getAnalysis(file).workLines : getAnalysis(file).rawLines) : countFallback(readText(file), file);
    if (n > max) out[file] = n;
  }
  return out;
}

/** Drop-in cached replacement for sizeSetup() in gate.mjs. */
export function sizeSetupFromCache(files, settings, baseline, matches, getAnalysis, isCode = () => true) {
  const sizeFiles = new Map([...files].filter(([f]) => readsFile(f, settings.include, matches, isCode)));
  const allowance = settings.allowance ?? 0;
  const limit = limitOf(settings, measureOf(baseline));
  const sizes = oversizeFromCache([...sizeFiles.keys()], limit, baseline, getAnalysis, (f) => sizeFiles.get(f), isCode);
  return { sizeFiles, limit, sizes, allow: { allowance, total: settings.allowanceTotal ?? allowance * 5, used: allowanceUsed(baseline.allowed) } };
}
