// Reads a plugin: one folder in the open Agent Plugins format (agent-plugins.org, 1.0.0), so one made for another agent works here.
//   plugin.json               name, version, description, licence
//   skills/<name>/SKILL.md    instructions for the agent, with the files they need beside them
//   mcp.json                  tools: programs that run on this computer, or services on the internet
//   com.cairvio/start/        what a project can be made in, and the files of a new one (src/plugin-start.mjs)
//   com.cairvio/parts/<id>/   reusable parts of an app (part.json with the files beside it); they never run
// This file only looks: nothing in the plugin is started. What else is in the folder, such as hooks, is named and never used.
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { startIn, startReach } from './plugin-start.mjs';
import { whenOf } from './plugin-when.mjs';

const SCHEMAS = 'https://agent-plugins.org/schemas/1.0.0/';
export const PLUGIN_SCHEMA = `${SCHEMAS}plugin.schema.json`;
export const MCP_SCHEMA = `${SCHEMAS}mcp.schema.json`;
export const OURS = 'com.cairvio';
const NAME = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?$/;
const SKILL = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const TOOL = /^[\w.-]{1,64}$/;
const MOST_FILES = 20_000, MOST_BYTES = 200 * 1024 * 1024;

/** The pages Cairvio has ready for a plugin. A plugin only names one: it never brings a page of its own. */
const PAGES = ['story', 'characters', 'sounds', 'balance'];

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string';
const texts = (v, name) => isObject(v) && Object.values(v).every(isText) && Object.keys(v).every(k => name.test(k));
/** One line without control characters: a plugin's words are shown to the person, and may not write over what Cairvio says. */
const line = (v, most = 300) => (isText(v) ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most) : '');

