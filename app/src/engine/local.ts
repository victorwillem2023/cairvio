import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { get } from 'node:http';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';

/**
 * Models that run on the person's own computer. Cairvio sets none up: it reads what Pi and OpenCode already use, and can start
 * Basalt when it is off. A key that stands in those files is never kept, given out or printed.
 */
type Json = Record<string, unknown>;
export type LocalAgent = 'pi' | 'opencode';
export interface LocalModel {
  id: string;
  name: string;
  baseURL: string;
  agents: LocalAgent[];
  /** How each agent calls it: `provider/model`. */
  refs: Partial<Record<LocalAgent, string>>;
  /** How much each agent thinks the model can take in, in tokens. */
  contexts: Partial<Record<LocalAgent, number>>;
}

const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** JSON that may hold comments and commas too many, as opencode.jsonc does. Null when it can't be read. */
export function readJsonc(text: string): Json | null {
  const bare = text.replace(/^\uFEFF/, '')
    .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s?: string) => s ?? '')
    .replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, (_, s?: string) => s ?? '');
  try { return obj(JSON.parse(bare)); } catch { return null; }
}
const jsonIn = async (file: string) => obj(await readFile(file, 'utf8').then(readJsonc, () => null));

/** The server behind an address, when that is this computer: one spelling for localhost and 127.0.0.1. */
function hereAt(baseURL: string): string | null {
  let url: URL;
  try { url = new URL(baseURL); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = /^(?:localhost|127(?:\.\d+){3})$/.test(url.hostname) ? '127.0.0.1' : url.hostname;
  return host === '127.0.0.1' || host === '[::1]' ? `${url.protocol}//${host}:${url.port || (url.protocol === 'https:' ? 443 : 80)}` : null;
}

type Env = Record<string, string | undefined>;
const piFile = (home: string, env: Env) => join(env.PI_CODING_AGENT_DIR || join(home, '.pi', 'agent'), 'models.json');

/** The local models the person already set up in Pi and OpenCode. One that both know is one model. */
export async function localModels(home: string, env: Env = process.env): Promise<LocalModel[]> {
  const found = new Map<string, LocalModel>();
  const add = (agent: LocalAgent, provider: string, key: string, model: Json, baseURL: string, context: number | undefined) => {
    const at = hereAt(baseURL);
    if (!at || !key) return;
    const id = str(model.id) || key;
    const it = found.get(`${at} ${id}`) ?? { id, name: str(model.name) || id, baseURL, agents: [], refs: {}, contexts: {} };
    if (!it.agents.includes(agent)) it.agents.push(agent);
    it.refs[agent] = `${provider}/${key}`;
    if (context) it.contexts[agent] = context;
    found.set(`${at} ${id}`, it);
  };

  for (const [name, p] of Object.entries(obj((await jsonIn(piFile(home, env))).providers))) {
    for (const m of (Array.isArray(obj(p).models) ? obj(p).models as unknown[] : []).map(obj)) add('pi', name, str(m.id), m, str(m.baseUrl) || str(obj(p).baseUrl), num(m.contextWindow));
  }

  const folder = join(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode');
  const files = [join(folder, 'opencode.json'), join(folder, 'opencode.jsonc'), ...(env.OPENCODE_CONFIG ? [env.OPENCODE_CONFIG] : [])];
  for (const doc of await Promise.all(files.map(jsonIn))) {
    // version 2 says providers with settings, version 1 provider with options
    for (const [name, p] of [...Object.entries(obj(doc.provider)), ...Object.entries(obj(doc.providers))]) {
      const baseURL = str(obj(obj(p).settings).baseURL) || str(obj(obj(p).options).baseURL);
      for (const [key, m] of Object.entries(obj(obj(p).models))) add('opencode', name, key, obj(m), baseURL, num(obj(obj(m).limit).context));
    }
  }
  return [...found.values()];
}

const K = (n: number) => `${Math.round(n / 1024)}K`;
const CALLED: Record<LocalAgent, string> = { pi: 'Pi', opencode: 'OpenCode' };
/** What to tell when the agents, or the server, don't agree on how much the model can take in. Null when they do. */
export function contextNote(model: Pick<LocalModel, 'contexts'>, server?: number): string | null {
  const said = (Object.entries(model.contexts) as [LocalAgent, number][]);
  if (new Set([...said.map(([, n]) => n), ...(server ? [server] : [])]).size < 2) return null;
  const all = said.map(([a, n]) => `${CALLED[a]} uses ${K(n)}`).join(', ');
  const over = server ? said.filter(([, n]) => n > server).map(([a]) => CALLED[a]) : [];
  return `${all}${server ? `, the server gives ${K(server)}` : ''}.${over.length ? ` ${over.join(' and ')} can ask for more than fits.` : ''}`;
}

/**
 * `idle`: the server is up and loads the model at the first question. `other`: something answers there, but it doesn't say
 * how it is doing.
 */
export interface ServerState { state: 'off' | 'loading' | 'ready' | 'idle' | 'other'; program?: 'Basalt'; percent?: number; model?: string; context?: number }

/** How a local server is doing, by its /health. No key is needed for that, and none is sent. */
export async function serverState(baseURL: string, timeout = 1500): Promise<ServerState> {
  const at = hereAt(baseURL);
  if (!at) return { state: 'other' };
  if (at.startsWith('https:')) return { state: 'other' };
  // straight to this computer, past any proxy
  const got = await new Promise<{ body: string } | 'off' | 'other'>((done) => {
    const ask = get(`${at}/health`, { agent: false }, (r) => {
      let body = '';
      r.setEncoding('utf8');
      r.on('data', (d: string) => { body += d; if (body.length > 1 << 16) { done('other'); ask.destroy(); } });
      r.on('end', () => done({ body }));
      r.on('error', () => done('other'));
    });
    const clock = setTimeout(() => { done('other'); ask.destroy(); }, timeout);
    ask.on('error', (e: NodeJS.ErrnoException) => done(e.code === 'ECONNREFUSED' ? 'off' : 'other'));
    ask.on('close', () => clearTimeout(clock));
  });
  if (typeof got === 'string') return { state: got };
  const h = readJsonc(got.body) ?? {};
  if (h.service !== 'basalt') return { state: 'other' };
  const is = { program: 'Basalt' as const, ...(str(h.model) ? { model: str(h.model) } : {}), ...(num(h.max_context) ? { context: num(h.max_context)! } : {}) };
  const percent = num(h.percent);
  if (h.status === 'starting' || h.loading === true || h.status === 'loading') return { state: 'loading', ...is, ...(percent === undefined ? {} : { percent }) };
  return { state: h.loaded === false ? 'idle' : 'ready', ...is };
}

/** What the person picked once. `program`: basalt itself, or a start file of their own, which then needs no `config`. */
export interface BasaltStart { program: string; config?: string; /** Where the key stands; only Basalt reads it. */ keyFile?: string }

const ownAt = (config: string): { port: number; context?: number } | null => {
  let doc: Json | null;
  try { doc = readJsonc(readFileSync(config, 'utf8')); } catch { return null; }
  if (!doc || !Array.isArray(doc.models)) return null;
  const context = num(obj(doc.models[0])['max-context']);
  return { port: num(obj(doc.server).port) ?? 8080, ...(context ? { context } : {}) };
};

/** One way to start it, read out of a start file of the person's: which settings and key file it names. The file isn't run. */
function inStartFile(file: string, folder: string): { config: string; keyFile?: string } | null {
  let text: string;
  try { text = readFileSync(file, 'utf8'); } catch { return null; }
  const line = text.split(/\r?\n/).find((l) => /\bbasalt(?:\.exe)?"?\s+serve\b/i.test(l));
  const named = (flag: string) => {
    const m = line && new RegExp(`${flag}[= ]+(?:"([^"]+)"|(\\S+))`).exec(line);
    const path = m ? (m[1] ?? m[2])!.replace(/%~dp0/gi, '') : '';
    return path && !/[%$]/.test(path) ? resolve(folder, process.platform === 'win32' ? path : path.replaceAll('\\', '/')) : undefined;
  };
  const config = named('--config');
  const keyFile = named('--api-key-file');
  return config && existsSync(config) ? { config, ...(keyFile && existsSync(keyFile) ? { keyFile } : {}) } : null;
}

const inside = (folder: string) => { try { return readdirSync(folder, { withFileTypes: true }); } catch { return []; } };

/**
 * Where Basalt seems to stand, as a suggestion for the person to pick from; nothing is started. It looks in the path, in the
 * usual folders, and beside the key file Pi's settings point at, one level deep. The likeliest is first.
 */
export async function findBasalt(home: string, baseURL?: string, env: Env = process.env, windows = process.platform === 'win32'): Promise<BasaltStart[]> {
  const exe = windows ? 'basalt.exe' : 'basalt';
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  const beside: string[] = [];
  for (const p of Object.values(obj((await jsonIn(piFile(home, env))).providers)).map(obj)) {
    if (!hereAt(str(p.baseUrl))) continue;
    // Pi can run a small command that reads the key from a file. Only where that file stands is looked at.
    for (const [, before, file] of str(p.apiKey).matchAll(/(homedir\(\)\s*\+\s*|~|\$HOME)?['"]?((?:[A-Za-z]:)?[\\/][^'"\s]+\.(?:key|txt))/g)) {
      beside.push(dirname(before ? join(home, file!) : file!));
    }
  }
  const folders = new Set<string>(path.split(windows ? ';' : delimiter).filter((d) => d && existsSync(join(d, exe))).map((d) => (/[\\/]bin[\\/]?$/.test(d) ? dirname(d) : d)));
  for (const top of [...beside, home, join(home, 'Documents'), join(home, 'Downloads')]) {
    const own = inside(top).filter((d) => d.isDirectory() && /^basalt/i.test(d.name)).map((d) => d.name);
    for (const name of own.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) folders.add(join(top, name));
  }
  const port = Number(new URL(baseURL && hereAt(baseURL) || 'http://127.0.0.1:0').port) || null;
  const found: (BasaltStart & { rank: number })[] = [];
  for (const folder of folders) {
    const program = [join(folder, 'bin', exe), join(folder, exe)].find((p) => existsSync(p));
    if (!program) continue;
    const files = inside(folder).filter((d) => d.isFile()).map((d) => d.name);
    const seen = new Set<string>();
    const add = (start: { config: string; keyFile?: string }, rank: number) => {
      const own = ownAt(start.config);
      if (!own || seen.has(start.config) || (port && own.port !== port)) return;
      seen.add(start.config);
      found.push({ program, ...start, rank });
    };
    for (const f of files.filter((n) => /\.(?:bat|cmd|ps1|sh)$/i.test(n))) { const start = inStartFile(join(folder, f), folder); if (start) add(start, 0); }
    // settings with an older date or "before" in their name are the person's own copies
    for (const f of files.filter((n) => /\.json$/i.test(n))) add({ config: join(folder, f) }, /\.before|\.old|backup|\.\d{6,}/i.test(f) ? 2 : 1);
  }
  return found.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...start }) => start);
}

/** How much the model can take in by the settings it is started with; for when the server is off. */
export const contextIn = (start: BasaltStart) => (start.config ? ownAt(start.config)?.context : undefined);

/** What Basalt printed when it ended, in words of the person's. */
export function whyNot(code: number | null, said: string): string {
  const own = [...said.matchAll(/^\[server\] error: (.+)$/gm)].map((m) => m[1]!.trim()).at(-1);
  const because = own ? ` It says: ${own}` : '';
  if (/port \d+ is in use/i.test(said)) return `Another program already uses the port Basalt wants.${because}`;
  if (/GPU is in use by another program|out of memory|not enough (?:VRAM|memory)/i.test(said)) return `Your graphics card has too little memory free. Close what else uses it, such as a game, and try again.${because}`;
  if (code === 78) return `This model doesn't fit with these settings, and trying again won't change that. A smaller max-context in Basalt's settings can help.${because}`;
  if (/uv sync|No module named|\.venv/i.test(said)) return `Basalt's own Python parts are missing. Run "uv sync" in its folder.${because}`;
  if (/--api-key-file/.test(own ?? '')) return `Basalt can't read its key file.${because}`;
  return `Basalt stopped right after it started.${because}`;
}

/** The end of what it printed. Its errors stand at the end. */
async function tail(file: string): Promise<string> {
  const f = await open(file, 'r').catch(() => null);
  if (!f) return '';
  try {
    const { size } = await f.stat();
    const n = Math.min(size, 16 << 10);
    return (await f.read(Buffer.alloc(n), 0, n, size - n)).buffer.toString('utf8');
  } finally { await f.close(); }
}

export interface Started { /** How it is once it answers. */ state: ServerState; /** Ends it, engine included. Left out when it was on already: then it isn't ours to end. */ stop?: () => void }

/**
 * Starts Basalt the way the person picked, and waits until it can take a question. It goes on when the window closes; `stop` ends it.
 * `log`: a file for what it prints.
 */
export async function startBasalt(start: BasaltStart, baseURL: string, { log, env = process.env, wait = 5 * 60_000, every = 500, on }: { log: string; env?: Env; wait?: number; every?: number; on?: (s: ServerState) => void }): Promise<Started> {
  const now = await serverState(baseURL);
  if (now.state === 'other') throw Error('Another program already answers at this address, and it isn’t Basalt.');
  const ours = now.state === 'off';
  const windows = process.platform === 'win32';
  let ended: { code: number | null; error?: string } | null = null;
  let stop: (() => void) | undefined;
  if (ours) {
    for (const file of [start.program, start.config, start.keyFile]) if (file && (!isAbsolute(file) || !existsSync(file))) throw Error(`This file isn’t there anymore: ${file}`);
    const script = /\.(?:bat|cmd)$/i.test(start.program);
    if (!script && !start.config) throw Error('Pick the settings file Basalt starts with.');
    // cmd reads a % or a " in a path as its own
    if (script && /["%\r\n]/.test(start.program)) throw Error('Windows can’t start a file with a % or a " in its path.');
    const args = script ? [] : ['serve', '--config', start.config!, ...(start.keyFile ? ['--api-key-file', start.keyFile] : [])];
    const out = openSync(log, 'w', 0o600);
    try {
      // no input: a `pause` at the end of a start file then ends by itself
      const at = { cwd: dirname(start.config ?? start.program), env: env as NodeJS.ProcessEnv, detached: true, windowsHide: true, stdio: ['ignore', out, out] as ['ignore', number, number] };
      const child = script ? spawn('cmd.exe', ['/d', '/s', '/c', `""${start.program}""`], { ...at, windowsVerbatimArguments: true }) : spawn(start.program, args, at);
      child.on('error', (e) => { ended = { code: null, error: e.message }; });
      child.on('exit', (code) => { ended ??= { code }; });
      child.unref();
      stop = () => {
        if (ended || !child.pid) return;
        if (windows) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => undefined);
        else try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone already */ }
      };
    } finally { closeSync(out); }
  }
  const until = Date.now() + wait;
  for (;;) {
    const state = await serverState(baseURL);
    const over = ended as { code: number | null; error?: string } | null;
    if (over) throw Error(over.error ? `Basalt couldn’t be started: ${over.error}` : whyNot(over.code, await tail(log)));
    on?.(state);
    if (state.state === 'ready' || state.state === 'idle') return { state, ...(stop ? { stop } : {}) };
    if (Date.now() > until) {
      stop?.();
      throw Error(state.state === 'loading' ? 'The model still wasn’t loaded, so Cairvio stopped waiting.' : 'Basalt started, but it doesn’t answer at the address your agents use. Check the port in its settings.');
    }
    await new Promise((r) => setTimeout(r, every));
  }
}
