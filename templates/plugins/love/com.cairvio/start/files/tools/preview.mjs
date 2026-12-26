// Shows the LÖVE game in the browser, and in Cairvio beside the talk, with love.js: LÖVE 11.4 made for the web. The page takes the game as
// it is when it is opened. It answers on this computer only.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', 'game');
const web = join(dirname(createRequire(import.meta.url).resolve('love.js/package.json')), 'src');
const SOUND = /\.(?:ogg|wav|mp3|flac|xm)$/i;

/** Every file and folder of the game, by its path in it. */
function inGame(at = '', out = { files: [], folders: [] }) {
  for (const name of readdirSync(join(root, at)).sort()) {
    if (name.startsWith('.')) continue;
    const path = at ? `${at}/${name}` : name;
    if (statSync(join(root, path)).isDirectory()) { out.folders.push(path); inGame(path, out); } else out.files.push(path);
  }
  return out;
}

/** The game in one piece, and the script that puts it back in files for LÖVE. Both from the same moment. */
function pack() {
  const { files, folders } = inGame(), bytes = files.map((f) => readFileSync(join(root, f)));
  let end = 0;
  const list = files.map((f, i) => ({ filename: `/${f}`, crunched: 0, start: end, end: end += bytes[i].length, audio: SOUND.test(f) }));
  const made = folders.map((f) => { const cut = f.lastIndexOf('/'); return `Module['FS_createPath'](${JSON.stringify(cut < 0 ? '/' : `/${f.slice(0, cut)}`)}, ${JSON.stringify(f.slice(cut + 1))}, true, true);`; });
  const about = JSON.stringify({ package_uuid: String(Date.now()), remote_package_size: end, files: list });
  const script = readFileSync(join(web, 'game.js'), 'utf8').replace('{{{create_file_paths}}}', () => made.join('\n')).replace('{{{metadata}}}', () => about);
  return { data: Buffer.concat(bytes), script };
}

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{name}}</title>
<style>html, body { height: 100%; margin: 0; background: #0e0e10; color: #ededf0; font: 16px/1.5 system-ui, sans-serif } body { display: grid; place-items: center; overflow: hidden } canvas { grid-area: 1 / 1; max-width: 100vw; max-height: 100vh; outline: none } #say { grid-area: 1 / 1; max-width: 60ch; padding: 24px; white-space: pre-wrap; text-align: center }</style>
<canvas id="canvas" tabindex="0"></canvas><p id="say" role="status">Your game is being loaded</p>
<script>
const say = document.getElementById('say'), canvas = document.getElementById('canvas');
const wrong = (text) => { say.hidden = false; say.textContent = 'The game could not start.\\n\\n' + text; };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault(); });
addEventListener('pointerdown', () => canvas.focus());
addEventListener('error', (e) => wrong(e.message));
var Module = { arguments: ['./'], INITIAL_MEMORY: 67108864, canvas, printErr: console.error.bind(console), setStatus() {}, monitorRunDependencies(left) { if (!left) { say.hidden = true; canvas.focus(); } } };
</script>
<script src="game.js"></script><script src="love.js" onload="Love(Module)" onerror="wrong('love.js is not there: npm install')"></script></html>`;

let now = null;
const server = createServer((ask, give) => {
  const { pathname } = new URL(ask.url, 'http://localhost');
  const send = (type, body) => give.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
  try {
    if (pathname === '/') return send('text/html; charset=utf-8', PAGE);
    if (pathname === '/game.js') { now = pack(); return send('text/javascript', now.script); }
    if (pathname === '/game.data') return send('application/octet-stream', (now ?? pack()).data);
    if (pathname === '/love.js') return send('text/javascript', readFileSync(join(web, 'compat', 'love.js')));
    if (pathname === '/love.wasm') return send('application/wasm', readFileSync(join(web, 'compat', 'love.wasm')));
    give.writeHead(404).end();
  } catch (e) { give.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(e.message); }
});
realpathSync(root);
server.listen(Number(process.env.PORT) || 5173, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/`));
