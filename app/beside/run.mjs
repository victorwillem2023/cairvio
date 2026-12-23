/**
 * A live copy of Cairvio as a page: what is saved shows at once. Another Cairvio shows it beside the talk with the agent that changes
 * it, so a change that breaks this copy never touches that talk.
 *
 * The page comes from Vite. The program behind it is Electron out of sight, in practice, and starts again when its code changes. While
 * that code doesn't build, or stops right after its start, the page says why and the last thing that worked stays.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build, createServer } from 'vite';
import { scenePage } from '../scene-page.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(app, 'src');
const electron = createRequire(import.meta.url)('electron');
const port = Number(process.env.PORT) || 0;

/** The program behind the page, and what waits until it can answer. */
let child = null, ready = false, asked = 0, stopping = false, said = '', lastReady = 0;
const queue = [];
/** From the number in the program to who asked. */
const open = new Map();
/** What is wrong now, by where it came from, for a page that opens later. */
const wrong = new Map();

const plugin = {
  name: 'cairvio-beside', enforce: 'pre',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html
      // the page's own strict rule would hold back what brings the changes in
      .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
      .replace('<script type="module" src="./main.tsx">', '<script type="module" src="/@fs/' + join(src, 'preload', 'index.ts').replaceAll('\\', '/').replace(/^\//, '') + '"></script>\n    <script type="module" src="./main.tsx">'),
  },
  // The page shares a few files with the program. A build leaves out what a page can't do; here everything comes along, so Node is there in name.
  resolveId: (id, _from, o) => (id.startsWith('node:') && !o?.ssr ? `\0${id}` : undefined),
  load: async (id) => (id.startsWith('\0node:') ? [...Object.keys(await import(id.slice(1)))].filter((n) => /^[a-z_$][\w$]*$/i.test(n) && n !== 'default').map((n) => `export const ${n} = () => { throw Error('A page has no ${n} of ${id.slice(1)}'); };`).join('\n') + '\nexport default {};' : undefined),
  // a drawing has an address only the program knows, so here it comes along the page's own
  transform: { order: 'pre', handler: (code, id) => (id.includes('/src/renderer/') && code.includes('cairvio-drawing://') ? code.replaceAll('cairvio-drawing://', '/@drawing/') : undefined) },
  configureServer(s) {
    s.middlewares.use((q, a, next) => {
      if (!q.url?.startsWith('/@drawing/')) { next(); return; }
      const here = `http://${q.headers.host}`;
      ask({ drawing: q.url.slice('/@drawing/'.length) }, ({ value, error }) => {
        if (error !== undefined || !value) { a.writeHead(502); a.end(error); return; }
        const headers = { ...value.headers };
        if (headers['content-security-policy']) headers['content-security-policy'] = headers['content-security-policy'].replaceAll('cairvio-drawing:', here);
        delete headers['content-length'];
        a.writeHead(value.status, headers);
        a.end(Buffer.from(value.body?.$bytes ?? '', 'base64'));
      });
    });
  },
};

const page = await createServer({
  configFile: false, root: join(src, 'renderer'), plugins: [plugin, react()], clearScreen: false, logLevel: 'warn', cacheDir: join(app, 'out', '.beside'),
  resolve: { alias: { electron: join(app, 'beside', 'electron.ts') } },
  // the packages can be those of the main folder, which a session's folder only points at
  server: { host: '127.0.0.1', port, strictPort: port !== 0, fs: { allow: [app, realpathSync(join(app, 'node_modules'))] } },
});

/** Asks the program something, now or as soon as it is there. The bytes stay as they came: `$bytes` in base64. */
function ask(what, back) {
  const id = ++asked;
  open.set(id, back);
  const text = JSON.stringify({ ...what, id });
  if (ready) child.send(text); else queue.push(text);
}
page.ws.on('cairvio:in', (text, client) => {
  const { id, name, args } = JSON.parse(text);
  ask({ name, args }, (m) => client.send('cairvio:out', JSON.stringify({ ...m, id })));
});
page.ws.on('connection', () => { for (const [from, why] of wrong) show(from, why); });

const show = (from, why) => page.ws.send({ type: 'error', err: { message: `${from}\n${why}`, stack: '', plugin: 'cairvio', id: from } });
function trouble(from, why) {
  wrong.set(from, why);
  console.error(`[${from}] ${why}`);
  show(from, why);
}

function start() {
  const old = child;
  child = null;
  ready = false;
  // what the old one was asked is answered by no one anymore; the page is read again once the new one is there
  open.clear();
  queue.length = 0;
  if (old) { old.once('exit', launch); old.kill(); const hard = setTimeout(() => old.kill('SIGKILL'), 3000); old.once('exit', () => clearTimeout(hard)); } else launch();
}
function launch() {
  if (child || stopping) return;
  said = '';
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  // each start has a practice of its own, and takes it along when it ends
  const kept = mkdtempSync(join(tmpdir(), 'cairvio-practice-'));
  env.CAIRVIO_PRACTICE = kept;
  const me = spawn(electron, [...(process.env.CAIRVIO_BESIDE_FLAGS?.split(' ') ?? []), '-r', join(app, 'beside', 'first.cjs'), app, '--demo'], { cwd: app, env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  child = me;
  me.stderr.on('data', (d) => { said = (said + d).replace(/\x1b\[\d+m/g, '').slice(-4000); });
  me.on('error', (e) => trouble('Cairvio didn’t start', e.message));
  me.on('message', (text) => {
    if (me !== child) return;
    const m = JSON.parse(text);
    if (m.ready) {
      const again = lastReady > 0;
      lastReady = Date.now();
      ready = true;
      wrong.delete('Cairvio stopped');
      for (const t of queue.splice(0)) me.send(t);
      if (again) page.ws.send({ type: 'full-reload' });
    } else if (m.name) page.ws.send('cairvio:out', text);
    else { const back = open.get(m.id); open.delete(m.id); back?.(m); }
  });
  me.on('exit', (code) => {
    try { rmSync(kept, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* the next Cairvio clears it */ }
    if (me !== child || stopping) return;
    child = null;
    ready = false;
    const lines = said.trim().split('\n').filter((l) => !/^\[\d+:\d+\/|DevTools listening/.test(l));
    const from = Math.max(0, lines.findIndex((l) => /\bError\b/.test(l)));
    trouble('Cairvio stopped', lines.slice(from, from + 12).join('\n') || `It ended with code ${code}.`);
  });
}

/** Builds the program again after each change. */
let soon = null, building = false;
async function program() {
  const w = await build({
    configFile: false, root: app, logLevel: 'silent', clearScreen: false, plugins: [scenePage(app)],
    build: { ssr: join(src, 'main', 'index.ts'), outDir: join(app, 'out', 'main'), emptyOutDir: false, minify: false, target: 'node22', watch: { buildDelay: 80 }, rolldownOptions: { external: ['electron', /^node:/], output: { format: 'es', entryFileNames: 'index.js', chunkFileNames: '[name].js' } } },
  });
  const from = 'This change doesn’t build';
  w.on('event', (e) => {
    if (e.code === 'BUNDLE_START') { building = true; clearTimeout(soon); }
    if (e.code === 'BUNDLE_END' || e.code === 'ERROR') building = false;
    if (e.code === 'BUNDLE_END') {
      void e.result?.close?.();
      if (wrong.delete(from)) page.ws.send({ type: 'full-reload' });
      clearTimeout(soon);
      soon = setTimeout(() => { if (!building) start(); }, 60);
    } else if (e.code === 'ERROR') trouble(from, e.error?.message ?? String(e.error));
  });
}

function stop() {
  if (stopping) return;
  stopping = true;
  const end = () => process.exit(0);
  if (!child) { end(); return; }
  child.once('exit', end);
  child.kill();
  setTimeout(end, 2000);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
// the Cairvio that started this one holds the other end: when it goes, however it goes, so does this
if (process.env.CAIRVIO_BESIDE) { process.stdin.resume(); process.stdin.on('end', stop); process.stdin.on('error', stop); }

if (!existsSync(electron)) throw Error('Electron is not here yet. Run npm install in app first.');
await page.listen();
await program();
console.log(`Cairvio, live: http://127.0.0.1:${page.httpServer.address().port}/`);
