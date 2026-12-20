// Layered Cairvio configuration: defaults -> user (~/.cairvio/config.json) -> project (cairvio.json) -> owner (.cairvio/levels.json).
// Enforces scope allowlists, reports file/key/line on errors, tracks per-key provenance, redacts secrets, and writes atomically.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { LEGACY_MARKERS, runtimeRoot } from './project.mjs';
import { loadModuleCatalog, validateModuleChange } from './modules.mjs';
import { isExactVersion } from './versions.mjs';

export const USER_KEYS = [
  'schemaVersion', 'models', 'assignments', 'overrides', 'defaultProfile', 'profiles', 'hosts', 'providers', 'budgets', 'retry',
  'localCoding', 'reviewAgent', 'launcher', 'ports', 'editor', 'ascii',
];
export const PROJECT_KEYS = [
  'schemaVersion', 'version', 'profile', 'language', 'modules', 'agents', 'repo', 'commands',
  'checks', 'roots', 'skipFiles', 'tests', 'ignoreChanged', 'boundaries', 'size', 'budget',
  'deploy', 'board', 'docs', 'map', 'security', 'recovery', 'session', 'project', 'ai', 'licences',
];
export const OWNER_KEYS = ['phase', 'preset', 'replies', 'checks', 'process', 'reach', 'cache'];

const PHASES = ['prototype', 'pilot', 'production'];
const REPLIES = ['plain', 'technical', 'detailed'];
const LEVELS = ['fail', 'advise', 'off'];
const REACH = ['chain', 'direct'];
const CACHE = ['picked', 'all'];
const SIZES = ['always', 'small', 'medium', 'large', 'never'];
const PROCESS_KEYS = ['spec', 'pitch', 'uiBoard', 'review', 'upkeep', 'designs', 'reviewAt'];
const QUALITY_CHECKS = new Set([
  'layers', 'size', 'functions', 'ratchets', 'seams', 'shapes', 'width', 'contracts', 'nesting', 'circles',
  'untested', 'variants', 'budget', 'naming', 'copies', 'reuse', 'settings', 'versions', 'spikes', 'covers',
  'together', 'scope', 'map', 'requests', 'harness', 'surfaces', 'views', 'docs', 'spec', 'errors', 'waits',
  'quality', 'rules', 'lint', 'unused', 'audit', 'starts', 'page weight', 'speed', 'style drift', 'infra',
]);
const SAFETY_STOPS = ['secrets', 'leaks', 'signoff', 'loosened', 'migrations', 'ai', 'image', 'network', 'licences', 'packages', 'typecheck', 'tests'];
const AGENT_ENV_VARS = ['CLAUDECODE', 'CODEX_SANDBOX', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'CAIRVIO_AGENT'];

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function loadDefaults(runtimeRoot) {
  return JSON.parse(readFileSync(join(runtimeRoot, 'defaults/config.json'), 'utf8'));
}

/** Finds the 1-based line number of a JSON key in `text`, or 1 if not found. */
export function findKeyLine(text, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`"${escaped}"\\s*:`).exec(text);
  if (!m) return 1;
  return text.slice(0, m.index).split(/\r?\n/).length;
}

/** Parses JSON with file, line and column on syntax errors. */
export function parseJsonLocated(file, text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    const posMatch = /position (\d+)/i.exec(err.message);
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const before = text.slice(0, pos);
      const lines = before.split(/\r?\n/);
      throw Error(`${file}:${lines.length}:${lines.at(-1).length + 1}: invalid JSON (${err.message})`);
    }
    throw Error(`${file}:1:1: invalid JSON (${err.message})`);
  }
}

