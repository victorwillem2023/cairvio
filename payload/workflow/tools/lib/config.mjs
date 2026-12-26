// The project's settings: the files in workflow/config/, one per question the owner asks (what the project is, where its code
// lives, the code rules, the gate, security, the board, the sessions), over Cairvio's defaults (config-defaults.json, next to
// this file). A project file holds only what differs from a default; `null` turns a default off. Every script reads the settings
// through readConfig and writes them through writeConfig, so none of them needs to know which file a key lives in.
// A project still on one workflow/config.json (before kit 4.75) is read as it is, with no defaults: `install --update` splits it.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import rawDefaults from './config-defaults.json' with { type: 'json' };
import { formatJson, rewriteJson } from './jsonlayout.mjs';
import { standalone } from './standalone.mjs';

export const CONFIG_DIR = 'workflow/config';
export const LEGACY = 'workflow/config.json';

/** Each file, what it answers (its $comment) and the top-level keys that live in it. A key not listed goes in project.json. */
export const FILES = {
  project: {
    about: 'What the project is and where it runs: its name, who uses it and on what, its main branch, how notes are committed, deploys and recovery.',
    keys: ['name', 'project', 'git', 'commits', 'deploy', 'launch', 'recovery', 'harness'],
  },
  code: {
    about: 'Where the code lives and how it is laid out: the folders the gate reads, the tests, the apps, the named parts and seams, the file map, the docs it checks.',
    keys: ['roots', 'skipFiles', 'tests', 'testsNaming', 'code', 'apps', 'shared', 'parts', 'seams', 'anatomy', 'map', 'docs', 'ui'],
  },
  rules: {
    about: 'What the code may look like: the import rules, names, sizes, the escape-hatch ratchets and the other structure checks of the gate.',
    keys: ['boundaries', 'modules', 'naming', 'size', 'functions', 'width', 'untested', 'copies', 'ratchets', 'shapes', 'views', 'together', 'budget'],
  },
  gate: {
    about: 'What the gate runs and how: the commands, your own checks, which changes it ignores, test picking, page weight and speed goals.',
    keys: ['review', 'commands', 'checks', 'quality', 'performance', 'starts', 'settings', 'testSeconds', 'failTailLines', 'testPicking', 'ignoreChanged', 'scope', 'scopeIgnore', 'kitTests', 'kitMachinery', 'coverageFile', 'baseline', 'assets'],
  },
  security: {
    about: 'What is protected and what may leave: the files that need a sign-off, the outbound allowlist, the licences of the data and services the app uses, the AI wrapper, data migrations, held updates.',
    keys: ['security', 'sensitive', 'licences', 'data', 'ai', 'updates'],
  },
  board: { about: 'The board: on this computer or on GitHub, its columns, card types and labels (npm run board).', keys: ['board'] },
  sessions: { about: 'Parallel work sessions: names, ports, how a finished feature reaches main, the orchestrator (workflow/scripts/session.mjs).', keys: ['session'] },
};
const HOME = new Map(Object.entries(FILES).flatMap(([file, { keys }]) => keys.map((k) => [k, file])));
const NAMES = Object.keys(FILES);

/** The file a setting lives in, by its top-level key ("security.egress" -> workflow/config/security.json). */
export const fileFor = (key) => standalone ? 'cairvio.json' : `${CONFIG_DIR}/${HOME.get(String(key).split('.')[0]) ?? 'project'}.json`;
/** True for a path (from the project's top, / separated) that holds settings. */
export const isConfigFile = (path) => path === LEGACY || (path.startsWith(`${CONFIG_DIR}/`) && path.endsWith('.json'));
/** Every path that may hold settings: the legacy file and the folder's files. */
export const CONFIG_PATHS = [LEGACY, ...NAMES.map((n) => `${CONFIG_DIR}/${n}.json`)];

/** Cairvio's defaults (config-defaults.json, shipped with Cairvio and replaced by each update). */
const { $comment: _about, ...kitDefaults } = structuredClone(rawDefaults);
export const DEFAULTS = kitDefaults;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Defaults with the project's own settings over them: objects merge key by key, anything else replaces, null takes the key out. */
export function withDefaults(own, defaults = DEFAULTS) {
  const out = structuredClone(defaults);
  for (const [k, v] of Object.entries(own ?? {})) {
    if (v === null) delete out[k];
    else out[k] = isObject(v) && isObject(out[k]) ? withDefaults(v, out[k]) : structuredClone(v);
  }
  return out;
}

