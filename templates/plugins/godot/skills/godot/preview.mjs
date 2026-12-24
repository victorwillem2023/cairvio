// Shows a Godot game in the browser, and in Cairvio beside the talk. It exports the game for the web and exports it again when a file
// changed, at the moment the page is opened. Put it in the project as tools/preview.mjs, with "dev": "node tools/preview.mjs" in package.json.
// It needs Godot 4.3 or newer with its export templates. It answers on this computer only.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { delimiter, extname, join, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
if (!existsSync(join(root, 'project.godot'))) { console.error(`There is no project.godot in ${root}.`); process.exit(1); }
// Godot looks at nothing in its own hidden folder, and that is no part of the project
const out = join(root, '.godot', 'preview'), page = join(out, 'index.html');

function godot() {
  const win = process.platform === 'win32', { env } = process;
  const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
  const onPath = (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).flatMap((d) => ['godot', 'godot4'].map((n) => join(d, n + (win ? '.exe' : ''))));
  return [env.GODOT, ...onPath, join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'godot.exe'), join(env.USERPROFILE ?? '', 'Godot', 'Godot.exe'), join(env.ProgramFiles ?? '', 'Godot', 'Godot.exe'), '/Applications/Godot.app/Contents/MacOS/Godot'].find((f) => f && isFile(f));
}