/** Validates a single scope document and throws with file, key and line on any problem. */
export function validateScopeDoc(scope, file, doc, rawText = '', { projectChecks = [] } = {}) {
  const loc = key => `${file}:${rawText ? findKeyLine(rawText, key) : 1} (key "${key}")`;
  if (!isPlainObject(doc)) throw Error(`${file}:1: expected a JSON object for ${scope} config`);
  const allowed = scope === 'user' ? USER_KEYS : scope === 'project' ? PROJECT_KEYS : OWNER_KEYS;
  for (const key of Object.keys(doc)) {
    if (!allowed.includes(key)) {
      if (scope === 'user' && (PROJECT_KEYS.includes(key) || OWNER_KEYS.includes(key))) {
        throw Error(`${loc(key)}: "${key}" is not allowed in personal config (~/.cairvio/config.json); personal settings cannot override project or owner rules`);
      }
      if (scope === 'project' && OWNER_KEYS.includes(key) && key !== 'checks') {
        throw Error(`${loc(key)}: "${key}" belongs in .cairvio/levels.json (owner-only), not cairvio.json`);
      }
      throw Error(`${loc(key)}: unknown key "${key}" in ${scope} config`);
    }
  }
  if (scope === 'user') {
    if (doc.schemaVersion !== undefined && doc.schemaVersion !== 1) throw Error(`${loc('schemaVersion')}: expected 1`);
    if (doc.ascii !== undefined && typeof doc.ascii !== 'boolean') throw Error(`${loc('ascii')}: expected boolean`);
    if (doc.editor !== undefined && typeof doc.editor !== 'string') throw Error(`${loc('editor')}: expected string`);
    if (doc.defaultProfile !== undefined && typeof doc.defaultProfile !== 'string') throw Error(`${loc('defaultProfile')}: expected string`);
    if (doc.reviewAgent !== undefined && typeof doc.reviewAgent !== 'string') throw Error(`${loc('reviewAgent')}: expected string`);
    if (doc.ports !== undefined) {
      if (!isPlainObject(doc.ports)) throw Error(`${loc('ports')}: expected object`);
      for (const [pk, pv] of Object.entries(doc.ports)) {
        if (!['main', 'first'].includes(pk)) throw Error(`${loc(pk)}: unknown ports key "${pk}"`);
        if (!Number.isInteger(pv) || pv < 1 || pv > 65535) throw Error(`${loc(pk)}: expected integer port 1..65535`);
      }
    }
    for (const objKey of ['models', 'assignments', 'overrides', 'profiles', 'hosts', 'providers', 'budgets', 'retry', 'localCoding', 'launcher']) {
      if (doc[objKey] !== undefined && !isPlainObject(doc[objKey])) throw Error(`${loc(objKey)}: expected object`);
    }
  } else if (scope === 'project') {
    if (doc.schemaVersion !== 1) throw Error(`${loc('schemaVersion')}: expected 1`);
    if (!isExactVersion(doc.version)) throw Error(`${loc('version')}: expected exact X.Y.Z release version`);
    if (!['solo', 'product', 'team', 'minimal'].includes(doc.profile)) throw Error(`${loc('profile')}: invalid profile`);
    if (!['typescript', 'python', 'go', 'rust'].includes(doc.language)) throw Error(`${loc('language')}: invalid language`);
    const catalog = loadModuleCatalog(runtimeRoot);
    const knownModules = new Set(catalog.keys());
    if (!Array.isArray(doc.modules) || !doc.modules.every(m => typeof m === 'string' && knownModules.has(m))) {
      throw Error(`${loc('modules')}: expected array of known module names (${[...knownModules].join(', ')})`);
    }
    if (new Set(doc.modules).size !== doc.modules.length) {
      throw Error(`${loc('modules')}: duplicate module names are not allowed`);
    }
    try {
      validateModuleChange(catalog, doc.modules);
    } catch (err) {
      throw Error(`${loc('modules')}: ${err.message}`);
    }
    if (doc.agents !== undefined && (!Array.isArray(doc.agents) || !doc.agents.every(a => ['claude', 'codex', 'opencode', 'antigravity'].includes(a)))) {
      throw Error(`${loc('agents')}: expected array of supported agents (claude, codex, opencode, antigravity)`);
    }
    if (doc.repo !== undefined && (typeof doc.repo !== 'string' || !/^[a-z0-9][a-z0-9-]*\/[a-z0-9_][a-z0-9._-]*$/i.test(doc.repo))) {
      throw Error(`${loc('repo')}: expected owner/name`);
    }
    if (doc.commands !== undefined) {
      if (!isPlainObject(doc.commands)) throw Error(`${loc('commands')}: expected object`);
      for (const [ck, cv] of Object.entries(doc.commands)) {
        if (!['test', 'typecheck', 'build'].includes(ck) || typeof cv !== 'string' || !cv.trim()) {
          throw Error(`${loc(ck)}: invalid commands.${ck}`);
        }
      }
    }
    for (const arrKey of ['roots', 'skipFiles', 'ignoreChanged']) {
      if (doc[arrKey] !== undefined && (!Array.isArray(doc[arrKey]) || !doc[arrKey].every(x => typeof x === 'string'))) {
        throw Error(`${loc(arrKey)}: expected array of strings`);
      }
    }
    if (doc.tests !== undefined && typeof doc.tests !== 'string') throw Error(`${loc('tests')}: expected string`);
    for (const arrKey of ['checks', 'boundaries', 'licences']) {
      if (doc[arrKey] !== undefined && !Array.isArray(doc[arrKey])) throw Error(`${loc(arrKey)}: expected array`);
    }
    for (const objKey of ['size', 'budget', 'deploy', 'board', 'docs', 'map', 'security', 'recovery', 'session', 'project', 'ai']) {
      if (doc[objKey] !== undefined && !isPlainObject(doc[objKey])) throw Error(`${loc(objKey)}: expected object`);
    }
  } else if (scope === 'owner') {
    const phase = doc.phase ?? doc.preset;
    if (phase !== undefined && !PHASES.includes(phase)) throw Error(`${loc('phase')}: expected one of ${PHASES.join(', ')}`);
    if (doc.replies !== undefined && !REPLIES.includes(doc.replies)) throw Error(`${loc('replies')}: expected one of ${REPLIES.join(', ')}`);
    if (doc.reach !== undefined && !REACH.includes(doc.reach)) throw Error(`${loc('reach')}: expected one of ${REACH.join(', ')}`);
    if (doc.cache !== undefined && !CACHE.includes(doc.cache)) throw Error(`${loc('cache')}: expected one of ${CACHE.join(', ')}`);
    if (doc.checks !== undefined) {
      if (!isPlainObject(doc.checks)) throw Error(`${loc('checks')}: expected object`);
      const known = new Set([...QUALITY_CHECKS, ...projectChecks]);
      for (const [ck, cv] of Object.entries(doc.checks)) {
        if (SAFETY_STOPS.includes(ck)) throw Error(`${loc(ck)}: "${ck}" is a safety stop and cannot be given a level`);
        if (!known.has(ck)) throw Error(`${loc(ck)}: unknown check "${ck}"`);
        if (!LEVELS.includes(cv)) throw Error(`${loc(ck)}: expected one of ${LEVELS.join(', ')}`);
      }
    }
    if (doc.process !== undefined) {
      if (!isPlainObject(doc.process)) throw Error(`${loc('process')}: expected object`);
      for (const [pk, pv] of Object.entries(doc.process)) {
        if (!PROCESS_KEYS.includes(pk)) throw Error(`${loc(pk)}: unknown process key "${pk}"`);
        if (pk !== 'reviewAt' && !SIZES.includes(pv)) throw Error(`${loc(pk)}: expected one of ${SIZES.join(', ')}`);
      }
    }
  }
}

