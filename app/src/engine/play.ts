/** What one call gave. `whole`: everything that came out, in one text to compare; `part`: the bit the example is about; `absent`: there is no such function; `stuck`: nobody can tell. */
export type Gave =
  | { state: 'gave'; whole: string; value: unknown; part?: unknown; /** Something in it can't be compared, like a function. */ vague?: true; /** It gave nothing back and changed nothing it was given. */ empty?: true }
  | { state: 'threw'; why: string } | { state: 'absent' } | { state: 'stuck'; why: string };

/** `root`: the throwaway copy of the code; `modules`: where its packages are; `alias`: short names for folders, as the project set them. */
export interface Job { root: string; file: string; fn: string; args: string; look?: string; modules: string[]; alias: { from: string; to: string }[]; mark: string }

/**
 * Runs one function of a project once, in a process of its own that may only read that copy. This text is written to a file and started
 * there, so it uses nothing from outside itself. The time and the random numbers are the same each run, and the way to the internet,
 * to other programs and to files is closed. What it can't rule out it calls "stuck", never "the same".
 */
export async function play(load: (url: string) => Promise<Record<string, unknown>>) {
  type Any = Record<string, any>;
  const get = (name: string) => process.getBuiltinModule(name) as unknown as Any;
  const fs = get('node:fs'), mod = get('node:module'), path = get('node:path'), { pathToFileURL, fileURLToPath } = get('node:url'), { createHash } = get('node:crypto');
  const { readFileSync, existsSync, writeSync } = fs;
  const job = JSON.parse(readFileSync(process.argv[2], 'utf8')) as Job;
  const exit = process.exit.bind(process);
  // the two copies stand in different folders, and that is no difference in what the code does
  const roots = [pathToFileURL(job.root).href as string, job.root.replaceAll('\\', '/'), job.root];
  const hide = (s: string) => roots.reduce((t, r) => t.replaceAll(r, '…'), s);
  let need = '';
  const say = (gave: Gave) => { writeSync(1, `\n${job.mark}${JSON.stringify(need && gave.state !== 'absent' ? { state: 'stuck', why: need } : gave)}\n`); exit(0); };
  const refuse = (what: string) => () => { need ||= what; throw Error(what); };
  const NET = 'It needs the internet', OTHER = 'It starts another program', FILES = 'It writes files', LEFT = 'It reads a file that isn’t in the copy';

  // the same moment and the same luck for both versions
  const at = Date.UTC(2026, 0, 15, 12), Real = Date;
  const Fixed = new Proxy(Real, {
    construct: (t, a, n) => Reflect.construct(t, a.length ? a : [at], n),
    apply: () => new Real(at).toString(),
    get: (t, k) => (k === 'now' ? () => at : Reflect.get(t, k)),
  });
  Real.prototype.constructor = Fixed;
  globalThis.Date = Fixed;
  Object.defineProperty(performance, 'now', { value: () => 0 });
  process.hrtime = Object.assign(() => [0, 0] as [number, number], { bigint: () => 0n });
  let seed = 20260115;
  const luck = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const fill = (into: ArrayBufferView) => { const b = new Uint8Array(into.buffer, into.byteOffset, into.byteLength); for (let i = 0; i < b.length; i++) b[i] = Math.floor(luck() * 256); return into; };
  const id = () => { const h = Buffer.from(fill(new Uint8Array(16)) as Uint8Array).toString('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`; };
  Math.random = luck;
  Object.defineProperty(globalThis, 'crypto', { value: new Proxy(crypto, { get: (t, k) => (k === 'getRandomValues' ? fill : k === 'randomUUID' ? id : typeof Reflect.get(t, k) === 'function' ? Reflect.get(t, k).bind(t) : Reflect.get(t, k)) }) });
  Object.assign(get('node:crypto'), { randomUUID: id, randomBytes: (n: number) => fill(Buffer.alloc(n)), randomFillSync: fill, randomInt: (a: number, b?: number) => (b === undefined ? Math.floor(luck() * a) : a + Math.floor(luck() * (b - a))) });

  // no way out: also when the code catches the error, the outcome is "stuck"
  const shut = (o: Any, which: RegExp, what: string) => { for (const k of Object.keys(o)) if (typeof o[k] === 'function' && which.test(k)) try { o[k] = refuse(what); } catch { /* it can't be changed */ } };
  const net = get('node:net');
  for (const k of ['connect', 'bind']) Object.defineProperty(net.Socket.prototype, k, { value: refuse(NET), writable: false, configurable: false });
  Object.defineProperty(net.Server.prototype, 'listen', { value: refuse(NET), writable: false, configurable: false });
  // the classes beside the functions lead outside too
  const dns = get('node:dns');
  for (const [proto, which] of [[get('node:dgram').Socket.prototype, /^(?:send|connect|bind|addMembership|addSourceSpecificMembership)$/], [dns.Resolver.prototype, /^(?:resolve|reverse)/], [dns.promises.Resolver.prototype, /^(?:resolve|reverse)/]] as const) {
    for (let p = proto; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const k of Object.getOwnPropertyNames(p)) if (which.test(k)) Object.defineProperty(p, k, { value: refuse(NET), writable: false, configurable: false });
  }
  for (const [name, which] of [['net', /^(?:connect|createConnection)$/], ['tls', /^connect$/], ['http', /^(?:request|get)$/], ['https', /^(?:request|get)$/], ['http2', /^connect$/], ['dns', /^(?:lookup|resolve|reverse)/], ['dns/promises', /^(?:lookup|resolve|reverse)/], ['dgram', /^createSocket$/]] as const) shut(get(`node:${name}`), which, NET);
  shut(get('node:child_process'), /./, OTHER);
  Object.assign(get('node:worker_threads'), { Worker: refuse(OTHER) });
  for (const k of ['fetch', 'WebSocket', 'EventSource']) Object.defineProperty(globalThis, k, { value: refuse(NET) });
  for (const k of ['binding', '_linkedBinding', 'dlopen', 'kill', 'exit', 'chdir']) try { Object.defineProperty(process, k, { value: refuse(OTHER) }); } catch { /* not in this version */ }
  // asking about a place it may not see is an error of its own
  const there = (p: string | URL) => { try { return existsSync(p); } catch { return false; } };
  for (const o of [fs, fs.promises]) {
    shut(o, /^(?:write|append|mkdir|mkdtemp|rm|unlink|rename|copyFile|cp|truncate|chmod|chown|symlink|link|utimes|createWriteStream)/, FILES);
    for (const [ways, asks] of [[['readFileSync', 'readFile', 'openSync', 'open', 'createReadStream', 'readdirSync', 'readdir'], false], [['existsSync', 'exists', 'statSync', 'stat', 'lstatSync', 'lstat', 'accessSync', 'access', 'realpathSync', 'realpath', 'opendirSync', 'opendir'], true]] as const) for (const k of ways) {
      const own = o[k];
      // only asking whether a file is there leads the code another way too; packages that look around in their own folder don't count
      if (typeof own === 'function') o[k] = new Proxy(own, { apply: (f, _on, [p, ...more]: unknown[]) => { if ((typeof p === 'string' || p instanceof URL) && !there(p) && !(asks && /[\\/]node_modules(?:[\\/]|$)/.test(String(p)))) need ||= LEFT; return Reflect.apply(f, o, [p, ...more]); } });
    }
  }
  // a setting that isn't here is noticed from the first line of the project's own code; packages ask for many while they load
  let calling = false;
  const mine = () => {
    const most = Error.stackTraceLimit;
    Error.stackTraceLimit = 50;
    const lines = String(new Error().stack).split('\n');
    Error.stackTraceLimit = most;
    const loader = lines.findIndex((l) => l.includes('node:internal/modules'));
    return lines.slice(0, loader < 0 ? undefined : loader).some((l) => roots.some((r) => l.includes(r)) && !/[\\/]node_modules[\\/]/.test(l));
  };
  const asked = (k?: string | symbol) => { if (typeof k !== 'symbol' && (k === undefined || (!(k in settings) && k !== 'NODE_ENV')) && (calling || mine())) need ||= 'It reads a setting that isn’t in the copy'; };
  const settings = process.env;
  process.env = new Proxy(settings, { get: (t, k) => { asked(k); return Reflect.get(t, k); }, has: (t, k) => { asked(k); return Reflect.has(t, k); }, ownKeys: (t) => { asked(); return Reflect.ownKeys(t); } });
  mod.syncBuiltinESMExports();
  for (const s of [process.stdout, process.stderr]) s.write = () => true;

  const ENDS = ['.ts', '.mts', '.js', '.mjs', '.cjs', '.json', '/index.ts', '/index.mts', '/index.js', '/index.mjs'];
  mod.registerHooks({
    resolve(name: string, ctx: Any, next: (n: string, c?: Any) => Any) {
      try { return next(name, ctx); } catch (e) {
        const short = job.alias.find((a) => name.startsWith(a.from));
        const near = short ? pathToFileURL(path.join(job.root, short.to, name.slice(short.from.length))).href : /^\.{0,2}\//.test(name) ? name : '';
        const tries = near ? [near, near.replace(/\.([cm]?)js$/, '.$1ts'), ...ENDS.map((x) => near.replace(/\/$/, '') + x)].map((n) => [n, ctx] as const)
          : job.modules.map((m) => [name, { ...ctx, parentURL: pathToFileURL(path.join(m, 'x.js')).href }] as const);
        for (const [n, c] of tries) try { return next(n, c); } catch { /* the next one */ }
        throw e;
      }
    },
    load(url: string, ctx: Any, next: (u: string, c?: Any) => Any) {
      const file = url.startsWith('file:') ? fileURLToPath(url) : '';
      const own = file && !/[\\/]node_modules[\\/]/.test(file);
      if (own && /\.(?:css|scss|sass|less|svg|png|jpe?g|webp|gif|ico|woff2?)$/.test(file)) return { format: 'module', source: 'export default "";', shortCircuit: true };
      if (own && file.endsWith('.json') && !ctx.importAttributes?.type && !ctx.conditions?.includes('require')) return { format: 'module', source: `export default ${readFileSync(file, 'utf8')};`, shortCircuit: true };
      if (!own || !/\.m?ts$/.test(file)) return next(url, ctx);
      const text = readFileSync(file, 'utf8');
      let source: string;
      try { source = mod.stripTypeScriptTypes(text, { mode: 'transform' }); } catch { source = mod.stripTypeScriptTypes(text); }
      return { format: 'module', source, shortCircuit: true };
    },
  });

  let vague = false, many = 0;
  /** A class can keep things that nobody outside it can read. */
  const hides = (v: object) => {
    for (let p = Object.getPrototypeOf(v); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
      const text = typeof p.constructor === 'function' ? Function.prototype.toString.call(p.constructor) : '';
      if (!text || /#[\p{L}_$]|\[native code\]|WeakMap/u.test(text)) return true;
    }
    return false;
  };
  /** Everything that came out as plain data, with a mark on what plain data can't hold. */
  const plain = (v: unknown, up: unknown[] = []): unknown => {
    if (v === undefined) return { $: 'nothing' };
    if (typeof v === 'number') return Number.isFinite(v) ? v : { $: String(v) };
    if (typeof v === 'bigint') return { $: `${v}` };
    if (typeof v === 'function' || typeof v === 'symbol' || ++many > 20_000) { vague = true; return { $: '…' }; }
    if (typeof v === 'string') return hide(v);
    if (typeof v !== 'object' || v === null) return v;
    if (up.includes(v)) return { $: 'again' };
    const deeper = [...up, v];
    if (Array.isArray(v)) {
      if (Reflect.ownKeys(v).length !== v.length + 1) vague = true;
      return v.map((x) => plain(x, deeper));
    }
    if (v instanceof Real) return { $: Number.isNaN(v.getTime()) ? 'no date' : v.toISOString() };
    if (v instanceof Error) {
      const { code, cause } = v as Any;
      if (Object.keys(v).some((k) => k !== 'code')) vague = true;
      return { $: hide(`${v.name === 'Error' ? '' : `${v.name}: `}${v.message}${code === undefined ? '' : ` (${String(code)})`}`), ...(cause === undefined ? {} : { cause: plain(cause, deeper) }) };
    }
    if (v instanceof RegExp || v instanceof URL) return { $: hide(String(v)) };
    if (v instanceof Map) return { $: 'map', in: [...v].map((x) => plain(x, deeper)) };
    if (v instanceof Set) return { $: 'set', in: [...v].map((x) => plain(x, deeper)) };
    if (ArrayBuffer.isView(v)) {
      const all = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      return { $: 'bytes', in: [...all.subarray(0, 20_000)], ...(all.length > 20_000 ? { all: createHash('sha256').update(all).digest('hex') } : {}) };
    }
    // what a promise, an iterator or something with secrets of its own holds can't be read from outside
    if (v instanceof Promise || v instanceof WeakMap || v instanceof WeakSet || typeof (v as Any).next === 'function' || !Object.keys(v).length && ![Object.prototype, null].includes(Object.getPrototypeOf(v))) { vague = true; return { $: '…' }; }
    if (Reflect.ownKeys(v).length !== Object.keys(v).length || hides(v)) vague = true;
    return Object.fromEntries(Object.keys(v).sort().map((k) => [hide(k), plain((v as Any)[k], deeper)]));
  };
  const reason = (e: unknown) => hide((e instanceof Error ? e.message : String(e)).split('\n')[0]!).slice(0, 200);

  let fn: unknown;
  try {
    const all = await load(pathToFileURL(path.join(job.root, job.file)).href) as Any;
    fn = all[job.fn] ?? all.default?.[job.fn];
  } catch (e) { return say({ state: 'stuck', why: need || `The code didn’t start: ${reason(e)}` }); }
  if (typeof fn !== 'function') return say({ state: 'absent' });
  try {
    const args = JSON.parse(job.args) as unknown[], before = JSON.stringify(plain(args));
    calling = true;
    const out = await (fn as (...a: unknown[]) => unknown)(...args);
    vague = false;
    const value = plain(out), after = plain(args), moved = JSON.stringify(after) !== before;
    const whole = JSON.stringify(moved ? [value, after] : [value]);
    const at_ = (o: unknown, key: string): unknown => (o !== null && o !== undefined && Object.hasOwn(Object(o), key) ? (o as Any)[key] : undefined);
    const LARGEST = 1_000_000, bit = job.look ? plain(job.look.split('.').reduce(at_, out)) : undefined;
    const part = job.look ? { part: JSON.stringify(bit).length > LARGEST ? { $: '…' } : bit } : {};
    say({ state: 'gave', whole: whole.length > 4000 ? createHash('sha256').update(whole).digest('hex') : whole, value: whole.length > LARGEST ? { $: '…' } : out === undefined && moved ? after : value, ...part, ...(vague ? { vague } : {}), ...(out === undefined && !moved ? { empty: true as const } : {}) });
  } catch (e) { say({ state: 'threw', why: reason(e) }); }
}
