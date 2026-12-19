// Read-only migration inventory. Run from any directory, redirect stdout for a full JSON report.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = p => readFileSync(join(root, p), 'utf8');
const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);

function owner(path) {
  if (/^tests\/(?:kit|modules)\/|\/payload\/workflow\/tests\//.test('/' + path) || /^tests\/(?:kit|modules)\//.test(path)) return 'internal tests';
  if (/\/payload\/(workflow\/|\.claude\/skills\/)/.test('/' + path)) return 'distribution';
  if (/\/payload\/\.(github|claude)\//.test('/' + path)) return 'integration';
  if (/\/payload\/docs\//.test('/' + path)) return 'project template';
  if (/^(starter[^/]*|modules\/[^/]+\/starter[^/]*)\//.test(path)) {
    if (path === 'starter/workflow/levels.json') return 'owner';
    if (path.endsWith('/lang.json') || path.endsWith('/package-scripts.json')) return 'distribution';
    return 'project template';
  }
  if (/^modules\/[^/]+\/[^/]+$/.test(path)) return 'distribution';
  return 'review';
}

const assets = {}, references = {}, aliases = {}, dependencies = {};
for (const path of files) {
  if (/^(payload|modules|starter[^/]*|tests\/(?:kit|modules))\//.test(path)) (assets[owner(path)] ??= []).push(path);
  if (!/\.(?:mjs|js|ts|mts|md|json|jsonc|ya?ml|sh)$/.test(path)) continue;
  const text = read(path);
  if (path.endsWith('/package-scripts.json')) {
    aliases[path] = Object.fromEntries(Object.entries(JSON.parse(text)).map(([name, command]) => {
      const match = /^node workflow\/(?:tools|scripts)\/([\w-]+)\.mjs(.*)$/.exec(command);
      return [name, { command, candidate: match ? 'cairvio ' + match[1] + match[2] : null }];
    }));
  }
  if (path.endsWith('/module.json')) {
    const { npm, npmDev } = JSON.parse(text);
    dependencies[path] = { npm, npmDev };
  }
  text.split(/\r?\n/).forEach((line, i) => {
    const tags = line.match(/workflow\/(?:tools|scripts|tests|config|guides|specs|record|levels|names|loosened-ok)|workflow\.kit|import\.meta\.url|process\.cwd|(?:spawn(?:Sync)?|exec(?:File)?(?:Sync)?|createRequire)\(/g);
    if (tags) (references[path] ??= []).push([i + 1, ...new Set(tags)]);
  });
}
dependencies.languages = Object.fromEntries(Object.entries(JSON.parse(read('starter/lang.json'))).map(([k, v]) => [k, v.needs]));
console.log(JSON.stringify({ assets, aliases, dependencies, references }, null, 2));