/**
 * Merges `layer` into `target` in place, recording provenance per leaf key.
 * Plain objects merge recursively; arrays replace whole; explicit false, 0 and "" are preserved.
 */
function mergeLayer(target, layer, meta, provenance, prefix = '') {
  for (const [k, v] of Object.entries(layer ?? {})) {
    if (v === undefined) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v) && Object.keys(v).length > 0) {
      if (!isPlainObject(target[k])) target[k] = {};
      mergeLayer(target[k], v, meta, provenance, path);
    } else {
      target[k] = structuredClone(v);
      const prev = provenance.get(path);
      const history = prev ? [...prev.history, { scope: prev.scope, file: prev.file, value: prev.value }] : [];
      provenance.set(path, { scope: meta.scope, file: meta.file, value: structuredClone(v), history });
    }
  }
}

/** Loads and merges defaults -> user -> project -> owner, returning { effective, scopes, files, provenance }. */
export function loadLayeredConfig(context) {
  const defaults = loadDefaults(context.runtimeRoot);
  const isStandalone = context.mode === 'standalone' && Boolean(context.projectRoot);
  if (isStandalone) {
    for (const legacy of LEGACY_MARKERS) {
      if (existsSync(join(context.projectRoot, legacy))) {
        throw Error('Mixed project layouts: cairvio.json and ' + legacy);
      }
    }
  }
  const files = {
    user: join(context.home, 'config.json'),
    project: isStandalone ? join(context.projectRoot, 'cairvio.json') : null,
    owner: isStandalone ? join(context.projectRoot, '.cairvio/levels.json') : null,
  };
  const readScope = (scope, file, opts) => {
    if (!file || !existsSync(file)) return {};
    const raw = readFileSync(file, 'utf8');
    const doc = parseJsonLocated(file, raw);
    validateScopeDoc(scope, file, doc, raw, opts);
    return doc;
  };
  const userDoc = readScope('user', files.user);
  const projectDoc = readScope('project', files.project);
  const projectChecks = (projectDoc.checks ?? []).map(c => c?.name).filter(Boolean);
  const ownerDoc = readScope('owner', files.owner, { projectChecks });

  const provenance = new Map();
  const effective = { user: {}, project: {}, owner: {} };

  mergeLayer(effective.user, defaults.user, { scope: 'default', file: 'defaults/config.json' }, provenance, 'user');
  mergeLayer(effective.project, defaults.project, { scope: 'default', file: 'defaults/config.json' }, provenance, 'project');
  mergeLayer(effective.owner, defaults.owner, { scope: 'default', file: 'defaults/config.json' }, provenance, 'owner');

  mergeLayer(effective.user, userDoc, { scope: 'user', file: files.user }, provenance, 'user');
  if (files.project && existsSync(files.project)) {
    mergeLayer(effective.project, projectDoc, { scope: 'project', file: files.project }, provenance, 'project');
  }
  if (files.owner && existsSync(files.owner)) {
    mergeLayer(effective.owner, ownerDoc, { scope: 'owner', file: files.owner }, provenance, 'owner');
  }

  return {
    effective,
    scopes: { user: userDoc, project: projectDoc, owner: ownerDoc },
    files,
    provenance,
    defaults,
  };
}

