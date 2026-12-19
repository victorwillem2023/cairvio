// `cairvio config` CLI: show, explain, get, set, edit.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  atomicWriteFile, getByPath, isAgentEnvironment, loadLayeredConfig, parseJsonLocated, redactConfig, resolveKeyScope, setScopedValue, validateScopeDoc,
} from './config.mjs';

function parseLiteral(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) return Number(raw);
  if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']')) || (raw.startsWith('"') && raw.endsWith('"'))) {
    try { return JSON.parse(raw); } catch { /* fall through as string */ }
  }
  return raw;
}

export function runConfigCli(args, context) {
  const [sub, ...rest] = args;
  const json = rest.includes('--json');
  const scopeIdx = rest.indexOf('--scope');
  const explicitScope = scopeIdx >= 0 ? rest[scopeIdx + 1] : null;
  if (scopeIdx >= 0 && !['user', 'project', 'owner'].includes(explicitScope)) {
    throw Error('--scope must be user, project or owner');
  }
  const positional = rest.filter((a, i) => a !== '--json' && a !== '--scope' && (scopeIdx < 0 || i !== scopeIdx + 1));

  if (!sub || sub === 'show') {
    const loaded = loadLayeredConfig(context);
    const data = explicitScope ? redactConfig(loaded.effective[explicitScope]) : redactConfig(loaded.effective);
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (sub === 'explain') {
    const loaded = loadLayeredConfig(context);
    const filter = positional[0] ?? null;
    const rows = [];
    for (const [path, info] of [...loaded.provenance.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (filter && path !== filter && !path.endsWith('.' + filter) && !path.startsWith(filter + '.')) continue;
      const val = redactConfig(info.value, path.split('.').at(-1));
      rows.push({ path, scope: info.scope, file: info.file, value: val, overrides: info.history.map(h => h.scope) });
    }
    if (!rows.length) throw Error('No config key matches: ' + filter);
    if (json) return console.log(JSON.stringify(rows, null, 2));
    for (const r of rows) {
      const over = r.overrides.length ? ` (overrides ${r.overrides.join(' -> ')})` : '';
      console.log(`${r.path} = ${JSON.stringify(r.value)}  [${r.scope}: ${r.file}]${over}`);
    }
    return;
  }

  if (sub === 'get') {
    const dotted = positional[0];
    if (!dotted) throw Error('Usage: cairvio config get <KEY> [--scope user|project|owner] [--json]');
    const loaded = loadLayeredConfig(context);
    const { scope, key } = resolveKeyScope(dotted, explicitScope);
    const val = getByPath(loaded.effective[scope], key);
    if (val === undefined) throw Error(`Config key not found: ${scope}.${key}`);
    const safe = redactConfig(val, key.split('.').at(-1));
    if (json || typeof safe === 'object') console.log(JSON.stringify(safe, null, 2));
    else console.log(String(safe));
    return;
  }

  if (sub === 'set') {
    const [dotted, rawVal] = positional;
    if (!dotted || rawVal === undefined) throw Error('Usage: cairvio config set <KEY> <VALUE> [--scope user|project|owner]');
    const value = parseLiteral(rawVal);
    const res = setScopedValue(context, dotted, value, { scope: explicitScope });
    if (json) console.log(JSON.stringify({ ...res, value: redactConfig(res.value, res.key.split('.').at(-1)) }, null, 2));
    else console.log(`Updated ${res.scope}.${res.key} in ${res.file}`);
    return;
  }

  if (sub === 'edit') {
    const isStandalone = context.mode === 'standalone' && Boolean(context.projectRoot);
    const scope = explicitScope ?? (isStandalone ? 'project' : 'user');
    if (scope === 'owner' && isAgentEnvironment()) {
      throw Error('Refused: .cairvio/levels.json is owner-only and cannot be edited by an agent.');
    }
    const file = scope === 'user'
      ? join(context.home, 'config.json')
      : (isStandalone ? join(context.projectRoot, scope === 'project' ? 'cairvio.json' : '.cairvio/levels.json') : null);
    if (!file) throw Error(`Cannot edit ${scope} config outside a Cairvio project.`);
    let userEditor = '';
    try { userEditor = JSON.parse(readFileSync(join(context.home, 'config.json'), 'utf8'))?.editor ?? ''; } catch { /* allow repairing broken config */ }
    const editor = process.env.VISUAL || process.env.EDITOR || userEditor;
    if (!editor) throw Error('Set VISUAL, EDITOR or user.editor before running cairvio config edit.');
    const hadFile = existsSync(file);
    const before = hadFile ? readFileSync(file, 'utf8') : null;
    const restore = () => {
      if (hadFile) atomicWriteFile(file, before);
      else rmSync(file, { force: true });
    };
    if (!hadFile) atomicWriteFile(file, JSON.stringify(scope === 'user' ? { schemaVersion: 1 } : {}, null, 2) + '\n');
    const editorParts = editor.match(/(?:[^\s"]+|"[^"]*")+/g)?.map(s => s.replace(/^"|"$/g, '')) ?? [editor];
    const r = process.platform === 'win32'
      ? spawnSync([...editorParts, file].map(a => (/^[\w@./:\\=-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`)).join(' '), { stdio: 'inherit', shell: true })
      : spawnSync(editorParts[0], [...editorParts.slice(1), file], { stdio: 'inherit' });
    if (r.error || r.status !== 0) {
      restore();
      throw Error(`Editor exited with status ${r.status ?? 1}${r.error ? ': ' + r.error.message : ''}.`);
    }
    const after = readFileSync(file, 'utf8');
    try {
      const parsed = parseJsonLocated(file, after);
      validateScopeDoc(scope, file, parsed, after);
    } catch (err) {
      restore();
      throw Error('Invalid config after edit (restored previous file): ' + err.message);
    }
    console.log(`Validated and saved ${file}`);
    return;
  }

  throw Error('Usage: cairvio config <show|explain|get|set|edit> ...');
}