/** The inverse of withDefaults: only what differs from the defaults, with null for a default the settings do not have. */
export function ownPart(full, defaults = DEFAULTS) {
  const out = {};
  for (const [k, v] of Object.entries(full ?? {})) {
    if (!(k in defaults)) out[k] = v;
    else if (isObject(v) && isObject(defaults[k])) { const inner = ownPart(v, defaults[k]); if (Object.keys(inner).length) out[k] = inner; }
    else if (!same(v, defaults[k])) out[k] = v;
  }
  for (const k of Object.keys(defaults)) if (!(k in (full ?? {}))) out[k] = null;
  return out;
}

/** The project's own settings by file: { project: {...}, code: {...}, ... }, every file present (an empty one stays to be found). */
export function splitOwn(own) {
  const out = Object.fromEntries(NAMES.map((n) => [n, {}]));
  for (const [k, v] of Object.entries(own)) if (k !== '$comment') out[HOME.get(k) ?? 'project'][k] = v;
  return out;
}

/**
 * The settings as the code reads them, from a reader of project files (read(path) -> text, or null when there is none): the
 * folder over the defaults, else the legacy file as it is, else {}. A file that is not JSON throws, naming it; so does a key
 * written in two files (the second would silently win).
 */
export function configFrom(read) {
  const texts = NAMES.map((n) => [`${CONFIG_DIR}/${n}.json`, read(`${CONFIG_DIR}/${n}.json`)]).filter(([, t]) => t != null);
  if (!texts.length) {
    const legacy = read(LEGACY);
    return legacy == null ? {} : parse(LEGACY, legacy);
  }
  const own = {}, from = {};
  for (const [path, text] of texts) {
    const { $comment, ...keys } = parse(path, text);
    for (const [k, v] of Object.entries(keys)) {
      if (k in own) throw new Error(`"${k}" is set in both ${from[k]} and ${path}: keep it in ${fileFor(k)} only.`);
      own[k] = v; from[k] = path;
    }
  }
  return withDefaults(own);
}
function parse(path, text) {
  try { return JSON.parse(text); } catch (e) { throw new Error(`${path} is not valid JSON: ${e.message}`); }
}

const fileReader = (root) => (path) => { const at = join(root, path); return existsSync(at) ? readFileSync(at, 'utf8') : null; };

/** The dotted paths the project's own files set to null ("functions", "session.env"): the defaults it turned off. */
export function nullPaths(root = '.') {
  const out = [];
  const walk = (v, at) => { for (const [k, x] of Object.entries(v)) { if (x === null) out.push([...at, k].join('.')); else if (isObject(x)) walk(x, [...at, k]); } };
  for (const n of NAMES) {
    const path = `${CONFIG_DIR}/${n}.json`, text = fileReader(root)(path);
    if (text != null) { const { $comment, ...keys } = parse(path, text); walk(keys, []); }
  }
  return out;
}

/** The settings without the paths given ("session.env"): what a default turned off looks like once merged. */
export function without(full, paths) {
  const out = structuredClone(full);
  for (const p of paths) {
    const keys = p.split('.'), last = keys.pop();
    const parent = keys.reduce((v, k) => (isObject(v) ? v[k] : undefined), out);
    if (isObject(parent)) delete parent[last];
  }
  return out;
}

/** The settings of the project at `root` (default: the current folder). */
export const readConfig = (root = '.') => {
  if (standalone && resolve(root) === standalone.projectRoot) return structuredClone(standalone.config);
  const read = fileReader(root);
  if (standalone?.configAt && read('cairvio.json') != null) return standalone.configAt(read, resolve(root));
  return configFrom(read);
};


/** True when the project at `root` keeps its settings in the folder (else in the legacy file, or none). */
export const hasConfigFolder = (root = '.') => NAMES.some((n) => existsSync(join(root, CONFIG_DIR, `${n}.json`)));

/**
 * Writes the full settings `next` as the project keeps them: in the folder (only what differs from the defaults, each key in its
 * file, each file rewritten without reflowing what did not change), or in the legacy file while the project still has one.
 * Returns the paths written.
 */