/** True when running inside a coding-agent environment (used to block agent writes to owner-only controls). */
export function isAgentEnvironment(env = process.env) {
  return AGENT_ENV_VARS.some(k => Boolean(env[k] && String(env[k]).trim() && env[k] !== '0'));
}

/** Redacts secret keys and token-shaped values for display. */
export function redactConfig(value, keyName = '') {
  if (/token|secret|password|apikey|api_key|authorization|credential|privatekey/i.test(keyName)) {
    return typeof value === 'string' && value.length === 0 ? '' : '[REDACTED]';
  }
  if (typeof value === 'string') {
    if (/(?:^|\s)(?:sk-|ghp_|gho_|github_pat_|Bearer\s+)\S+/i.test(value)) return '[REDACTED]';
    return value;
  }
  if (Array.isArray(value)) return value.map(item => redactConfig(item));
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactConfig(v, k);
    return out;
  }
  return value;
}

/** Reads a dotted path like `user.ports.main` or `ports.main` from an object. */
export function getByPath(obj, dotted) {
  let cur = obj;
  for (const part of dotted.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object' || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** Sets a dotted path on a cloned object, creating intermediate plain objects. */
export function setByPath(obj, dotted, value) {
  const out = structuredClone(obj);
  const parts = dotted.split('.');
  let cur = out;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(cur[parts[i]])) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts.at(-1)] = value;
  return out;
}