/** What computers leave behind by themselves. It is no part of a plugin: not copied, and taken out of Cairvio's copy before that is judged. */
export const LEFT_BEHIND = /^(?:\.git|__pycache__|\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

/**
 * Every file, with its path in the plugin, in one order on every computer. A link could lead out of the folder, so there may be
 * none. `source`: a folder of the person, where leftovers are passed over; in Cairvio's own copy every file counts.
 */
export function filesOf(root, { source = false } = {}) {
  const files = [];
  let bytes = 0;
  const walk = (dir, at) => {
    for (const name of readdirSync(dir).sort()) {
      if (source && LEFT_BEHIND.test(name)) continue;
      const path = join(dir, name), rel = at ? `${at}/${name}` : name, s = lstatSync(path);
      if (s.isSymbolicLink()) throw Error(`${line(rel)} is a link. Put the file itself in the plugin.`);
      if (s.isDirectory()) { walk(path, rel); continue; }
      if (!s.isFile()) throw Error(`${line(rel)} is no ordinary file.`);
      bytes += s.size;
      if (files.push(rel) > MOST_FILES || bytes > MOST_BYTES) throw Error('This plugin is too large: at most 20,000 files and 200 MB.');
    }
  };
  walk(root, '');
  return files;
}

/** The fingerprint of everything in it. The owner's yes is for this content, so one changed letter asks again. */
export function printOf(root, files = filesOf(root)) {
  const all = createHash('sha256');
  for (const f of files) all.update(`${f}\0${createHash('sha256').update(readFileSync(join(root, f))).digest('hex')}\0`);
  return all.digest('hex');
}

function json(root, file) {
  try { return JSON.parse(readFileSync(join(root, file), 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw Error(`${file} cannot be read: ${line(e.message)}`); }
}

function manifest(root, problems) {
  const m = json(root, 'plugin.json');
  if (!isObject(m)) throw Error('plugin.json holds no object.');
  if (m.$schema !== PLUGIN_SCHEMA) throw Error(`plugin.json is not in a format Cairvio knows. It needs "$schema": "${PLUGIN_SCHEMA}".`);
  if (!isText(m.name) || !NAME.test(m.name)) throw Error('plugin.json needs a "name" of small letters, digits, hyphens and periods, at most 64.');
  for (const k of ['version', 'description', 'homepage', 'repository', 'license']) if (m[k] !== undefined && !isText(m[k])) throw Error(`"${k}" in plugin.json should be text.`);
  if (m.author !== undefined && (!texts(m.author) || Object.keys(m.author).some(k => !['name', 'email', 'url'].includes(k)))) throw Error('"author" in plugin.json holds only name, email and url.');
  if (m.keywords !== undefined && !(Array.isArray(m.keywords) && m.keywords.every(isText))) throw Error('"keywords" in plugin.json should be a list of words.');
  const known = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
  for (const k of Object.keys(m)) if (!known.includes(k)) problems.push(`plugin.json: "${line(k, 60)}" is no field of the format and is not used.`);
  return m;
}

/** What stands in the head of a SKILL.md: `name` and `description`, also when it goes on over the next lines. */
function head(text) {
  const top = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^\uFEFF/, ''))?.[1];
  if (!top) return null;
  const field = name => {
    const m = new RegExp(`^${name}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, 'm').exec(top);
    return m ? line(m[1].replace(/^[>|][+-]?[ \t]*(?=\r?\n)/, '').replace(/^(["'])([\s\S]*)\1$/, '$2'), 1024) : '';
  };
  return { name: field('name'), description: field('description') };
}

function skillsIn(root, files, problems) {
  const out = [];
  for (const f of files) {
    const dir = /^skills\/([^/]+)\/SKILL\.md$/.exec(f)?.[1];
    if (!dir) continue;
    const said = head(readFileSync(join(root, f), 'utf8'));
    if (!SKILL.test(dir) || said?.name !== dir || !said.description) { problems.push(`skills/${line(dir, 60)} is left out: SKILL.md needs a name that is the folder's name, and a description.`); continue; }
    const beside = files.filter(x => x.startsWith(`skills/${dir}/`) && x !== f).map(x => x.slice(`skills/${dir}/`.length));
    out.push({ name: dir, description: said.description, files: beside });
  }
  return out;
}

/** Whether a path of the plugin itself ("./bin/server") stays in it. */
const within = p => p.startsWith('./') && !p.includes('\\') && !posix.normalize(p).startsWith('..');
const FIELDS = { stdio: ['type', 'command', 'args', 'env', 'cwd'], 'streamable-http': ['type', 'url', 'headers'], sse: ['type', 'url', 'headers'] };

/** Why a server entry cannot be used, or null. */
function wrongServer(s) {
  const fields = isObject(s) && Object.hasOwn(FIELDS, String(s.type)) ? FIELDS[s.type] : null;
  if (!fields) return 'its "type" should be stdio, streamable-http or sse';
  const odd = Object.keys(s).find(k => !fields.includes(k));
  if (odd) return `"${line(odd, 60)}" does not belong there`;
  if (s.type === 'stdio') {
    if (!isText(s.command) || !(within(s.command) || /^[\w.+-]+$/.test(s.command))) return '"command" should be one program, by its name or from the plugin itself ("./...")';
    if (s.args !== undefined && !(Array.isArray(s.args) && s.args.every(isText))) return '"args" should be a list of words';
    if (s.env !== undefined && !texts(s.env, /^\w[\w.()-]*$/)) return '"env" should hold names with text';
    if (s.cwd !== undefined && !(isText(s.cwd) && within(s.cwd.replace(/^\$\{PLUGIN_(?:ROOT|DATA)\}(?=\/|$)/, '.').replace(/^\.$/, './')))) return '"cwd" should stay in the plugin';
    return null;
  }
  let url;
  // an agent may fill in $NAME, ${NAME} or {env:NAME} from the person's environment, where their keys are, and run what follows a !
  if (/\$[\w{]|\{(?:env|file):|"\s*!/i.test(JSON.stringify([s.url, s.headers]))) return 'an address or a header may not ask for something of this computer ($NAME, {env:...} or !...)';
  try { if (/[\s\\]/.test(s.url)) throw 0; url = new URL(s.url); } catch { return '"url" is no address'; }
  const here = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/.test(url.hostname);
  if (url.username || url.password || url.hash || !(url.protocol === 'https:' || (url.protocol === 'http:' && here))) return '"url" should be an https address without a sign-in in it';
  if (s.headers !== undefined && !texts(s.headers, /^[\w-]+$/)) return '"headers" should hold names with text';
  return null;
}

function toolsIn(root, files, problems) {
  if (!files.includes('mcp.json')) return [];
  let doc;
  try { doc = json(root, 'mcp.json'); } catch (e) { problems.push(`No tools: ${line(e.message)}`); return []; }
  if (doc?.$schema !== MCP_SCHEMA || !isObject(doc.mcpServers) || Object.keys(doc).length !== 2) { problems.push(`No tools: mcp.json should hold only "$schema": "${MCP_SCHEMA}" and "mcpServers".`); return []; }
  const out = [];
  for (const [name, s] of Object.entries(doc.mcpServers)) {
    const wrong = TOOL.test(name) ? wrongServer(s) : 'its name should be letters, digits, periods and hyphens';
    if (wrong) problems.push(`The tool "${line(name, 60)}" is left out: ${wrong}.`); else out.push({ name, ...s, ...(s.url ? { url: new URL(s.url).href } : {}) });
  }
  return out;
}

function partsIn(root, files, problems) {
  const out = [];
  for (const f of files) {
    const id = new RegExp(`^${OURS.replace('.', '\\.')}/parts/([^/]+)/part\\.json$`).exec(f)?.[1];
    if (!id) continue;
    try {
      const p = json(root, f);
      out.push({ id: line(id, 80), title: line(p.title ?? p.name ?? id, 80), description: line(p.description), ...(isText(p.version) ? { version: line(p.version, 40) } : {}), ...(isText(p.picture) && files.includes(posix.join(posix.dirname(f), p.picture)) ? { picture: p.picture } : {}) });
    } catch (e) { problems.push(`The part "${line(id, 60)}" is left out: ${line(e.message)}`); }
  }
  return out;
}

/** Files next to a skill that can be started, as the person should know before saying yes. */
const STARTS = /\.(?:[cm]?[jt]sx?|py|sh|bash|zsh|fish|ps1|psm1|bat|cmd|vbs|exe|rb|pl|php|jar|gd|lua|go|cs|swift|kts?|java|jl|r)$/i;
/** Also one without such a name, by its first line. */
const startsItself = path => { const at = openSync(path, 'r'); try { const b = Buffer.alloc(2); return readSync(at, b, 0, 2, 0) === 2 && b.toString() === '#!'; } finally { closeSync(at); } };
/** What belongs to the format, or only informs. Anything else at the top is named as not used, unless a tool may need it. */
const TOP = /^(?:plugin\.json|mcp\.json|skills|com\.cairvio|package(?:-lock)?\.json|node_modules|(?:LICEN[CS]E|README|CHANGELOG|NOTICE)(?:\.\w+)?|\.git(?:ignore|attributes))$/i;

/** Everything Cairvio can say about the plugin in a folder. Throws when it is none. `print`: the fingerprint of what is in it now. */
export function readPlugin(root, how) {
  let there = false;
  try { there = statSync(join(root, 'plugin.json')).isFile(); } catch { /* said below */ }
  if (!there) throw Error(`${root} is no plugin: it has no plugin.json.`);
  const files = filesOf(root, how), problems = [];
  const m = manifest(root, problems);
  const skills = skillsIn(root, files, problems), tools = toolsIn(root, files, problems), parts = partsIn(root, files, problems);
  const local = tools.some(t => t.type === 'stdio');
  // hooks, commands and settings of any agent could work around the stop points: Cairvio never hands them on
  const unused = [...new Set(files.map(f => f.split('/')[0]))].filter(t => !TOP.test(t) && (!local || /^(?:\.|hooks$|commands$|agents$)/i.test(t))).map(t => line(t, 80));
  return {
    name: m.name, version: line(m.version, 40), description: line(m.description, 1024), license: line(m.license, 80), when: whenOf(m), ...(PAGES.includes(m.extensions?.[OURS]?.page) ? { page: m.extensions[OURS].page } : {}),
    skills, tools, parts, start: startIn(root, files, problems), unused, problems, starts: files.filter(f => f.startsWith('skills/') && (STARTS.test(f) || startsItself(join(root, f)))).map(f => line(f)), print: printOf(root, files),
  };
}

/** What it can do once it is on, in plain lines, from its files and not from its own words. Nothing is cut: a yes is for all of it. */
export function reach(p) {
  // its own words stand between quotes, so they can't pass for a sentence of Cairvio's
  const quoted = v => JSON.stringify(line(v, Infinity)).replace(/[“”]/g, '\\"'), word = v => (/^[\w@%+=:,./\\${}-]+$/.test(v) ? v : quoted(v));
  const out = [], pairs = o => Object.entries(o ?? {}).map(([k, v]) => `${k}=${quoted(v)}`).join(', ');
  for (const t of p.tools) {
    if (t.type === 'stdio') {
      const more = [t.env && Object.keys(t.env).length && `with the settings ${pairs(t.env)}`, t.cwd && `in the folder ${quoted(t.cwd)}`].filter(Boolean).join(', ');
      out.push(`Runs a program on this computer: “${[t.command, ...(t.args ?? [])].map(word).join(' ')}”${more ? ` (${more})` : ''}. It can do what you can do here, and Cairvio does not see what it does.`);
    } else out.push(`Connects to ${new URL(t.url).host}, at “${t.url}”${t.headers && Object.keys(t.headers).length ? ` (and sends along ${pairs(t.headers)})` : ''}. What the agent asks it goes there.${t.type === 'sse' ? ' This is an older kind of connection that Codex cannot use.' : ''}`);
  }
  if (p.starts.length) out.push(`The agent can start ${p.starts.length === 1 ? 'a script' : `${p.starts.length} scripts`} in it: ${p.starts.slice(0, 5).join(', ')}${p.starts.length > 5 ? ' and more' : ''}.`);
  out.push(...startReach(p.start));
  if (p.page) out.push('Adds a page to this project in Cairvio, which saves what you make there in the project.');
  if (p.skills.length) out.push(`Gives the agent instructions: ${p.skills.map(s => s.name).join(', ')}.`);
  return out;
}