export function writeConfig(root, next) {
  if (standalone && resolve(root) === standalone.projectRoot) {
    return standalone.writeProjectConfig ? standalone.writeProjectConfig(next) : [];
  }
  if (!hasConfigFolder(root) && existsSync(join(root, LEGACY))) {
    const at = join(root, LEGACY);
    const was = readFileSync(at, 'utf8');
    const text = rewriteJson(was, next);
    if (text === was) return [];
    writeFileSync(at, text);
    return [LEGACY];
  }
  return writeFolder(root, ownPart(next));
}

/** Writes the project's own settings into the folder's files; a file whose settings did not change is not touched. */
export function writeFolder(root, own) {
  mkdirSync(join(root, CONFIG_DIR), { recursive: true });
  const written = [];
  for (const [name, keys] of Object.entries(splitOwn(own))) {
    const path = `${CONFIG_DIR}/${name}.json`, at = join(root, path);
    const value = { $comment: FILES[name].about, ...keys };
    const was = existsSync(at) ? readFileSync(at, 'utf8') : null;
    let same = false;
    try { same = was != null && JSON.stringify(JSON.parse(was)) === JSON.stringify(value); } catch { /* rewritten */ }
    if (same) continue;
    writeFileSync(at, was == null ? `${formatJson(value)}\n` : rewriteJson(was, value));
    written.push(path);
  }
  return written;
}

/** Changes some settings: `change(full)` returns the new full settings. Returns the paths written. */
export const updateConfig = (root, change) => writeConfig(root, change(structuredClone(readConfig(root))));

/**
 * The legacy workflow/config.json split into the folder (install --update, kit 4.75): what equals a kit default is left out, a
 * default the project did not have is written as null (so nothing it reads changes), "workflow/config.json" in ignoreChanged
 * becomes workflow/config/**, and the old file goes. Returns a line per file written, or [] when there was nothing to split.
 * `replace`: the old file is the settings to keep and the folder is rewritten from it (the installer put them together for its run).
 */
export function splitLegacy(root, { replace = false } = {}) {
  const at = join(root, LEGACY);
  if (!existsSync(at)) return [];
  const full = parse(LEGACY, readFileSync(at, 'utf8'));
  if (Array.isArray(full.ignoreChanged)) full.ignoreChanged = [...new Set(full.ignoreChanged.map((g) => (g === LEGACY ? `${CONFIG_DIR}/**` : g)))];
  const own = ownPart(full);
  if (hasConfigFolder(root) && !replace) {
    // a folder and the old file both: the folder is the project's, the old file a leftover only when it says nothing more
    const now = readConfig(root);
    const extra = Object.keys(full).filter((k) => !same(full[k], now[k]));
    if (extra.length) throw new Error(`${LEGACY} and ${CONFIG_DIR}/ are both here and differ in ${extra.join(', ')}: move what you want to keep into ${CONFIG_DIR}/ and delete ${LEGACY}.`);
    rmSync(at);
    return [`${LEGACY}: taken out (${CONFIG_DIR}/ already holds the same settings)`];
  }
  writeFolder(root, own);
  rmSync(at);
  const split = splitOwn(own);
  return NAMES.map((n) => {
    const keys = Object.keys(split[n]);
    return `${CONFIG_DIR}/${n}.json: ${keys.length ? keys.join(', ') : 'Cairvio\'s defaults only'}`;
  });
}

/** Where each setting comes from: [{ key, value, from }] by top-level key, `from` the file or "kit" (npm run config). */
export function whereFrom(root = '.') {
  const full = readConfig(root);
  if (!hasConfigFolder(root)) return Object.entries(full).map(([key, value]) => ({ key, value, from: existsSync(join(root, LEGACY)) ? LEGACY : 'kit' }));
  const own = new Map();
  for (const n of NAMES) {
    const at = join(root, CONFIG_DIR, `${n}.json`);
    if (existsSync(at)) for (const k of Object.keys(parse(at, readFileSync(at, 'utf8')))) if (k !== '$comment') own.set(k, `${CONFIG_DIR}/${n}.json`);
  }
  return Object.entries(full).map(([key, value]) => ({ key, value, from: own.has(key) ? (same(value, DEFAULTS[key]) ? 'kit' : own.get(key)) : 'kit' }));
}