/** Deletes a dotted path from a cloned object, pruning empty parent objects created solely for it. */
export function deleteByPath(obj, dotted) {
  const out = structuredClone(obj);
  const parts = dotted.split('.');
  const stack = [];
  let cur = out;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(cur[parts[i]])) return out;
    stack.push([cur, parts[i]]);
    cur = cur[parts[i]];
  }
  delete cur[parts.at(-1)];
  for (let i = stack.length - 1; i >= 0; i--) {
    const [parent, key] = stack[i];
    if (isPlainObject(parent[key]) && Object.keys(parent[key]).length === 0) delete parent[key];
  }
  return out;
}

/** Infers the scope and normalized key path from a dotted key like `ports.main`, `project.profile`, or `owner.phase`. */
export function resolveKeyScope(dotted, explicitScope = null) {
  const parts = dotted.split('.');
  if (['user', 'project', 'owner'].includes(parts[0]) && parts.length > 1) {
    const scope = parts[0];
    if (explicitScope && explicitScope !== scope) {
      throw Error(`Key "${dotted}" specifies scope "${scope}", conflicting with --scope ${explicitScope}`);
    }
    return { scope, key: parts.slice(1).join('.') };
  }
  const top = parts[0];
  if (explicitScope) return { scope: explicitScope, key: dotted };
  if (USER_KEYS.includes(top)) return { scope: 'user', key: dotted };
  if (OWNER_KEYS.includes(top) && top !== 'checks') return { scope: 'owner', key: dotted };
  if (PROJECT_KEYS.includes(top)) return { scope: 'project', key: dotted };
  throw Error(`Unknown config key "${dotted}". Specify a valid key or --scope user|project|owner.`);
}

/** Atomically writes text to `file` via temp file + rename (with Windows transient-lock retries). */
export function atomicWriteFile(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    writeFileSync(tmp, text, 'utf8');
    for (let i = 0; i < 6; i++) {
      try { renameSync(tmp, file); return; }
      catch (err) {
        if (i === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err?.code)) throw err;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60 * (i + 1));
      }
    }
  } catch (err) {
    try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Validates and atomically updates one key in the target scope file.
 * Refuses owner-scope writes from agent environments.
 * Omits redundant defaults while retaining explicit overrides of inherited values.
 */
export function setScopedValue(context, dottedKey, value, { scope: explicitScope = null, env = process.env } = {}) {
  const { scope, key } = resolveKeyScope(dottedKey, explicitScope);
  if (scope === 'owner' && isAgentEnvironment(env)) {
    throw Error('Refused: .cairvio/levels.json is owner-only and cannot be modified by an agent through cairvio config.');
  }
  const loaded = loadLayeredConfig(context);
  const file = loaded.files[scope];
  if (!file) throw Error(`Cannot write ${scope} config outside a Cairvio project.`);

  const current = existsSync(file) ? parseJsonLocated(file, readFileSync(file, 'utf8')) : {};
  const defaultVal = getByPath(loaded.defaults[scope], key);
  const inheritedVal = scope === 'project' ? getByPath(loaded.effective.user, key) : undefined;
  const requiredProjectKeys = new Set(['schemaVersion', 'version', 'profile', 'language', 'modules']);
  const topKey = key.split('.')[0];

  let next;
  if (
    scope !== 'owner' &&
    defaultVal !== undefined &&
    deepEqual(value, defaultVal) &&
    (inheritedVal === undefined || deepEqual(inheritedVal, defaultVal)) &&
    !(scope === 'project' && requiredProjectKeys.has(topKey))
  ) {
    // Omit redundant default when not overriding an inherited preference or required project field
    next = deleteByPath(current, key);
  } else {
    next = setByPath(current, key, value);
  }
  if (scope === 'user' && next.schemaVersion === undefined && Object.keys(next).length > 0) {
    next = { schemaVersion: 1, ...next };
  }
  const serialized = JSON.stringify(next, null, 2) + '\n';
  const projectChecks = (loaded.scopes.project.checks ?? []).map(c => c?.name).filter(Boolean);
  validateScopeDoc(scope, file, next, serialized, { projectChecks });
  atomicWriteFile(file, serialized);
  return { scope, key, file, value };
}
