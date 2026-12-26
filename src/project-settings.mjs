// Single source of truth for allowed cairvio.json keys, their types, and omitted legacy keys.
// Imported by src/project.mjs, src/config.mjs, and src/runtime.mjs, and tested against schemas/project.schema.json.

export const PROJECT_SETTINGS = {
  // Cairvio standalone metadata
  schemaVersion: 'meta',
  version: 'meta',
  profile: 'meta',
  language: 'meta',
  madeWith: 'meta',
  modules: 'meta',
  agents: 'meta',
  agentFiles: 'meta',
  repo: 'meta',
  commands: 'meta',

  // Project and workflow settings (merged as objects with defaults; nullable where a default can be turned off)
  project: 'object',
  git: 'object',
  commits: 'object',
  deploy: 'object',
  launch: 'object',
  recovery: 'object',
  testsNaming: 'object|null',
  code: 'object',
  anatomy: 'object',
  map: 'object',
  docs: 'object',
  ui: 'object|null',
  naming: 'object|null',
  size: 'object',
  functions: 'object|null',
  width: 'object|null',
  untested: 'object|null',
  copies: 'object|null',
  budget: 'object|null',
  review: 'object',
  quality: 'object|null',
  performance: 'object|null',
  starts: 'object|null',
  assets: 'object|null',
  settings: 'object',
  security: 'object',
  data: 'object|null',
  ai: 'object',
  updates: 'object',
  board: 'object',
  session: 'object',

  // String-array settings
  roots: 'string[]',
  skipFiles: 'string[]',
  ignoreChanged: 'string[]',
  scopeIgnore: 'string[]',

  // Array settings
  checks: 'array',
  boundaries: 'array',
  licences: 'array',
  apps: 'array',
  shared: 'array',
  parts: 'array',
  seams: 'array',
  ratchets: 'array',
  shapes: 'array',
  views: 'array',
  together: 'array',

  // Scalar settings
  name: 'string',
  tests: 'string',
  scope: 'string',
  coverageFile: 'string',
  testSeconds: 'number|null',
  failTailLines: 'number',
};

/** Keys from lib/config.mjs (FILES / DEFAULTS) intentionally excluded from cairvio.json. */
export const PROJECT_OMITTED_KEYS = {
  kitTests: 'kit-internal setting only used by legacy 5.x self-tests',
  kitMachinery: 'kit-internal setting only used by legacy 5.x machinery checks',
  harness: 'superseded in standalone Cairvio by agents and cairvio sync / cairvio harness',
  baseline: 'standalone Cairvio always stores the baseline at .cairvio/baseline.json',
  testPicking: 'derived by bind() from language support and commands.testFiles',
  sensitive: 'configured under security.sensitive in cairvio.json',
};

export const PROJECT_COMMAND_KEYS = ['test', 'typecheck', 'build', 'testFiles'];

export const PROJECT_ALLOWED_KEYS = Object.keys(PROJECT_SETTINGS);

export const PROJECT_OBJECT_KEYS = PROJECT_ALLOWED_KEYS.filter(
  k => PROJECT_SETTINGS[k] === 'object' || PROJECT_SETTINGS[k] === 'object|null',
);

export const PROJECT_VALUE_KEYS = PROJECT_ALLOWED_KEYS.filter(
  k => !['meta', 'object', 'object|null'].includes(PROJECT_SETTINGS[k]),
);

const SPECIAL_VALUE_KEYS = new Set(['roots', 'tests', 'ignoreChanged', 'checks']);
export const PROJECT_DIRECT_VALUE_KEYS = PROJECT_VALUE_KEYS.filter(k => !SPECIAL_VALUE_KEYS.has(k));

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Returns an error description if `value` does not match the setting type for `key`, else null. */
export function validateProjectSettingValue(key, value) {
  const kind = PROJECT_SETTINGS[key];
  if (!kind || kind === 'meta') return null;
  if (kind === 'object') return isPlainObject(value) ? null : 'expected object';
  if (kind === 'object|null') return value === null || isPlainObject(value) ? null : 'expected object or null';
  if (kind === 'string[]') return Array.isArray(value) && value.every(x => typeof x === 'string') ? null : 'expected array of strings';
  if (kind === 'array') return Array.isArray(value) ? null : 'expected array';
  if (kind === 'string') return typeof value === 'string' ? null : 'expected string';
  if (kind === 'number') return typeof value === 'number' && Number.isFinite(value) ? null : 'expected number';
  if (kind === 'number|null') return value === null || (typeof value === 'number' && Number.isFinite(value)) ? null : 'expected number or null';
  return null;
}