/** The name of the web export in the project. One is added when there is none. */
function preset() {
  const file = join(root, 'export_presets.cfg'), text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const all = [...text.matchAll(/^\[preset\.(\d+)\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/gm)];
  const web = all.find(([, , body]) => /^platform="Web"/m.test(body)), name = web && /^name="(.*)"/m.exec(web[2])?.[1].replace(/\\(["\\])/g, '$1');
  if (name) return name;
  const n = Math.max(-1, ...all.map(([, i]) => Number(i))) + 1;
  // without threads it also runs on an ordinary web host; Godot takes every .json in the project along, so what is surely no part of the game is left out by name
  writeFileSync(file, `${text.trimEnd()}${text.trim() ? '\n\n' : ''}[preset.${n}]\n\nname="Web"\nplatform="Web"\nrunnable=true\nexport_filter="all_resources"\ninclude_filter="feel.json, */feel.json"\nexclude_filter="package.json, package-lock.json, node_modules/*, *credentials*.json, *client_secret*.json, secrets.json"\nexport_path=""\n\n[preset.${n}.options]\n\nvariant/thread_support=false\nhtml/canvas_resize_policy=2\nhtml/focus_canvas_on_start=true\n`);
  return 'Web';
}

/** Every file of the game with when it was saved, so one that went away counts too. */
function state() {
  const seen = [], been = new Set();
  // an add-on can be a link to a folder elsewhere, and a link can lead back to where it is
  const walk = (dir) => { const real = realpathSync(dir); if (been.has(real)) return; been.add(real); for (const f of readdirSync(dir, { withFileTypes: true })) {
    // Godot makes the .uid files itself, during the export too
    if (f.name.startsWith('.') || f.name === 'node_modules' || f.name.endsWith('.uid')) continue;
    const path = join(dir, f.name);
    try {
      const s = statSync(path);
      if (s.isDirectory()) { if (!existsSync(join(path, '.gdignore'))) walk(path); } else seen.push(`${path} ${s.mtimeMs}`);
    } catch { /* it just went */ }
  } };
  walk(root);
  return createHash('sha256').update(seen.sort().join('\n')).digest('hex');
}

/** What Godot does now, for whoever waits for the page. `share`: how far that is, from 0 to 100, or null when it doesn't say. */
let doing = null;
const waiting = new Set();
const say = (words, share = null) => { if (doing && doing.words === words && doing.share === share) return; doing = { words, share }; for (const tell of waiting) tell(); };
/** Godot's own progress in plain words. Its other steps take no time to speak of. */
function follow(line) {
  const m = /^\[ *(\d+)% \] (\w+)/.exec(line.replace(/\x1b\[[\d;]*m/g, ''));
  if (m?.[2] === 'reimport') say('Taking in your pictures, models and sounds', Number(m[1]));
  else if (m?.[2] === 'savepack') say('Packing your game', Number(m[1]));
}

const LIMIT = Number(process.env.GODOT_PREVIEW_LIMIT) || 300_000;
/** The Godot that exports now. It ends with this server, with all it started. */
let godotNow = null;
function end(run) {
  if (!run?.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(run.pid), '/T', '/F'], { windowsHide: true });
  else try { process.kill(-run.pid, 'SIGKILL'); } catch { /* it ended by itself */ }
}
process.on('exit', () => end(godotNow));
for (const how of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(how, () => process.exit(0));

// what was made last time is still good when nothing changed since
const mark = join(out, 'made.txt');
let made = existsSync(mark) ? readFileSync(mark, 'utf8') : '', trouble = '', busy = null;
function make() {
  return busy ??= (async () => {
    trouble = '';
    // what is saved while it exports is in the next one
    for (let i = 0; i < 3 && (state() !== made || !existsSync(page)); i++) {
      const program = godot();
      if (!program) { trouble = `Godot isn’t on this computer yet. It is free. ${process.platform === 'win32' ? 'In Cairvio, press Install Godot, above your game or in Settings, Plugins. Or get' : 'Get'} it at https://godotengine.org/download/`; return; }
      const name = preset(), from = state();
      mkdirSync(out, { recursive: true });
      // Godot's own folder never goes to git, also in a project that doesn't say so
      writeFileSync(join(root, '.godot', '.gitignore'), '*\n');
      // a page that is there afterwards is a new one
      for (const old of [mark, page]) rmSync(old, { force: true });
      console.log('Exporting the game');
      say('Starting Godot');
      const said = await new Promise((done) => {
        let text = '';
        const run = spawn(program, ['--headless', '--path', root, '--export-debug', name, page], { windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
        godotNow = run;
        let late = false;
        for (const s of [run.stdout, run.stderr]) s.on('data', (d) => { text = (text + d).slice(-20_000); });
        let rest = '';
        run.stdout.on('data', (d) => { const lines = (rest + d).split(/\r?\n/); rest = lines.pop().slice(-1000); lines.forEach(follow); });
        // what it started itself has to be gone too, or an old one writes over the next game
        const timer = setTimeout(() => { late = true; end(run); setTimeout(over, 3000, null); }, LIMIT);
        run.on('error', (e) => { clearTimeout(timer); godotNow = null; done(e.message); });
        let settled = false;
        const over = (code) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          godotNow = null;
          const wrong = text.replace(/\x1b\[[\d;]*m/g, '').split(/\r?\n/).filter((l) => /ERROR|^\s+at:|template/i.test(l));
          if (wrong.length) console.log(wrong.join('\n'));
          // a mistake in a script doesn't always stop the export, and then the game itself says it on the page
          done(late ? 'Godot was still not done after five minutes, so it was stopped.' : code === 0 && existsSync(page) ? '' : wrong.slice(-15).join('\n') || text.trim().split('\n').slice(-15).join('\n') || `Godot stopped with ${code} and made no page.`);
        };
        run.on('close', over);
        // something it left running can hold the line open: what it said by then is all
        run.on('exit', (code) => setTimeout(over, 700, code));
      });
      trouble = /export template/i.test(said) ? `Godot needs its export templates, once: open Godot, Editor, Manage Export Templates, Download and Install.\n\n${said}` : said;
      // a problem can be solved outside the game, so the next look tries again
      if (trouble) { made = ''; return; }
      made = from;
      writeFileSync(mark, made);
    }
  })().catch((e) => { trouble = e.message; }).finally(() => { busy = null; doing = null; });
}

/**
 * What stands on the page while the game is made. It is the start of the same answer the game comes in, so the page counts as loading until
 * the game is there, and nothing that waits for it takes this for the game. Cairvio's playtester knows it by its id.
 */
const MAKING = `<!doctype html><meta charset="utf-8"><div id="cairvio-making" role="status"><style>
#cairvio-making { position: fixed; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 24px; text-align: center; background: #0e0e10; color: #ededf0; font: 16px/1.5 system-ui, sans-serif }
#cairvio-making b { font-size: 20px; font-weight: 600 } #cairvio-making small { color: #a5a5ae; font-size: 14px }
#cairvio-making progress { width: min(320px, 70vw); accent-color: #8ab4ff }
</style><b>Your game is being made</b><progress max="100"></progress><span></span><small></small><script>
window.cairvioMaking = (words, share) => { const q = (t) => document.querySelector('#cairvio-making ' + t), bar = q('progress'); q('span').textContent = words; if (share === null) bar.removeAttribute('value'); else bar.value = share; };
{ const from = Date.now(), tick = () => { const at = document.querySelector('#cairvio-making small'); if (!at) return; const n = Math.round((Date.now() - from) / 1000); at.textContent = (n < 60 ? n + ' seconds' : Math.floor(n / 60) + ' min ' + n % 60 + ' s') + '. The first time takes longest, after that only what changed.'; setTimeout(tick, 1000); }; tick(); }
</script></div>`;
const MADE = '<script>document.getElementById("cairvio-making").remove(); delete window.cairvioMaking; document.currentScript.remove();</script>';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.json': 'application/json' };
/** A game that installs itself keeps its own copy, and would show that one forever. This takes the place of what keeps it, and removes it. */
const GONE = "self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.map((k) => caches.delete(k)))).then(() => self.registration.unregister())));";
const serve = async (ask, answer) => {
  let path;
  try { path = decodeURIComponent(new URL(ask.url, 'http://x').pathname); } catch { answer.writeHead(400).end(); return; }
  // the last two let a game with threads run
  const head = (code, type) => answer.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' });
  if (path === '/' || path === '/index.html') {
    // it answers at once, so whoever asks whether it runs needn't wait for the export
    head(200, TYPES['.html']);
    answer.flushHeaders();
    // only for someone who looks: a script that asks for the page gets the game and nothing else
    const looks = /text\/html/.test(ask.headers.accept ?? '');
    let shows = false;
    const tell = () => {
      if (!looks || !doing || answer.destroyed) return;
      if (!shows) { shows = true; answer.write(MAKING); }
      answer.write(`<script>cairvioMaking(${JSON.stringify(doing.words)}, ${doing.share}); document.currentScript.remove();</script>`);
    };
    waiting.add(tell);
    tell();
    await make().finally(() => waiting.delete(tell));
    if (shows) answer.write(MADE);
    answer.end(trouble ? `<!doctype html><title>The game could not be made</title><pre style="white-space:pre-wrap;font:15px/1.5 system-ui;margin:3rem auto;max-width:44rem">${trouble.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>` : readFileSync(page, 'utf8').replace(/"serviceWorker":"[^"]*",?/, ''));
    return;
  }
  if (path.endsWith('.service.worker.js')) { head(200, TYPES['.js']); answer.end(GONE); return; }
  const file = resolve(out, `.${path}`);
  if (!file.startsWith(out + sep) || !existsSync(file) || !statSync(file).isFile()) { answer.writeHead(404).end(); return; }
  const bytes = readFileSync(file);
  head(200, TYPES[extname(file)] ?? 'application/octet-stream');
  answer.end(bytes);
};
// a file can be away for a moment while it exports
const server = createServer((ask, answer) => { serve(ask, answer).catch((e) => { console.error(e.message); if (!answer.headersSent) answer.writeHead(503); answer.end(); }); });
server.listen(Number(process.env.PORT) || 0, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/`));
