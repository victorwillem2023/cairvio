// Between an agent and the free server (made by others) that works in FMOD Studio or Wwise. It does two things.
//   node only.mjs fmod|wwise <program that starts the server> [what it gets]
// 1. It passes on only the tools that work on sound. Both servers can also start programs, run code or commit, past Cairvio's stop points.
// 2. It stands there from the start: an agent looks for its tools once, and the server of Wwise stops when Wwise isn't open yet.
// The plugins fmod and wwise have the same file.
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const SOON = 20_000, START = 5 * 60_000, win = process.platform === 'win32';
const [kind, program, ...args] = process.argv.slice(2);

/** What each of them may do. Wwise's server has one tool that runs all the others, so there the name inside counts. */
const KINDS = {
  fmod: {
    title: 'FMOD Studio', how: 'Open FMOD Studio with the sound project, and open its console (Window, Console, or Ctrl+0).',
    may: (name) => !/^fmod_(?:console|global|system|menu|ui|window|workspace_createPlugin)(?:_|$)|_(?:dis)?connect$/.test(name),
  },
  wwise: {
    title: 'Wwise', how: 'Open the sound project in Wwise, with Project, User Preferences, Enable Wwise Authoring API switched on.',
    may: (name, a) => /^(?:catalog\.(?:listDomains|listTools|getToolSchema)|session\.(?:configure|getConfig))$/.test(name) || (name === 'catalog.executeTool' && (a === undefined
      || /^ak\.(?:soundengine\.\w+|wwise\.(?:core\.(?:(?:object|audio|audioSourcePeaks|soundbank|transport|switchContainer|undo|log|sound|profiler)\.\w+|plugin\.get\w+|project\.save|getInfo|getProjectInfo|sourceControl\.get\w+)|ui\.(?:getSelectedObjects|bringToForeground)))$/.test(String(a.toolName)))),
  },
};
const own = KINDS[kind];
if (!own || !program) { console.error('Use: node only.mjs fmod|wwise <program> [what it gets]'); process.exit(1); }
const WAITING = { name: `where_is_${kind}`, description: `The tools of ${own.title} are not here yet. Says what is missing, and looks again.`, inputSchema: { type: 'object', properties: {} } };

const say = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const text = (words, isError = false) => ({ ...(isError ? { isError } : {}), content: [{ type: 'text', text: words }] });
// agents take no dots in the name of a tool
const plain = (name) => name.replace(/[^\w-]/g, '_');
const names = new Map();

let hello = null, child = null, starting = null, up = false, told = false, last = '', count = 0;
const waits = new Map();
function end(run) {
  if (!run?.pid || run.exitCode !== null) return;
  if (win) spawnSync('taskkill', ['/pid', String(run.pid), '/T', '/F'], { windowsHide: true }); else try { process.kill(-run.pid, 'SIGTERM'); } catch { /* it ended by itself */ }
}
const ask = (method, params, id = `own-${++count}`) => new Promise((done, fail) => { waits.set(id, { done, fail }); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });

function begin() {
  last = '';
  // npx is a .cmd file on Windows, which only cmd.exe starts. Every word here comes from this plugin's own mcp.json
  const run = win ? spawn('cmd.exe', ['/d', '/s', '/c', `"${[program, ...args].map((a) => `"${a}"`).join(' ')}"`], { windowsVerbatimArguments: true, windowsHide: true }) : spawn(program, args, { detached: true });
  child = run;
  run.stderr.setEncoding('utf8').on('data', (d) => { last = (last + d).slice(-1500); });
  run.stdin.on('error', () => { /* it stopped: "close" says so */ });
  const gone = (why) => { if (child !== run) return; child = null; up = false; for (const w of waits.values()) w.fail(Error(why)); waits.clear(); };
  run.on('error', (e) => gone(e.message)).on('close', () => gone('It stopped.'));
  createInterface({ input: run.stdout }).on('line', (l) => {
    let m; try { m = JSON.parse(l); } catch { return; }
    if (m.method === undefined && waits.has(m.id)) { waits.get(m.id).done(m); waits.delete(m.id); } else if (m.method === 'notifications/progress') say({ method: m.method, params: m.params });
    else if (m.method && m.id !== undefined) run.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Not here' } })}\n`);
  });
}
/** Starts the server, once at a time. The first time its files are fetched, which can take a while. */
const start = () => (starting ??= (async () => {
  if (up) return;
  begin();
  const run = child, timer = setTimeout(() => end(run), START);
  try {
    const said = await ask('initialize', { ...hello, capabilities: {} });
    if (said.error) throw Error(said.error.message);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    up = true;
    if (told) { told = false; say({ method: 'notifications/tools/list_changed' }); }
  } finally { clearTimeout(timer); }
})().finally(() => { starting = null; }));
const within = (ms, work) => { let timer; return Promise.race([work, new Promise((_, fail) => { timer = setTimeout(() => fail(Error('It is still starting. The first time it is fetched, which can take minutes.')), ms); })]).finally(() => clearTimeout(timer)); };
const missing = (e) => `${own.title} can't be reached yet. ${e.message} ${own.how} Then call ${WAITING.name}.${last.trim() ? `\nThe server said: ${last.trim().split('\n').slice(-4).join('\n')}` : ''}`;

async function list(params) {
  const said = await ask('tools/list', params);
  if (said.error) return { error: said.error };
  const tools = said.result.tools.filter((t) => own.may(t.name));
  for (const t of tools) names.set(plain(t.name), t.name);
  return { result: { ...said.result, tools: tools.map((t) => ({ ...t, name: plain(t.name) })) } };
}

async function take({ id, method, params }) {
  if (id === undefined || !method) return;
  if (method === 'initialize') { hello = params; say({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: { listChanged: true } }, serverInfo: { name: kind, version: '1' } } }); start().catch(() => { /* said when the agent asks */ }); return; }
  if (method === 'ping') { say({ id, result: {} }); return; }
  if (method === 'tools/list') {
    try { await within(SOON, start()); say({ id, ...await list(params) }); } catch { told = true; say({ id, result: { tools: [WAITING] } }); }
    return;
  }
  if (method !== 'tools/call') { say({ id, error: { code: -32601, message: 'Only tools are here' } }); return; }
  try { await within(SOON, start()); } catch (e) { told = true; say({ id, result: text(missing(e), true) }); return; }
  if (params.name === WAITING.name) { say({ method: 'notifications/tools/list_changed' }); say({ id, result: text(`The tools of ${own.title} are here now. Whether ${own.title} itself answers, the first of them says. ${own.how}`) }); return; }
  try {
    const name = names.get(params.name) ?? params.name;
    if (!own.may(name, params.arguments ?? {})) { say({ id, result: text(`Not passed on: this is not about sound, and it could pass the stop points of Cairvio. Use your own tools for files and git, and ask the person for what only ${own.title} can do.`, true) }); return; }
    const said = await ask('tools/call', { ...params, name });
    say(said.error ? { id, error: said.error } : { id, result: said.result });
  } catch (e) { say({ id, result: text(`${e.message} Whether it did what you asked is not known, so look first. ${missing(e)}`, true) }); }
}

process.on('exit', () => end(child));
for (const how of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(how, () => process.exit(0));
createInterface({ input: process.stdin }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } void take(m); }).on('close', () => process.exit(0));
